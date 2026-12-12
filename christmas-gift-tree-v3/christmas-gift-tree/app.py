"""Christmas Gift Tree - backend Flask.

Chạy:  python app.py   ->  http://localhost:5000
Dữ liệu quà lưu trong SQLite (data/gifts.db, tự tạo). Cây bắt đầu trống, không có quà mẫu.
Muốn sửa danh sách biểu tượng / màu / kiểu hộp: chỉnh CATALOG bên dưới.
"""
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import time
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory
from werkzeug.middleware.proxy_fix import ProxyFix

BASE_DIR = Path(__file__).resolve().parent
# Deploy có ổ đĩa riêng (Fly volume, Railway volume, VPS...) thì trỏ DATA_DIR vào đó để quà không bị mất.
DATA_DIR = Path(os.environ.get("DATA_DIR", BASE_DIR / "data"))
DB_FILE = DATA_DIR / "gifts.db"
LEGACY_JSON = DATA_DIR / "gifts.json"   # file cũ: nếu còn quà thật thì nhập vào DB một lần
MAX_GIFTS = 200          # quá số này sẽ xoá quà cũ nhất
RATE_LIMIT = (5, 60)     # tối đa 5 quà / 60 giây / mỗi IP
NAME_MAX, WISH_MAX = 30, 200

CATALOG = {
    "icons": [
        {"key": "box", "label": "Hộp quà", "emoji": "🎁"},
        {"key": "sock", "label": "Vớ Noel", "emoji": "🧦"},
        {"key": "bell", "label": "Chuông vàng", "emoji": "🔔"},
        {"key": "snowman", "label": "Người tuyết", "emoji": "⛄"},
        {"key": "star", "label": "Ngôi sao", "emoji": "⭐"},
        {"key": "candy", "label": "Kẹo ngọt", "emoji": "🍭"},
        {"key": "deer", "label": "Tuần lộc", "emoji": "🦌"},
        {"key": "heart", "label": "Trái tim", "emoji": "💖"},
    ],
    "colors": [
        {"key": "red", "label": "Đỏ", "hex": "#e5484d"},
        {"key": "gold", "label": "Vàng", "hex": "#f5b83d"},
        {"key": "blue", "label": "Xanh dương", "hex": "#4f9dff"},
        {"key": "green", "label": "Xanh lá", "hex": "#3ecf8e"},
        {"key": "purple", "label": "Tím", "hex": "#a77bff"},
        {"key": "pink", "label": "Hồng", "hex": "#ff7eb6"},
        {"key": "silver", "label": "Bạc", "hex": "#cfd8ea"},
    ],
    "styles": [
        {"key": "ribbon", "label": "Thắt nơ"},
        {"key": "stripes", "label": "Sọc ngang"},
        {"key": "dots", "label": "Chấm bi"},
    ],
}
ICON_KEYS = {i["key"] for i in CATALOG["icons"]}
COLOR_KEYS = {c["key"] for c in CATALOG["colors"]}
STYLE_KEYS = {s["key"] for s in CATALOG["styles"]}

# Quà mẫu: để trống. Cây chỉ có quà khi có người gửi thật.
SEED_GIFTS: list[tuple] = []

# Lời chúc của 14 quà mẫu ngày trước, dùng để lọc ra khi nhập file gifts.json cũ (nếu còn sót).
_OLD_DEMO_WISHES = {
    "Noel này nhớ ăn thật nhiều bánh nha cả nhà!",
    "Chúc mọi người năm mới nhẹ nhõm, ít deadline hơn.",
    "Con chúc ông già Noel đừng bị cảm lạnh nha!",
    "Cảm ơn mọi người đã chơi cùng mình cả năm. Noel vui nha!",
    "Chúc bạn lúc nào cũng sáng như cái sao trên đỉnh cây này.",
    "Chúc mọi người bình an, khỏe mạnh và có thật nhiều chuyện vui.",
    "Quà nhỏ thôi, nhưng lời chúc thì thật lòng. Merry Christmas!",
    "Chúc bạn mùa đông này ấm áp, ngọt như viên kẹo này.",
    "Đi chơi Noel nhớ mặc ấm nha, ngoài đường lạnh lắm.",
    "Chúc cả nhóm mình năm sau vẫn còn tụ tập đông như thế này.",
    "Cô chúc các em học giỏi, khỏe mạnh và nhớ gọi điện về nhà.",
    "Mong Noel năm nay có người tặng mình đôi tất thật.",
    "Gửi mọi người chút niềm vui nho nhỏ, ăn Noel ngon miệng nhé!",
    "Bố chúc cả nhà quây quần, ai ở xa nhớ sắp xếp về sớm.",
}

app = Flask(__name__, static_folder="static", static_url_path="")
# Chạy sau proxy (Render, Railway, Fly, Cloudflare Tunnel...) thì đặt TRUST_PROXY=1 để lấy đúng IP người gửi.
if os.environ.get("TRUST_PROXY") == "1":
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

_hits: dict[str, list[float]] = {}
_hits_lock = threading.Lock()


def _load_owner_key():
    """Mã chủ cây: lấy từ biến OWNER_KEY, không có thì tự tạo và lưu vào data/owner.key."""
    env = os.environ.get("OWNER_KEY", "").strip()
    if env:
        return env
    f = DATA_DIR / "owner.key"
    try:
        key = f.read_text(encoding="utf-8").strip()
        if key:
            return key
    except OSError:
        pass
    key = secrets.token_urlsafe(9)
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    f.write_text(key, encoding="utf-8")
    return key


OWNER_KEY = _load_owner_key()


def _is_owner():
    sent = request.headers.get("X-Owner-Key", "")
    return bool(sent) and hmac.compare_digest(sent.encode(), OWNER_KEY.encode())


