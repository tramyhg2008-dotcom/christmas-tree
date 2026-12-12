/* Điệu nhảy của ông già Noel + người tuyết, và các nhân vật chạy ngang màn hình. Xuất ra window.Fun */
(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const $ = s => document.querySelector(s);
  const api = { cheer() {}, run() {}, reduce };
  window.Fun = api;
  if (reduce) return;   // ai bật "giảm chuyển động" thì đứng yên cho dễ chịu

  /* ---------- Điệu nhảy ---------- */
  const DANCES = {
    bounce: ["Nhún nhảy nào!", "Bật lên, bật lên!"],
    sway:   ["Lắc hông nè!", "Lắc lư lắc lư~"],
    hop:    ["Lò cò lò cò!", "Nhảy lò cò nè!"],
    spin:   ["Xoay một vòng!", "Chóng mặt quá trời!"],
    wave:   ["Chào cả nhà nha!", "Noel vui nha!"],
    jelly:  ["Người mình dẻo ghê!", "Rung rinh rung rinh~"],
  };
  const cast = [
    { el: $(".snowman"), bub: $(".bubble-sn"), dance: "sway" },
    { el: $(".santa"), bub: $(".bubble-santa"), dance: "bounce" },
  ].filter(c => c.el);
  let cheerUntil = 0;

  function setDance(c, name, say) {
    c.dance = name; c.el.dataset.dance = name;
    if (say && c.bub) {
      c.bub.textContent = say; c.bub.classList.add("show");
      clearTimeout(c.bt); c.bt = setTimeout(() => c.bub.classList.remove("show"), 2400);
    }
  }
  function nextDance(c) {
    if (performance.now() < cheerUntil) return;
    const others = cast.filter(x => x !== c).map(x => x.dance);
    const name = pick(Object.keys(DANCES).filter(n => n !== c.dance && !others.includes(n)));
    setDance(c, name, Math.random() < .65 ? pick(DANCES[name]) : null);
  }
  cast.forEach((c, i) => {
    (function loop() {
      setTimeout(() => { if (!document.hidden) nextDance(c); loop(); }, rand(5500, 9500) + i * 900);
    })();
  });

  /* ---------- Chạy ngang màn hình ---------- */
  const layer = $("#runway");
  let active = 0;
  const KINDS = {
    snowman: { e: "⛄", cls: "runner-slide", ground: 1, size: [46, 60], dur: [9, 13] },
    penguin: { e: "🐧", cls: "runner-slide", ground: 1, size: [38, 50], dur: [8, 11] },
    deer:    { e: "🦌", cls: "runner-hop", ground: 1, size: [46, 60], dur: [7, 10] },
    santa:   { e: "🎅", cls: "runner-hop", ground: 1, size: [44, 56], dur: [8, 11] },
    gift:    { e: "🎁", cls: "runner-spin", size: [34, 48], dur: [7, 10] },
    meteor:  { cls: "meteor", size: [120, 180], dur: [1.6, 2.4] },
  };
  function run(kind) {
    const k = KINDS[kind] || KINDS.gift;
    if (!layer || active >= 3) return;
    const W = innerWidth, H = innerHeight;
    const size = rand(...k.size), dur = rand(...k.dur), ltr = Math.random() < .5;
    const pad = k.e ? size * 1.5 : size + 40;
    const x0 = ltr ? -pad : W + pad, x1 = ltr ? W + pad : -pad;
    let y0, y1;
    if (k.ground) y0 = y1 = H - (W < 600 ? 175 : 115) - size;   // chạy trên nền, nằm trên thanh nút
    else { y0 = rand(.08, .38) * H; y1 = y0 + (k.e ? rand(-.1, .16) : rand(.15, .3)) * H; }

    const wrap = document.createElement("div");
    wrap.className = "runner " + k.cls;
    wrap.style.cssText = `--x0:${x0}px;--y0:${y0}px;--x1:${x1}px;--y1:${y1}px;--dur:${dur}s;--sz:${size}px`;
    const inner = document.createElement("span");
    if (k.e) inner.textContent = k.e;
    else inner.style.setProperty("--rot", Math.atan2(y1 - y0, x1 - x0) * 180 / Math.PI + "deg");
    wrap.appendChild(inner);
    layer.appendChild(wrap);
    active++;
    let done = false;
    const clean = () => { if (!done) { done = true; wrap.remove(); active--; } };
    wrap.addEventListener("animationend", e => { if (e.target === wrap) clean(); });
    setTimeout(clean, dur * 1000 + 1500);
  }

  (function loop() {
    setTimeout(() => {
      if (!document.hidden && active < 2) run(pick(["snowman", "penguin", "deer", "santa", "gift", "meteor", "meteor"]));
      loop();
    }, rand(10000, 20000));
  })();
  setTimeout(() => run("meteor"), 3500);

  /* ---------- Ăn mừng khi có quà mới ---------- */
  api.run = run;
  api.cheer = name => {
    cheerUntil = performance.now() + 5200;
    const who = String(name || "").slice(0, 10);
    if (cast[0]) setDance(cast[0], "jelly", who ? `Quà của ${who} nè!` : "Có quà mới nè!");
    if (cast[1]) setDance(cast[1], "wave", "Ho ho ho! Cảm ơn nha!");
    setTimeout(() => run("gift"), 600);
    setTimeout(() => run("meteor"), 1300);
    setTimeout(() => cast.forEach(nextDance), 5300);
  };
})();
