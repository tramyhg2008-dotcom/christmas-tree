/* Xoay góc nhìn cây thông (giả 3D, quanh trục thân cây). Xuất ra window.TreeSpin.
   Nguồn điều khiển (cộng dồn, giới hạn ±50°):
     1. Kéo chuột / vuốt ngang trên cây (luôn dùng được, kể cả máy không có cảm biến)
     2. Nút "Cảm biến": DeviceOrientationEvent (iOS hỏi quyền khi bấm nút)
     3. Nút "Camera": theo dõi chuyển động trước camera (xử lý ngay trên máy, không gửi đi đâu)
   Cái gì xoay: bóng đèn chạy vòng quanh cây (kể cả nửa sau), quà treo và hộp quà dưới gốc,
   ngôi sao, vùng sáng trên lá, bóng đổ trên nền tuyết, nhân vật hai bên (dịch nhẹ).
   Tán lá là hình nón đối xứng nên bản thân hình dáng không đổi khi xoay. */
(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, root = document) => root.querySelector(s);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const D2R = Math.PI / 180;
  const MAX = 50 * D2R;                 // góc xoay tối đa mỗi bên
  const SENSOR_GAIN = 1.6;              // nghiêng máy 30° thì cây xoay ~48°
  const SENSOR_SIGN = 1;                // đổi thành -1 nếu muốn cây xoay ngược chiều nghiêng máy

  const api = { faceFront() {}, set() {} };
  window.TreeSpin = api;

  const box = $("#treeBox"), svg = $(".tree-svg"), giftsEl = $("#gifts");
  if (!box || !svg || !giftsEl) return;
  const lightsRoot = $("#lights"), starG = $(".star-g", svg);
  const grads = [1, 2, 3, 4].map(n => document.getElementById("pine" + n)).filter(Boolean);
  const toast = (m, ms) => window.UI?.toast ? window.UI.toast(m, ms) : console.info(m);

  /* ---------- Toán xoay từ cảm biến (quaternion), tránh lỗi "gimbal lock" khi cầm máy dựng đứng ---------- */
  const qmul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
  const qz = t => [0, 0, Math.sin(t / 2), Math.cos(t / 2)];
  const qx = t => [Math.sin(t / 2), 0, 0, Math.cos(t / 2)];
  const qy = t => [0, Math.sin(t / 2), 0, Math.cos(t / 2)];
  const qFrom = (alpha, beta, gamma) => qmul(qmul(qz(alpha), qx(beta)), qy(gamma));   // thứ tự Z-X'-Y'' của W3C
  const qConj = q => [-q[0], -q[1], -q[2], q[3]];
  function twist(q, axis) {             // góc xoay của q quanh một trục (radian)
    if (q[3] < 0) q = q.map(v => -v);
    return 2 * Math.atan2(q[0] * axis[0] + q[1] * axis[1] + q[2] * axis[2], q[3]);
  }
  // Trục "hướng lên" của màn hình theo chiều đang cầm máy: xoay quanh trục này = nghiêng trái/phải
  function screenUp() {
    const a = (((screen.orientation?.angle ?? window.orientation ?? 0) % 360) + 360) % 360;
    return a === 90 ? [1, 0, 0] : a === 180 ? [0, -1, 0] : a === 270 ? [-1, 0, 0] : [0, 1, 0];
  }
  api._math = { qFrom, qmul, qConj, twist };

  /* ---------- Đăng ký các phần tử xoay theo cây ---------- */
  const bulbs = lightsRoot ? [...lightsRoot.querySelectorAll(".lb")].map(el => {
    const ph = +el.dataset.ph;
    return { el, ry: +el.dataset.ry, rw: +el.dataset.rw, ph, c0: Math.max(Math.cos(ph), 0) };
  }) : [];

  const items = new Map();              // quà (nút .gift) -> thông số vị trí gốc
  function register(el) {
    if (!(el instanceof Element) || !el.classList.contains("gift") || items.has(el)) return;
    const x = parseFloat(el.style.getPropertyValue("--x")), y = parseFloat(el.style.getPropertyValue("--y"));
    if (isNaN(x) || isNaN(y)) return;
    let it;
    if (el.classList.contains("is-box")) {
      // Hộp quà dưới gốc: coi như xếp trên nền quanh thân cây. Hàng càng thấp (y lớn) càng gần người xem.
      it = { box: true, x, y, X: x - 50, Zs: (y - 87) * 1.6 };
    } else {
      // Đồ treo trên tán: nằm trên mặt nón ở góc ph, bán kính R theo độ cao (cùng công thức rải quà trong app.js)
      const R = (y - 8.7) / 81.7 * 42, ph = Math.asin(clamp((x - 50) / R, -.98, .98));
      it = { x, y, R, ph, c0: Math.cos(ph) };
    }
    items.set(el, it);
    place(el, it, cur);
  }
  function place(el, it, yaw) {
    let ox, oy, sc, vis = 1;
    if (it.box) {
      const sn = Math.sin(yaw), cs = Math.cos(yaw);
      const Z2 = it.Zs * cs - it.X * sn;
      ox = it.X * cs + it.Zs * sn - it.X;
      oy = .22 * (Z2 - it.Zs);
      sc = 1 + .006 * (Z2 - it.Zs);
    } else {
      const psi = it.ph + yaw, c = Math.cos(psi);
      ox = 50 + it.R * Math.sin(psi) - it.x;
      oy = 1.6 * (c - it.c0);
      sc = 1 + .12 * (c - it.c0);
      vis = smooth(c, -.1, .3);          // quay ra sau lưng cây thì mờ dần rồi ẩn
    }
    const st = el.style;
    st.setProperty("--ox", ox.toFixed(2) + "%");
    st.setProperty("--oy", oy.toFixed(2) + "%");
    st.setProperty("--sc", sc.toFixed(3));
    st.setProperty("--vis", vis.toFixed(2));
    st.visibility = vis < .02 ? "hidden" : "";
    st.pointerEvents = vis < .35 ? "none" : "";
    st.zIndex = Math.round(it.y + oy);
  }

  /* ---------- Vẽ lại mọi thứ theo góc xoay yaw (radian) ---------- */
  function render(yaw) {
    const sn = Math.sin(yaw);
    for (const b of bulbs) {            // bóng đèn chạy vòng theo dây: x theo sin, độ võng theo cos
      const psi = b.ph + yaw, c = Math.cos(psi);
      const vis = c >= 0 ? 1 : smooth(c, -.25, 0);
      if (vis < .02) { b.el.setAttribute("visibility", "hidden"); continue; }
      const x = 200 + b.rw * Math.sin(psi), y = b.ry + 13 * c * Math.abs(c), sc = 1 + .15 * (c - b.c0);
      b.el.setAttribute("visibility", "visible");
      b.el.setAttribute("opacity", vis.toFixed(2));
      b.el.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${sc.toFixed(3)})`);
    }
    items.forEach((it, el) => place(el, it, yaw));
    if (starG) starG.style.transform = `translateX(${(sn * 4).toFixed(2)}px) scaleX(${Math.cos(yaw * .9).toFixed(4)})`;
    const shift = (sn * .32).toFixed(4);   // vùng sáng trên lá trượt theo góc nhìn (ánh sáng cố định trong thế giới)
    grads.forEach(g => g.setAttribute("gradientTransform", `translate(${shift} 0)`));
    const psi = 35 * D2R + yaw;            // bóng đổ xoay cùng hướng nguồn sáng cố định
    const st = box.style;
    st.setProperty("--sh-x", (9 * Math.sin(psi)).toFixed(2));
    st.setProperty("--sh-y", (9 * Math.cos(psi) * .25).toFixed(2));
    st.setProperty("--par", (-sn * 5).toFixed(2));
  }

  /* ---------- Làm mượt: góc hiện tại đuổi theo góc đích ---------- */
  const src = { drag: 0, sensor: 0, cam: 0 };
  let cur = 0, target = 0, raf = 0, last = 0, mode = null, busy = false;
  const btnM = $("#spinMotion"), btnC = $("#spinCam"), btnR = $("#spinReset");

  function step(t) {
    const dt = Math.min((t - last) / 1000, .05); last = t;
    cur = reduce ? target : cur + (target - cur) * (1 - Math.exp(-dt * 9));
    if (Math.abs(target - cur) < 3e-4) cur = target;
    render(cur);
    raf = cur === target ? 0 : requestAnimationFrame(step);
  }
  function retarget() {
    target = clamp(src.drag + src.sensor + src.cam, -MAX, MAX);
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); }
    if (btnR) { const show = !!mode || Math.abs(target) > .02; if (btnR.hidden === show) btnR.hidden = !show; }
  }
  function paint() {
    btnM?.setAttribute("aria-pressed", String(mode === "motion"));
    btnC?.setAttribute("aria-pressed", String(mode === "cam"));
    if (btnR) btnR.hidden = !(mode || Math.abs(target) > .02);
  }

  /* ---------- 1. Kéo chuột / vuốt ngang ---------- */
  let drag = null;
  box.addEventListener("pointerdown", e => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    drag = { id: e.pointerId, x0: e.clientX, d0: src.drag, moved: false };
  });
  box.addEventListener("pointermove", e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x0;
    if (!drag.moved) {
      if (Math.abs(dx) < 6) return;     // chưa đủ xa thì vẫn coi là bấm (rũ tuyết / mở quà)
      drag.moved = true;
      box.dataset.drag = "1"; box.classList.add("dragging");
      try { box.setPointerCapture(e.pointerId); } catch { /* bỏ qua */ }
    }
    src.drag = clamp(drag.d0 + dx / box.clientWidth * 2, -MAX, MAX);
    retarget();
  });
  const endDrag = e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.moved) { box.classList.remove("dragging"); setTimeout(() => delete box.dataset.drag, 120); }
    drag = null;
  };
  box.addEventListener("pointerup", endDrag);
  box.addEventListener("pointercancel", endDrag);

  box.addEventListener("keydown", e => {   // bàn phím: mũi tên xoay, Home đặt lại, Enter/Space rũ tuyết
    if (e.target !== box) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      src.drag = clamp(src.drag + (e.key === "ArrowLeft" ? -8 : 8) * D2R, -MAX, MAX);
      retarget(); e.preventDefault();
    } else if (e.key === "Home") { reset(); e.preventDefault(); }
    else if (e.key === "Enter" || e.key === " ") { window.SnowShake?.shake(); e.preventDefault(); }
  });

  /* ---------- 2. Cảm biến chuyển động ---------- */
  let cal = null, onOri = null, motionReady = null;
  function startMotion() {
    // Phải gọi requestPermission ngay trong cú bấm nút (iOS yêu cầu thao tác người dùng)
    if (!("DeviceOrientationEvent" in window)) return Promise.reject(new Error("Trình duyệt này không hỗ trợ cảm biến chuyển động. Bạn kéo/vuốt trên cây để xoay nhé."));
    if (!window.isSecureContext) return Promise.reject(new Error("Cảm biến chỉ hoạt động trên HTTPS (hoặc localhost). Bạn mở link https rồi thử lại nhé."));
    const D = window.DeviceOrientationEvent;
    const ask = typeof D.requestPermission === "function" ? D.requestPermission().catch(() => "denied") : Promise.resolve("granted");
    return ask.then(r => {
      if (r !== "granted") throw new Error("Bạn chưa cho phép cảm biến chuyển động. Có thể bật lại trong cài đặt Safari/trình duyệt.");
      return new Promise((ok, no) => {
        const timer = setTimeout(() => {
          removeEventListener("deviceorientation", onOri); onOri = null; motionReady = null;
          no(new Error("Thiết bị này không có cảm biến chuyển động (máy tính thường không có). Bạn kéo chuột/vuốt trên cây để xoay, hoặc thử nút Camera nhé."));
        }, 1500);
        motionReady = () => { clearTimeout(timer); ok(); };
        cal = null;
        onOri = e => {
          if (e.beta == null && e.gamma == null) return;   // máy tính để bàn bắn sự kiện rỗng
          const q = qFrom((e.alpha || 0) * D2R, (e.beta || 0) * D2R, (e.gamma || 0) * D2R);
          if (!cal) cal = q;                                // tư thế lúc bật = góc chính diện
          const deg = twist(qmul(qConj(cal), q), screenUp()) / D2R;
          const dz = Math.abs(deg) < 1.5 ? 0 : deg - Math.sign(deg) * 1.5;   // bỏ rung tay nhỏ
          src.sensor = clamp(SENSOR_SIGN * dz * SENSOR_GAIN * D2R, -MAX, MAX);
          retarget();
          if (motionReady) { motionReady(); motionReady = null; }
        };
        addEventListener("deviceorientation", onOri);
      });
    });
  }
  screen.orientation?.addEventListener?.("change", () => { cal = null; });   // đổi dọc/ngang thì lấy lại mốc

  /* ---------- 3. Camera: góc đích theo vị trí vùng chuyển động trong khung hình ---------- */
  let camStream = null, camVideo = null, camTimer = 0, camPrev = null;
  function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) return Promise.reject(new Error("Trình duyệt này không hỗ trợ camera."));
    if (!window.isSecureContext) return Promise.reject(new Error("Camera chỉ hoạt động trên HTTPS (hoặc localhost)."));
    return navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 320 }, height: { ideal: 240 } }, audio: false })
      .catch(err => { throw new Error(err?.name === "NotAllowedError" ? "Bạn chưa cho phép dùng camera." : "Không mở được camera trên thiết bị này."); })
      .then(async stream => {
        camStream = stream;
        camVideo = document.createElement("video");
        camVideo.muted = true; camVideo.playsInline = true; camVideo.srcObject = stream;
        camVideo.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none";
        document.body.appendChild(camVideo);
        await camVideo.play().catch(() => {});
        const W = 48, H = 36, cv = document.createElement("canvas");
        cv.width = W; cv.height = H;
        const ctx = cv.getContext("2d", { willReadFrequently: true });
        camPrev = null;
        camTimer = setInterval(() => {
          if (document.hidden || camVideo.readyState < 2) return;
          ctx.drawImage(camVideo, 0, 0, W, H);
          let d; try { d = ctx.getImageData(0, 0, W, H).data; } catch { return; }
          const lum = new Uint8Array(W * H);
          for (let i = 0; i < lum.length; i++) lum[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11;
          let sum = 0, wx = 0;
          if (camPrev) {
            for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
              const diff = Math.abs(lum[y * W + x] - camPrev[y * W + x]);
              if (diff > 18) { sum += diff; wx += diff * (x / (W - 1) * 2 - 1); }
            }
          }
          camPrev = lum;
          if (sum > 500) {
            // ảnh camera trước chưa lật gương: bạn nhích sang phải thì vùng chuyển động nằm bên trái ảnh
            const goal = clamp(-(wx / sum) * MAX * 1.3, -MAX, MAX);
            src.cam += (goal - src.cam) * .35;
          } else src.cam *= .985;       // đứng yên một lúc thì từ từ trở về chính diện
          retarget();
        }, 80);
      });
  }

  /* ---------- Bật/tắt các chế độ ---------- */
  function stopMode() {
    if (onOri) { removeEventListener("deviceorientation", onOri); onOri = null; }
    motionReady = null; cal = null; src.sensor = 0;
    clearInterval(camTimer); camTimer = 0; camPrev = null; src.cam = 0;
    camStream?.getTracks().forEach(t => t.stop()); camStream = null;
    camVideo?.remove(); camVideo = null;
    mode = null;
    retarget();
  }
  function setMode(m) {
    if (busy) return;
    if (m === mode) m = null;
    stopMode();
    if (!m) { paint(); return; }
    busy = true;
    const p = m === "motion" ? startMotion() : startCamera();   // gọi ngay trong cú bấm
    p.then(() => {
      mode = m;
      toast(m === "motion" ? "Đã bật cảm biến: nghiêng máy sang trái/phải để xoay cây." : "Đã bật camera: nhích người hoặc vẫy tay sang trái/phải để xoay cây.", 4500);
    }).catch(err => { stopMode(); toast(err.message, 7000); })
      .finally(() => { busy = false; paint(); });
  }
  function reset() {
    src.drag = 0; src.cam = 0; src.sensor = 0; cal = null;
    retarget(); paint();
  }
  btnM?.addEventListener("click", () => setMode("motion"));
  btnC?.addEventListener("click", () => setMode("cam"));
  btnR?.addEventListener("click", reset);

  api.faceFront = reset;                         // quà mình vừa gửi thì quay về chính diện cho thấy quà rơi
  api.set = deg => { src.drag = clamp(deg * D2R, -MAX, MAX); retarget(); };

  /* ---------- Khởi động + theo dõi quà mới được thêm vào cây ---------- */
  new MutationObserver(list => {
    list.forEach(m => m.addedNodes.forEach(register));
  }).observe(giftsEl, { childList: true });
  giftsEl.querySelectorAll(".gift").forEach(register);
  render(0);
  paint();
})();