def _public(row, owner):
    """Người lạ không nhận được lời chúc: server cắt hẳn trường wish, không chỉ giấu trên giao diện."""
    g = dict(row)
    if not owner:
        g["wish"] = ""
        g["hidden"] = True
    return g


def _now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _db():
    # Mỗi request một kết nối: an toàn khi chạy nhiều luồng / nhiều worker.
    conn = sqlite3.connect(DB_FILE, timeout=15)
    conn.row_factory = sqlite3.Row
    return conn


def _init_db():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with closing(_db()) as conn:
        conn.execute("PRAGMA journal_mode=WAL")      # đọc/ghi cùng lúc không chặn nhau
        conn.execute("PRAGMA synchronous=NORMAL")
        conn.execute("""CREATE TABLE IF NOT EXISTS gifts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL, icon TEXT NOT NULL, color TEXT NOT NULL,
            style TEXT NOT NULL, wish TEXT NOT NULL, created TEXT NOT NULL)""")
        empty = conn.execute("SELECT COUNT(*) FROM gifts").fetchone()[0] == 0
        rows = [(n, i, c, st, w, _now()) for n, i, c, st, w in SEED_GIFTS] if empty else []
        if empty and LEGACY_JSON.exists():
            try:
                for g in json.loads(LEGACY_JSON.read_text(encoding="utf-8")):
                    if g.get("wish") in _OLD_DEMO_WISHES:
                        continue
                    fields, err = _clean(g)
                    if not err:
                        rows.append((fields["name"], fields["icon"], fields["color"], fields["style"],
                                     fields["wish"], g.get("created") or _now()))
            except (OSError, ValueError, AttributeError):
                pass
        conn.executemany("INSERT INTO gifts (name, icon, color, style, wish, created) VALUES (?,?,?,?,?,?)", rows)
        conn.commit()


def _rate_limited(ip):
    limit, window = RATE_LIMIT
    now = time.time()
    with _hits_lock:
        recent = [t for t in _hits.get(ip, []) if now - t < window]
        if len(recent) >= limit:
            _hits[ip] = recent
            return True
        recent.append(now)
        _hits[ip] = recent
        if len(_hits) > 5000:   # dọn bớt để khỏi phình RAM
            for k in [k for k, v in _hits.items() if not v or now - v[-1] > window]:
                _hits.pop(k, None)
        return False


def _clean(payload):
    """Kiểm tra dữ liệu gửi lên. Trả về (gift_fields, lỗi)."""
    if not isinstance(payload, dict):
        return None, "Dữ liệu không hợp lệ."
    name = re.sub(r"\s+", " ", str(payload.get("name", ""))).strip()
    wish = str(payload.get("wish", "")).strip()
    icon = payload.get("icon", "box")
    color = payload.get("color", "red")
    style = payload.get("style", "ribbon")
    if not name:
        return None, "Bạn chưa nhập tên nè."
    if len(name) > NAME_MAX:
        return None, f"Tên dài quá, tối đa {NAME_MAX} ký tự thôi."
    if len(wish) > WISH_MAX:
        return None, f"Lời chúc hơi dài, tối đa {WISH_MAX} ký tự thôi."
    if icon not in ICON_KEYS or color not in COLOR_KEYS or style not in STYLE_KEYS:
        return None, "Món quà hoặc màu bạn chọn không có trong danh sách."
    return {"name": name, "icon": icon, "color": color, "style": style,
            "wish": wish or "Chúc mọi người Giáng sinh vui vẻ!"}, None


@app.get("/")
def index():
    return send_from_directory(app.static_folder, "index.html")


@app.get("/api/catalog")
def catalog():
    return jsonify(CATALOG)


def _no_cache(resp):
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.get("/api/gifts")
def list_gifts():
    after = request.args.get("after", type=int, default=0)
    with closing(_db()) as conn:
        rows = conn.execute("SELECT * FROM gifts WHERE id > ? ORDER BY id LIMIT ?", (after, MAX_GIFTS)).fetchall()
    owner = _is_owner()
    return _no_cache(jsonify([_public(r, owner) for r in rows]))


@app.get("/api/me")
def me():
    return _no_cache(jsonify({"owner": _is_owner()}))


@app.post("/api/gifts")
def add_gift():
    fields, error = _clean(request.get_json(silent=True))
    if error:
        return jsonify({"error": error}), 400
    if _rate_limited(request.remote_addr or "?"):
        return jsonify({"error": "Bạn gửi nhanh quá, đợi một chút rồi thử lại nhé."}), 429
    with closing(_db()) as conn:
        cur = conn.execute(
            "INSERT INTO gifts (name, icon, color, style, wish, created) VALUES (?,?,?,?,?,?)",
            (fields["name"], fields["icon"], fields["color"], fields["style"], fields["wish"], _now()))
        gift_id = cur.lastrowid
        # quá số quà tối đa thì bỏ bớt quà cũ nhất
        conn.execute("DELETE FROM gifts WHERE id <= (SELECT id FROM gifts ORDER BY id DESC LIMIT 1 OFFSET ?)", (MAX_GIFTS,))
        conn.commit()
        row = conn.execute("SELECT * FROM gifts WHERE id = ?", (gift_id,)).fetchone()
    return jsonify(_public(row, _is_owner())), 201


@app.get("/healthz")
def healthz():
    return "ok"


_init_db()   # chạy lúc import để gunicorn cũng có sẵn bảng dữ liệu


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    print(f"\n>>> Link CHỦ CÂY (chỉ mình bạn, đừng gửi cho ai): http://localhost:{port}/?owner={OWNER_KEY}\n")
    app.run(host=os.environ.get("HOST", "0.0.0.0"),
            port=port,
            debug=os.environ.get("DEBUG") == "1")
