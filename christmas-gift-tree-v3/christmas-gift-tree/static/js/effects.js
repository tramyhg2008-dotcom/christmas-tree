/* Hiệu ứng nền: sao nhấp nháy, tuyết nhiều lớp, pháo hoa/lấp lánh. Xuất ra window.FX */
(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rand = (a, b) => a + Math.random() * (b - a);

  /* --- Sao --- */
  const starsEl = document.getElementById("stars");
  for (let i = 0; i < 70; i++) {
    const s = document.createElement("i");
    const size = rand(1, 3);
    s.style.cssText = `left:${rand(0, 100)}%;top:${rand(0, 72)}%;width:${size}px;height:${size}px;` +
      `--dur:${rand(2, 6)}s;--off:${-rand(0, 6)}s`;
    starsEl.appendChild(s);
  }

  /* --- Canvas --- */
  const snowC = document.getElementById("snow"), sx = snowC.getContext("2d");
  const fxC = document.getElementById("fx"), fx = fxC.getContext("2d");
  let W = 0, H = 0;
  function resize() {
    W = innerWidth; H = innerHeight;
    for (const c of [snowC, fxC]) { c.width = W * dpr; c.height = H * dpr; }
    sx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fx.setTransform(dpr, 0, 0, dpr, 0, 0);
    seedSnow();
  }

  /* --- Tuyết 3 lớp: xa (nhỏ, chậm, mờ) -> gần (to, nhanh, rõ) --- */
  const LAYERS = [
    { share: .5, r: [.7, 1.5], v: [16, 28], a: .4, sway: 10 },
    { share: .3, r: [1.6, 2.8], v: [32, 50], a: .7, sway: 18 },
    { share: .2, r: [3.2, 5], v: [64, 96], a: .9, sway: 30, glow: true },
  ];
  let flakes = [], snowOn = false, snowRaf = 0, lastSnow = 0;
  const mkFlake = (L, anywhere) => ({
    L, x: rand(0, W), y: anywhere ? rand(0, H) : -10,
    r: rand(...L.r), vy: rand(...L.v), ph: rand(0, 6.28), sp: rand(.4, 1.1),
  });
  function seedSnow() {
    const total = Math.round(Math.min((W * H) / 9000, 220) * (reduce ? .4 : 1));
    flakes = [];
    LAYERS.forEach(L => { for (let i = 0; i < total * L.share; i++) flakes.push(mkFlake(L, true)); });
  }
  function snowTick(t) {
    const dt = Math.min((t - lastSnow) / 1000, .05); lastSnow = t;
    sx.clearRect(0, 0, W, H);
    const wind = Math.sin(t / 4000) * 14;
    for (const f of flakes) {
      f.y += f.vy * dt; f.ph += f.sp * dt;
      f.x += (Math.sin(f.ph) * f.L.sway + wind * (f.r / 3)) * dt;
      if (f.y > H + 10) Object.assign(f, mkFlake(f.L, false));
      if (f.x > W + 10) f.x = -10; else if (f.x < -10) f.x = W + 10;
      sx.globalAlpha = f.L.a;
      sx.fillStyle = "#fff";
      sx.shadowBlur = f.L.glow ? 8 : 0; sx.shadowColor = "#cfe3ff";
      sx.beginPath(); sx.arc(f.x, f.y, f.r, 0, 6.283); sx.fill();
    }
    snowRaf = requestAnimationFrame(snowTick);
  }
  function setSnow(on) {
    snowOn = on;
    cancelAnimationFrame(snowRaf); snowRaf = 0;
    if (on) { lastSnow = performance.now(); snowRaf = requestAnimationFrame(snowTick); }
    else sx.clearRect(0, 0, W, H);
  }

  /* --- Pháo hoa / lấp lánh --- */
  const PALETTE = ["#ffd166", "#ff5d73", "#7cf5c4", "#6ec1ff", "#ffffff", "#d9a7ff"];
  let parts = [], fxRaf = 0, lastFx = 0;
  function fxTick(t) {
    const dt = Math.min((t - lastFx) / 1000, .05); lastFx = t;
    fx.clearRect(0, 0, W, H);
    fx.globalCompositeOperation = "lighter";
    fx.lineCap = "round";
    parts = parts.filter(p => (p.life += dt) < p.max);
    for (const p of parts) {
      const px = p.x, py = p.y;
      p.vy += 150 * dt; p.vx *= .985; p.vy *= .985;
      p.x += p.vx * dt; p.y += p.vy * dt;
      fx.globalAlpha = 1 - p.life / p.max;
      fx.strokeStyle = p.c; fx.lineWidth = p.r;
      fx.beginPath(); fx.moveTo(px, py); fx.lineTo(p.x, p.y); fx.stroke();
    }
    fx.globalCompositeOperation = "source-over";
    drawClumps(dt);
    fxRaf = (parts.length || clumps.length) ? requestAnimationFrame(fxTick) : 0;
    if (!fxRaf) fx.clearRect(0, 0, W, H);
  }
  /* --- Cụm tuyết rơi khi rũ tuyết: nặng thì rơi thẳng, vụn thì lả tả; chạm đất/tán dưới thì tan thành bụi --- */
  let clumps = [];
  function snowfall(list) {
    for (const c of list) {
      clumps.push({
        x: c.x, y: c.y, vx: c.vx || 0, vy: c.vy || 0, r: c.r, land: c.land, delay: (c.delay || 0) / 1000,
        big: c.r > 3.2, a: 1, ph: rand(0, 6.283), landed: false, fade: c.fade || (c.r > 3.2 ? 3.2 : 2),
      });
    }
    if (clumps.length && !fxRaf) { lastFx = performance.now(); fxRaf = requestAnimationFrame(fxTick); }
  }
  function puff(c) {   // vài hạt bụi bắn lên khi cụm tuyết vỡ ra
    const n = c.big ? 5 : 1;
    for (let i = 0; i < n; i++) clumps.push({
      x: c.x + rand(-c.r, c.r), y: c.y - 1, vx: rand(-55, 55), vy: -rand(25, 90), r: rand(1, 2.2),
      land: 1e9, delay: 0, big: false, a: .9, ph: rand(0, 6.283), landed: false, fade: 1.6,
    });
  }
  function drawClumps(dt) {
    if (!clumps.length) return;
    fx.save();
    fx.shadowColor = "rgba(190, 215, 255, .7)";
    for (const c of clumps) {
      if (c.delay > 0) { c.delay -= dt; continue; }
      if (!c.landed) {
        if (c.big) c.vy += 640 * dt;
        else { c.ph += dt * 5; c.vx += Math.sin(c.ph) * 70 * dt; c.vy = Math.min(c.vy + 170 * dt, 95); }
        c.vx *= 1 - .7 * dt;
        c.x += c.vx * dt; c.y += c.vy * dt;
        if (c.y >= c.land) { c.y = c.land; c.landed = true; puff(c); }
      } else c.a -= c.fade * dt;
      if (c.a <= 0) continue;
      const sq = c.landed && c.big ? 1 - c.a * .45 : 0;        // cụm lớn dẹt ra khi chạm đất
      fx.globalAlpha = Math.min(1, c.a);
      fx.shadowBlur = c.big ? 8 : 0;
      fx.fillStyle = "#f6faff";
      const blob = (x, y, rx, ry) => { fx.moveTo(x + rx, y); fx.ellipse(x, y, rx, ry, 0, 0, 6.283); };
      fx.beginPath();
      blob(c.x, c.y, c.r * (1 + sq * .9), c.r * (1 - sq * .5));
      if (c.big) {
        blob(c.x - c.r * .7, c.y + c.r * .25, c.r * .65, c.r * .55);
        blob(c.x + c.r * .7, c.y + c.r * .2, c.r * .6, c.r * .5);
      }
      fx.fill();
    }
    fx.restore();
    clumps = clumps.filter(c => c.a > 0 && c.y < H + 40);
  }

  function burst(x, y, { n = 80, speed = 260 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, 6.283), sp = Math.sqrt(Math.random()) * speed;
      parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0,
        max: rand(.9, 1.7), c: PALETTE[i % PALETTE.length], r: rand(1.5, 3.2) });
    }
    if (!fxRaf) { lastFx = performance.now(); fxRaf = requestAnimationFrame(fxTick); }
  }

  /* --- Đom đóm: chỉ là các chấm CSS bay lờ lững quanh cây --- */
  function fireflies(box) {
    if (!box || reduce) return;
    const n = innerWidth < 600 ? 10 : 18;
    for (let i = 0; i < n; i++) {
      const f = document.createElement("i");
      f.style.cssText = `left:${rand(0, 100)}%;top:${rand(8, 100)}%;--t:${rand(7, 13).toFixed(1)}s;--o:${-rand(0, 12).toFixed(1)}s;` +
        `--dx:${rand(-40, 40).toFixed(0)}px;--dy:${rand(-60, 20).toFixed(0)}px`;
      box.appendChild(f);
    }
  }

  addEventListener("resize", resize);
  resize();
  window.FX = { fireflies, burst, snowfall, sparkle: (x, y) => burst(x, y, { n: 14, speed: 90 }), setSnow, reduce };
})();
