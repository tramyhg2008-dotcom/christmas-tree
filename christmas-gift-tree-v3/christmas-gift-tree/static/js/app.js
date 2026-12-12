/* Logic giao diện: tải quà, vẽ lên cây, form gửi quà, nút bật/tắt hiệu ứng. */
(() => {
  const $ = (s, root = document) => root.querySelector(s);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;  // luôn dùng textContent cho nội dung người dùng
    return e;
  };
  const frac = x => x - Math.floor(x);
  const store = {
    get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* bỏ qua */ } },
  };

  const state = { owner: false, catalog: null, gifts: new Map(), nodes: new Map(), lastId: 0 };
  const body = document.body;

  // Mã chủ cây: mở link có ?owner=MÃ một lần, trình duyệt nhớ và xóa mã khỏi thanh địa chỉ
  (() => {
    const k = new URLSearchParams(location.search).get("owner");
    if (k) {
      store.set("gt-owner", k);
      history.replaceState(null, "", location.pathname + location.hash);
    }
  })();
  const LOCKED = "🔒 Lời chúc này chỉ chủ cây đọc được.";

  async function api(path, opts = {}) {
    const key = store.get("gt-owner", "");
    if (key) opts = { ...opts, headers: { ...(opts.headers || {}), "X-Owner-Key": key } };
    const res = await fetch(path, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Có lỗi rồi, bạn thử lại giúp mình nhé.");
    return data;
  }

  /* ---------- Dây đèn ---------- */
  const TIERS = [{ ay: 52, by: 190, h: 70 }, { ay: 100, by: 300, h: 108 }, { ay: 170, by: 390, h: 140 }, { ay: 250, by: 470, h: 170 }];
  const BULB_COLORS = ["#ff5d73", "#ffd166", "#6ec1ff", "#7cf5c4", "#ff9ad5"];
  function buildLights() {
    const root = $("#lights"), NS = "http://www.w3.org/2000/svg";
    const mk = (tag, attrs) => {
      const e = document.createElementNS(NS, tag);
      for (const k in attrs) e.setAttribute(k, attrs[k]);
      return e;
    };
    let i = 0;
    const rings = [];
    // Mỗi bóng nằm trong <g class="lb"> mang data-ry/rw/ph (độ cao, bán kính, góc quanh cây):
    // js/tree-spin.js dựa vào đó để cho bóng đèn chạy vòng quanh cây khi xoay.
    const addBulb = (grp, ry, rw, ph, x, y, back) => {
      const lb = mk("g", { class: "lb", transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})` });
      lb.dataset.ry = ry; lb.dataset.rw = rw; lb.dataset.ph = ph.toFixed(4);
      if (back) lb.setAttribute("visibility", "hidden");   // bóng sau lưng cây, chỉ hiện khi xoay tới
      const glow = mk("circle", { class: "glow", r: 10, cx: 0, cy: 0, fill: `url(#gl${i % 5})` });
      const bulb = mk("circle", { class: "bulb", r: 3.4, cx: 0, cy: 0 });
      bulb.style.color = BULB_COLORS[i % BULB_COLORS.length];
      for (const e of [glow, bulb]) { e.style.setProperty("--i", i); lb.appendChild(e); }
      grp.appendChild(lb); i++;
    };
    TIERS.forEach((t, ti) => {
      const grp = mk("g", { class: "lg" + (ti + 1) });  // cùng nhóm với tầng lá để lắc theo gió
      root.appendChild(grp);
      for (const f of [.5, .82]) {
        const y = t.ay + (t.by - t.ay) * f;
        const w = t.h * (y - t.ay) / (t.by - t.ay) * .94;
        const x0 = 200 - w, x1 = 200 + w, cy = y + 26;
        grp.appendChild(mk("path", { class: "wire", d: `M${x0} ${y}Q200 ${cy} ${x1} ${y}` }));
        const n = Math.max(4, Math.round(w / 12));
        for (let k = 0; k <= n; k++) {              // bóng phía trước: đúng vị trí như trước đây
          const s = 2 * k / n - 1;
          addBulb(grp, y, w, Math.asin(s), 200 + w * s, y + 13 * (1 - s * s), false);
        }
        rings.push({ grp, y, w, n });
      }
    });
    rings.forEach(({ grp, y, w, n }) => {             // nửa vòng phía sau cây (ẩn lúc chưa xoay)
      for (let k = 1; k < n; k++) {
        const s = 2 * k / n - 1;
        addBulb(grp, y, w, Math.PI - Math.asin(s), 200 + w * s, y - 13 * (1 - s * s), true);
      }
    });
  }

  /* ---------- Vẽ quà ---------- */
  const colorOf = key => state.catalog.colors.find(c => c.key === key) || state.catalog.colors[0];
  const iconOf = key => state.catalog.icons.find(i => i.key === key) || state.catalog.icons[0];

  function boxSVG(hex, style) {  // chỉ dùng giá trị từ danh mục tin cậy, không có chữ người dùng
    const deco = style === "stripes"
      ? '<path d="M6 28h36M6 34h36M6 40h36" stroke="#fff" stroke-opacity=".3" stroke-width="2.5"/>'
      : style === "dots"
        ? '<g fill="#fff" fill-opacity=".38"><circle cx="12" cy="29" r="2"/><circle cx="35" cy="31" r="2"/><circle cx="14" cy="39" r="2"/><circle cx="33" cy="40" r="2"/></g>'
        : "";
    return `<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="6" y="21" width="36" height="23" rx="2" fill="${hex}"/>${deco}` +
      `<rect x="4" y="15" width="40" height="9" rx="2" fill="${hex}"/><rect x="4" y="15" width="40" height="9" rx="2" fill="#fff" fill-opacity=".2"/>` +
      `<rect x="21" y="15" width="6" height="29" fill="#fff3c4"/>` +
      `<path d="M24 15C16 4 9 12 18 15ZM24 15C32 4 39 12 30 15Z" fill="#fff3c4"/></svg>`;
  }
  function iconMarkup(g) {
    const c = colorOf(g.color), box = document.createElement("span");
    if (g.icon === "box") box.innerHTML = boxSVG(c.hex, g.style);
    else { box.className = "emo"; box.textContent = iconOf(g.icon).emoji; }
    return box;
  }

  // Vị trí hộp quà quanh gốc: [x%, y%]. Hàng trước nằm thấp, hàng sau chồng lên cao dần.
  const BOX_SLOTS = [[38, 96], [50, 96], [62, 96], [44, 92], [56, 92], [32, 93],
                     [68, 93], [26, 90], [74, 90], [50, 88], [38, 87], [62, 87]];
  function position(g) {
    const j = frac(g.id * 0.6180339887);
    if (g.icon === "box") {
      const n = BOX_SLOTS.length, [x, y] = BOX_SLOTS[(g.id * 5) % n];
      const lap = Math.floor(g.id / n) % 3;                    // quà nhiều thì xếp chồng lên
      return { x: x + (j - .5) * 2.4, y: y - lap * 3.4, s: 11 - lap * .8 };
    }
    // Đồ treo trên tán: rải đều theo diện tích tam giác (nhiều hơn ở tầng dưới)
    const a = frac(.5 + g.id * 0.7548776662), b = frac(.5 + g.id * 0.5698402910);
    const y = 14 + 66 * Math.sqrt(a), hw = (y - 8.7) / 81.7 * 42 * .8;
    return { x: 50 + (b * 2 - 1) * hw, y, s: 7.6 + j * 2 };
  }

  function addGift(g, { delay = 0, fresh = false } = {}) {
    if (state.gifts.has(g.id)) return null;
    state.gifts.set(g.id, g);
    state.lastId = Math.max(state.lastId, g.id);
    const p = position(g), c = colorOf(g.color), ic = iconOf(g.icon);
    const b = el("button", "gift" + (g.icon === "box" ? " is-box" : ""));
    b.type = "button"; b.dataset.id = g.id;
    b.style.cssText = `--x:${p.x}%;--y:${p.y}%;--s:${p.s};--c:${c.hex};--d:${-(g.id % 7) * .6}s;--delay:${delay}ms;z-index:${Math.round(p.y)}`;
    b.setAttribute("aria-label", `${ic.label} của ${g.name}. Bấm để đọc lời chúc`);
    const fall = el("span", "fall"), face = el("span", "face");
    face.appendChild(iconMarkup(g));
    fall.appendChild(face);
    b.append(fall, el("span", "tip", g.name));
    b.addEventListener("click", () => openCard(g));
    $("#gifts").appendChild(b);
    state.nodes.set(g.id, b);
    updateEmpty();
    return b;
  }

  // Cây trống thì hiện lời nhắc treo quà đầu tiên, có quà rồi thì ẩn đi
  function updateEmpty() {
    const n = state.gifts.size;
    $("#emptyHint").hidden = n > 0;
    $("#count").textContent = n ? `Trên cây đang có ${n} món quà` : "Cây thông đang chờ món quà đầu tiên";
  }

  function centerOf(node) {
    const r = node.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  }

  /* ---------- Hộp thoại ---------- */
  document.querySelectorAll("dialog").forEach(d => {
    d.addEventListener("click", e => { if (e.target === d) d.close(); });
    d.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => d.close()));
  });

  function openCard(g) {
    const c = colorOf(g.color), card = $("#cardDlg");
    $(".tag", card).style.setProperty("--c", c.hex);
    const icon = $("#cardIcon");
    icon.replaceChildren(iconMarkup(g));
    $("#cardFrom").textContent = `Quà của ${g.name}`;
    const wishEl = $("#cardWish");
    wishEl.textContent = g.hidden ? LOCKED : g.wish;
    wishEl.classList.toggle("locked", !!g.hidden);
    const d = new Date(g.created);
    $("#cardMeta").textContent = `${iconOf(g.icon).label} · ${isNaN(d) ? "" : d.toLocaleDateString("vi-VN")}`;
    $("#listDlg").close();
    card.showModal();
  }

  function openList() {
    const ul = $("#giftList");
    ul.replaceChildren();
    [...state.gifts.values()].sort((a, b) => b.id - a.id).forEach(g => {
      const li = el("li"), btn = el("button");
      btn.type = "button";
      const ic = el("span", "li-icon"); ic.style.setProperty("--c", colorOf(g.color).hex);
      ic.appendChild(iconMarkup(g));
      const tx = el("span", "li-text"); tx.append(el("b", "", g.name), el("small", g.hidden ? "locked" : "", g.hidden ? LOCKED : g.wish));
      btn.append(ic, tx);
      btn.addEventListener("click", () => openCard(g));
      li.appendChild(btn); ul.appendChild(li);
    });
    $("#listTitle").textContent = state.owner ? "Mọi người đã chúc gì?" : "Ai đã gửi quà?";
    $("#listDlg").showModal();
  }

  /* ---------- Form ---------- */
  function buildForm() {
    const radio = (name, value, checked) => {
      const i = el("input"); i.type = "radio"; i.name = name; i.value = value; i.checked = checked; return i;
    };
    const { icons, colors, styles } = state.catalog;
    icons.forEach((ic, k) => {
      const l = el("label", "chip"); l.append(radio("icon", ic.key, k === 0), el("span", "", `${ic.emoji} ${ic.label}`));
      $("#iconChips").appendChild(l);
    });
    colors.forEach((c, k) => {
      const l = el("label", "swatch"), s = el("span");
      l.style.setProperty("--c", c.hex); l.title = c.label;
      const i = radio("color", c.key, k === 0); i.setAttribute("aria-label", c.label);
      l.append(i, s); $("#colorSwatches").appendChild(l);
    });
    styles.forEach((st, k) => {
      const l = el("label", "chip"); l.append(radio("style", st.key, k === 0), el("span", "", st.label));
      $("#styleChips").appendChild(l);
    });
    const form = $("#giftForm");
    const syncStyle = () => { $("#styleField").hidden = form.icon.value !== "box"; };
    form.addEventListener("change", syncStyle);
    form.wish.addEventListener("input", () => { $("#wishCount").textContent = form.wish.value.length; });
    form.addEventListener("submit", submitGift);
    syncStyle();
  }

  async function submitGift(e) {
    e.preventDefault();
    const form = e.target, err = $("#formError"), btn = $("#submitBtn");
    err.textContent = "";
    const name = form.name.value.trim();
    if (!name) { err.textContent = "Bạn chưa nhập tên nè."; form.name.focus(); return; }
    btn.disabled = true;
    try {
      const gift = await api("/api/gifts", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name, wish: form.wish.value, icon: form.icon.value, color: form.color.value, style: form.style.value,
        }),
      });
      store.set("gt-name", name);
      $("#formDlg").close();
      form.wish.value = ""; $("#wishCount").textContent = "0";
      const node = addGift(gift, { fresh: true });
      toast(`${gift.name} vừa treo một món quà lên cây`);
      window.TreeSpin?.faceFront();
      celebrate(node);
    } catch (ex) {
      err.textContent = ex.message;
    } finally { btn.disabled = false; }
  }

  function celebrate(node) {
    if (!node) return;
    setTimeout(() => {
      const [x, y] = centerOf(node);
      node.classList.add("pulse");
      FX.burst(x, y);
      window.SnowShake?.shake({ strength: .9 });
      window.Fun?.cheer(state.gifts.get(+node.dataset.id)?.name);
      setTimeout(() => FX.burst(x - 70, y - 60, { n: 50, speed: 200 }), 220);
      setTimeout(() => FX.burst(x + 70, y - 90, { n: 50, speed: 200 }), 420);
    }, 850);
  }

  let toastTimer;
  function toast(msg, ms = 3200) {
    const t = $("#toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), ms);
  }
  window.UI = { toast };   // cho js/tree-spin.js hiện thông báo

  /* ---------- Copy link gửi quà ---------- */
  async function copyLink() {
    const url = location.origin + location.pathname;
    let ok = false;
    try { await navigator.clipboard.writeText(url); ok = true; }
    catch {   // trình duyệt không cho clipboard (http thường): dùng cách cũ
      const t = document.createElement("textarea");
      t.value = url; t.setAttribute("readonly", ""); t.style.cssText = "position:fixed;opacity:0";
      document.body.appendChild(t); t.select();
      try { ok = document.execCommand("copy"); } catch { /* bỏ qua */ }
      t.remove();
    }
    const h = location.hostname;
    const isLocal = /^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h === "[::1]" || h.endsWith(".local");
    if (!ok) toast(`Chưa copy được, bạn tự copy giúp mình nhé: ${url}`, 6000);
    else if (isLocal) toast("Đã copy, nhưng đây là link trong máy/mạng nhà bạn nên bạn bè ở xa chưa mở được. Xem README để đưa lên mạng nhé.", 7000);
    else toast("Đã copy link gửi quà, dán cho bạn bè nhé!");
  }

  /* ---------- Nút bật/tắt hiệu ứng ---------- */
  const LIGHT_MODES = [["twinkle", "nhấp nháy"], ["chase", "chạy đuổi"], ["steady", "sáng đều"]];
  function setLights(mode) {
    const m = LIGHT_MODES.find(x => x[0] === mode) || LIGHT_MODES[0];
    body.dataset.lights = m[0];
    $("#cycleLights").textContent = `Đèn: ${m[1]}`;
    store.set("gt-lights", m[0]);
  }
  function setSnow(on) {
    body.dataset.snow = on ? "on" : "off";
    $("#toggleSnow").setAttribute("aria-pressed", on);
    $("#toggleSnow").textContent = `Tuyết: ${on ? "bật" : "tắt"}`;
    FX.setSnow(on);
    store.set("gt-snow", on ? "on" : "off");
  }

  /* ---------- Khởi động ---------- */
  async function init() {
    buildLights();
    FX.fireflies($("#fireflies"));
    $("#openForm").addEventListener("click", () => {
      const f = $("#giftForm");
      if (!f.name.value) f.name.value = store.get("gt-name", "");
      $("#formError").textContent = "";
      $("#formDlg").showModal();
      f.name.focus();
    });
    $("#openList").addEventListener("click", openList);
    $("#copyLink").addEventListener("click", copyLink);
    $("#emptyHint").addEventListener("click", () => $("#openForm").click());
    $("#toggleSnow").addEventListener("click", () => setSnow(body.dataset.snow !== "on"));
    $("#cycleLights").addEventListener("click", () => {
      const i = LIGHT_MODES.findIndex(x => x[0] === body.dataset.lights);
      setLights(LIGHT_MODES[(i + 1) % LIGHT_MODES.length][0]);
    });
    setLights(store.get("gt-lights", "twinkle"));
    setSnow(store.get("gt-snow", FX.reduce ? "off" : "on") === "on");

    try {
      const [catalog, gifts, me] = await Promise.all([api("/api/catalog"), api("/api/gifts"), api("/api/me")]);
      state.catalog = catalog;
      state.owner = !!me.owner;
      if (state.owner) $("#count").dataset.owner = "1";
      buildForm();
      gifts.sort((a, b) => a.id - b.id).forEach((g, i) => addGift(g, { delay: Math.min(i * 140, 1800) }));
      updateEmpty();
    } catch (ex) {
      $("#count").textContent = "Chưa tải được quà trên cây. Bạn kiểm tra xem server Python có đang chạy không nhé.";
      return;
    }
    // Quà do người khác gửi sẽ tự rơi xuống cây (hỏi server mỗi 8 giây)
    setInterval(async () => {
      if (document.hidden) return;
      try {
        const fresh = await api(`/api/gifts?after=${state.lastId}`);
        fresh.forEach(g => {
          const n = addGift(g, { fresh: true });
          if (n) setTimeout(() => { FX.sparkle(...centerOf(n)); window.SnowShake?.shake({ strength: .75 }); window.Fun?.cheer(g.name); }, 900);
        });
      } catch { /* mạng chập chờn: thử lại lượt sau */ }
    }, 8000);
  }
  init();
})();
