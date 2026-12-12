/* Tuyết phủ trên các tầng tán + rũ tuyết: cây rung, cụm tuyết rơi quanh tán và gốc cây,
   rồi tuyết dần đầy lại. Xuất ra window.SnowShake.
   Cần: #snowCaps (index.html), FX.snowfall (effects.js). Gọi từ app.js khi có quà mới. */
(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const NS = "http://www.w3.org/2000/svg";
  const $ = (s, root = document) => root.querySelector(s);
  const rand = (a, b) => a + Math.random() * (b - a);

  const api = { shake() {}, level: () => 1 };
  window.SnowShake = api;

  const box = $("#treeBox"), caps = $("#snowCaps"), svg = $(".tree-svg"), sway = $(".sway"), ground = $(".ground");
  if (!box || !caps || !svg || !sway) return;

  /* ---------- Dựng lớp tuyết phủ ---------- */
  // Số ngẫu nhiên cố định, để hình dạng lớp tuyết giống nhau mỗi lần tải trang
  let seed = 20261225;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const r2 = (a, b) => a + rnd() * (b - a);
  const mk = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };

  const FRAC = [.5, .42, .37, .33];   // phần trên của mỗi tầng được phủ tuyết (tầng 1 = ngọn)
  const SIDE = [2, 3, 3, 4];          // số cụm tuyết dọc mỗi bên sườn
  const BASE = [1, 1, 2, 3];          // số cụm tuyết dọc mép đáy tầng
  const lumps = [];

  [1, 2, 3, 4].forEach((n, ti) => {
    const poly = $(".t" + n, svg);
    if (!poly) return;
    const [A, B, C] = poly.getAttribute("points").trim().split(/\s+/).map(p => p.split(",").map(Number));
    const H = B[1] - A[1], hw = C[0] - A[0], len = Math.hypot(hw, H);
    const g = mk("g", { class: "sc" + n }, caps);       // cùng kiểu gió lắc với tầng lá (tree.css)
    const layer = mk("g", { class: "cap-layer" }, g);

    // Mũ tuyết: đỉnh tầng đến một đường lượn sóng, lấn ra mép lá một chút
    const f = FRAC[ti], o = 3.6;
    const L = [A[0] - hw * f - (H / len) * o, A[1] + H * f - (hw / len) * o];
    const R = [A[0] + hw * f + (H / len) * o, L[1]];
    let d = `M${A[0]} ${A[1] - 3.5}L${L[0].toFixed(1)} ${L[1].toFixed(1)}`;
    const m = Math.max(4, Math.round((R[0] - L[0]) / 16));
    for (let j = 0; j < m; j++) {
      const xa = L[0] + (R[0] - L[0]) * j / m, xb = L[0] + (R[0] - L[0]) * (j + 1) / m;
      d += `Q${((xa + xb) / 2).toFixed(1)} ${(L[1] + r2(6, 11)).toFixed(1)} ${xb.toFixed(1)} ${L[1].toFixed(1)}`;
    }
    d += "Z";
    mk("path", { class: "cap-shade", d, transform: "translate(0 3.5)" }, layer);
    mk("path", { class: "cap", d }, layer);

    // Các cụm tuyết: dọc hai sườn và mép đáy tầng. Đây là phần sẽ rơi khi rũ.
    const spots = [];
    for (const sgn of [-1, 1]) {
      for (let q = 0; q < SIDE[ti]; q++) {
        const t = f + .1 + (.92 - f - .1) * (q + .5) / SIDE[ti] + r2(-.04, .04);
        spots.push([A[0] + sgn * hw * t + sgn * 1.5, A[1] + H * t - 1.5]);
      }
    }
    for (let q = 0; q < BASE[ti]; q++) {
      spots.push([B[0] + 16 + (C[0] - B[0] - 32) * (q + .5) / BASE[ti] + r2(-8, 8), B[1] - 4]);
    }
    for (const [x, y] of spots) {
      const rx = r2(5, 8.5) * (.8 + ti * .1), ry = rx * .72;
      const el = mk("g", { class: "lump" }, g);
      mk("ellipse", { class: "lump-shade", cx: x.toFixed(1), cy: (y + ry * .3).toFixed(1), rx: rx.toFixed(1), ry: ry.toFixed(1) }, el);
      mk("ellipse", { class: "lump-main", cx: x.toFixed(1), cy: y.toFixed(1), rx: rx.toFixed(1), ry: ry.toFixed(1) }, el);
      lumps.push({ el, tier: ti, k: 0 });
    }
  });
  // Ngưỡng đầy lại của từng cụm: trộn thứ tự để tuyết bám lại rải đều, không theo hàng
  const order = lumps.map((_, i) => i).sort(() => rnd() - .5);
  order.forEach((idx, rank) => { lumps[idx].k = (rank + .5) / lumps.length; });

  /* ---------- Độ đầy của tuyết: 1 = đầy, 0 = vừa rũ xong (vẫn còn lớp mỏng) ---------- */
  const REFILL_MS = 14000;
  let level = 1, lastShake = 0, holdUntil = 0;
  function applyLevel() {
    caps.style.setProperty("--snow", level.toFixed(3));
    for (const l of lumps) l.el.classList.toggle("gone", l.k > level);
  }
  setInterval(() => {
    if (level >= 1 || performance.now() < holdUntil) return;
    level = Math.min(1, level + 700 / REFILL_MS);
    applyLevel();
  }, 700);

  /* ---------- Cây rung: thân lắc, từng tầng lá + dây đèn + tuyết rung lệch pha ---------- */
  const wobble = [...svg.querySelectorAll(".t1,.t2,.t3,.t4,.lg1,.lg2,.lg3,.lg4,.sc1,.sc2,.sc3,.sc4")];
  function rock(s) {
    const dur = 950;
    try {
      sway.animate([
        { translate: "0 0", rotate: "0deg" },
        { translate: `${-1.4 * s}px 0`, rotate: `${-2 * s}deg`, offset: .14 },
        { translate: `${1.2 * s}px 0`, rotate: `${1.7 * s}deg`, offset: .3 },
        { translate: `${-.8 * s}px 0`, rotate: `${-1.1 * s}deg`, offset: .48 },
        { translate: `${.5 * s}px 0`, rotate: `${.6 * s}deg`, offset: .68 },
        { translate: "0 0", rotate: "0deg" },
      ], { duration: dur, easing: "ease-out" });
      wobble.forEach(el => {
        const i = +el.classList[0].slice(-1), a = (i % 2 ? 1 : -1) * 2.6 * s;
        el.animate([
          { transform: "skewX(0deg)" },
          { transform: `skewX(${a}deg)`, offset: .2 },
          { transform: `skewX(${-a * .7}deg)`, offset: .45 },
          { transform: `skewX(${a * .35}deg)`, offset: .72 },
          { transform: "skewX(0deg)" },
        ], { duration: dur + i * 60, delay: (4 - i) * 30, composite: "add", easing: "ease-out" });
      });
    } catch { /* trình duyệt cũ chưa có Web Animations: bỏ qua phần rung */ }
  }

  /* ---------- Rũ tuyết ---------- */
  function shake({ strength = 1 } = {}) {
    const now = performance.now();
    if (now - lastShake < 450) return;          // bấm liên tục thì bỏ bớt
    lastShake = now;
    const s = Math.max(.4, Math.min(1.4, strength));
    const falling = lumps.filter(l => !l.el.classList.contains("gone"));
    level = 0;
    holdUntil = now + 2200;                      // chờ tuyết rơi xong rồi mới đầy lại

    if (reduce) { applyLevel(); return; }        // giảm chuyển động: chỉ mờ dần, không rung, không hạt rơi

    rock(s);
    const sr = svg.getBoundingClientRect(), br = box.getBoundingClientRect();
    const k = sr.width / 400, cx = sr.left + sr.width / 2;
    const groundY = () => br.top + br.height * rand(.93, .99);
    const list = [];

    falling.forEach(l => {
      const rc = l.el.getBoundingClientRect();
      const x = rc.left + rc.width / 2, y = rc.top + rc.height / 2;
      const side = Math.abs(x - cx) < 8 * k ? (Math.random() < .5 ? -1 : 1) : Math.sign(x - cx);
      const delay = rand(0, 300) + l.tier * 30;
      // một nửa số cụm rơi tới gốc cây, nửa còn lại vỡ ra trên tầng lá bên dưới
      const land = Math.random() < .45 ? Math.min(groundY(), y + rand(35, 120) * k) : groundY();
      list.push({ x, y, r: Math.max(3.6, rc.width * .36) * Math.sqrt(s), vx: side * rand(12, 60) * k, vy: rand(0, 40), land, delay });
      for (let q = 0; q < 2; q++) {
        list.push({ x: x + rand(-6, 6) * k, y, r: rand(1.1, 2.4), vx: side * rand(4, 40), vy: rand(0, 30), land: groundY(), delay: delay + rand(0, 120) });
      }
      setTimeout(() => l.el.classList.add("gone"), delay);
    });
    // lớp tuyết mỏng trên mép các tầng cũng bay ra vài hạt vụn
    [[52, 190, 70], [100, 300, 108], [170, 390, 140], [250, 470, 170]].forEach(([ay, by, h], ti) => {
      const fy = ay + (by - ay) * FRAC[ti];
      for (let q = 0; q < Math.round(5 * s); q++) {
        const X = 200 + (Math.random() * 2 - 1) * h * FRAC[ti];
        list.push({ x: sr.left + X * k, y: sr.top + (fy + rand(0, 8)) * k, r: rand(1.1, 2.6), vx: (X - 200) * k * .25 + rand(-12, 12), vy: rand(0, 25), land: groundY(), delay: rand(0, 420) });
      }
    });
    FX.snowfall(list);

    if (ground) {
      ground.classList.remove("dusted");
      setTimeout(() => { void ground.offsetWidth; ground.classList.add("dusted"); }, 650);
    }
  }
  api.shake = shake;
  api.level = () => level;

  /* ---------- Cách kích hoạt: bấm nút, bấm vào cây (js/tree-spin.js đặt data-drag khi đang kéo để không rũ nhầm) ---------- */
  $("#shakeSnow")?.addEventListener("click", () => shake({ strength: 1.1 }));
  box.addEventListener("click", e => {
    if (e.target.closest("button") || box.dataset.drag) return;
    shake({ strength: 1 });
  });
  applyLevel();
})();
