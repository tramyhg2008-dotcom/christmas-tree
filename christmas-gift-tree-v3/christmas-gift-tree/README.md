# Sùng Mí Chá (Christmas Gift Tree)

Cây thông Noel tương tác: ai vào link cũng gửi được quà + lời chúc, quà rơi lên cây ngay.
Cây bắt đầu **trống**, không có quà mẫu. Quà chỉ xuất hiện khi có người gửi thật.

## Chạy lại sau khi sửa
```bash
cd christmas-gift-tree
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python app.py
```
Mở http://localhost:5000 (nhớ bấm Ctrl+F5 để trình duyệt tải lại CSS/JS mới).
Đổi cổng: `PORT=8000 python app.py`. Muốn cây trống lại từ đầu: tắt server, xóa `data/gifts.db*`.

## Cho bạn bè ở xa gửi quà
Bấm nút **Copy link gửi quà** trên trang rồi dán cho bạn bè. Link phải là link công khai, `localhost` thì chỉ mình bạn mở được. Có 2 cách:

**1. Chạy ở máy mình + tunnel (nhanh nhất, link tạm thời)**
```bash
python app.py
cloudflared tunnel --url http://localhost:5000     # hoặc: ngrok http 5000
```
Lấy link `https://....trycloudflare.com` mà lệnh in ra, mở link đó rồi bấm Copy link. Máy tắt hoặc tắt tunnel là bạn bè không vào được nữa.

**2. Deploy lên host (link cố định)**
Repo đã có `Procfile` và `gunicorn` trong `requirements.txt`, nên Render, Railway, Fly.io, VPS đều chạy được:
```bash
gunicorn -w 2 --threads 4 -b 0.0.0.0:8000 app:app
```
- Đặt biến môi trường `TRUST_PROXY=1` khi host nằm sau proxy (Render, Railway, Fly...) để giới hạn gửi quà tính đúng theo từng người.
- **Quà lưu ở `data/gifts.db` (SQLite).** Nhiều người gửi cùng lúc vẫn an toàn (chế độ WAL, mỗi request một kết nối).
- Host miễn phí thường **xóa ổ đĩa khi khởi động lại/ngủ**, quà sẽ mất. Muốn giữ quà thì gắn volume/disk rồi đặt `DATA_DIR` trỏ vào đó (ví dụ `DATA_DIR=/data`), hoặc dùng VPS nhỏ. Gói miễn phí thay đổi thường xuyên nên bạn xem lại chính sách của host lúc deploy nhé.
- Kiểm tra server sống: `/healthz`.

## Cấu trúc
```
app.py               Flask + SQLite: GET/POST /api/gifts, GET /api/catalog, CATALOG
data/                gifts.db tự tạo (gifts.json cũ nếu còn quà thật sẽ được nhập một lần)
Procfile             lệnh chạy cho Render/Railway/Heroku-kiểu
static/index.html    khung trang
static/css/base.css  màu, font, nền, nút  (đổi giao diện: sửa :root)
static/css/tree.css  cây, đèn, sao, quà, gợi ý khi cây trống
static/css/ui.css    form, thẻ lời chúc, danh sách, thông báo
static/css/fx.css    ông già Noel / người tuyết, điệu nhảy, nhân vật chạy ngang màn hình
static/js/effects.js sao, tuyết 3 lớp, pháo hoa, cụm tuyết rơi (FX.snowfall)
static/js/fun.js     điệu nhảy, bong bóng thoại, nhân vật chạy qua màn hình, ăn mừng khi có quà
static/js/app.js     gọi API, vẽ quà, form, Copy link, nút bật/tắt
static/js/snow-shake.js  tuyết phủ trên tán, rũ tuyết (cây rung, cụm tuyết rơi, tuyết đầy lại)
static/js/tree-spin.js   xoay cây: kéo/vuốt, cảm biến, camera; đèn, quà, sao, bóng đổ xoay theo
```

## Tùy chỉnh nhanh
- Điệu nhảy: thêm kiểu mới ở `fx.css` (`[data-dance="..."]`) và câu thoại trong `DANCES` ở `fun.js`.
- Nhân vật chạy qua màn hình: danh sách `KINDS` trong `fun.js`; tần suất ở hàm `loop` (10 đến 20 giây một lần).
- Kích thước nhân vật: `.snowman` / `.santa` trong `fx.css`.
- Thêm biểu tượng / màu / kiểu hộp: `CATALOG` trong `app.py`. Giới hạn: `MAX_GIFTS`, `RATE_LIMIT`.
- Ai bật "giảm chuyển động" trong hệ điều hành thì nhân vật đứng yên, không có hiệu ứng chạy.

## Rũ tuyết
- Tuyết phủ nhẹ nằm trên 4 tầng tán, kèm các cụm tuyết dọc sườn và mép đáy từng tầng.
- Cây rung và cụm tuyết rơi lả tả (một số vỡ trên tầng lá dưới, một số rơi xuống gốc) khi: **bấm vào cây**, **bấm nút "Rũ tuyết"**, hoặc **có quà mới** (cả quà mình gửi lẫn quà người khác gửi).
- Sau khoảng 14 giây tuyết dần phủ đầy lại. Chỉnh `REFILL_MS` trong `snow-shake.js`; số cụm tuyết: `SIDE`, `BASE`.
- Bật "giảm chuyển động" trong hệ điều hành: cây không rung, không có hạt rơi, cụm tuyết chỉ mờ đi rồi hiện lại.

## Xoay cây
- **Kéo chuột / vuốt ngang trên cây** (luôn dùng được). Phím mũi tên trái/phải khi cây đang được focus; `Home` đặt lại. Vuốt dọc vẫn cuộn trang bình thường.
- **Nút 🧭 Cảm biến**: nghiêng máy sang trái/phải. iOS sẽ hỏi quyền khi bấm nút. Máy tính thường không có cảm biến, nút sẽ báo rõ.
- **Nút 📷 Camera**: nhích người hoặc vẫy tay sang trái/phải trước camera. Hình ảnh chỉ xử lý trong trình duyệt, không gửi đi đâu.
- **Cảm biến và camera chỉ chạy trên HTTPS hoặc localhost.** Test trên điện thoại qua link `http://192.168...` sẽ không có cảm biến; dùng tunnel (`cloudflared tunnel --url http://localhost:5000`) để có HTTPS.
- Góc tối đa ±50° (`MAX` trong `tree-spin.js`). Nếu thấy cây xoay ngược chiều khi nghiêng máy, đổi `SENSOR_SIGN` thành `-1`.
