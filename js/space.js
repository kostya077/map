// Космічний фон: частинки, що світяться, тягнуть нитки й тікають від курсора
let spaceHold = false; // app.js зупиняє фон на час руху карти
(() => {
  const cv = document.getElementById('space'),
    c = cv.getContext('2d'),
    small = innerWidth <= 640,
    COUNT = small ? 55 : 130,
    LINK = small ? 90 : 120,
    REPEL = 130,
    still = matchMedia('(prefers-reduced-motion: reduce)');
  let w,
    h,
    mouse = null,
    prev = 0,
    raf = 0;
  // Сяйво малюємо один раз для кожного кольору: так набагато швидше, ніж тіні щокадру
  const glow = ['139,92,246', '236,72,153', '56,189,248'].map((rgb) => {
    const s = document.createElement('canvas');
    s.width = s.height = 64;
    const g = s.getContext('2d'),
      r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, '#fff');
    r.addColorStop(0.12, `rgba(${rgb},.85)`);
    r.addColorStop(0.4, `rgba(${rgb},.22)`);
    r.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    return s;
  });
  const size = () => {
    const k = Math.min(devicePixelRatio, 1.5),
      ow = w,
      oh = h;
    w = innerWidth;
    h = innerHeight;
    cv.width = w * k;
    cv.height = h * k;
    c.setTransform(k, 0, 0, k, 0, 0);
    if (ow) dots.forEach((d) => ((d.x *= w / ow), (d.y *= h / oh)));
  };
  const dots = [];
  size();
  for (let i = 0; i < COUNT; i++) {
    const a = Math.random() * 6.28,
      v = 6 + Math.random() * 14;
    dots.push({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      r: 5 + Math.random() ** 3 * 22,
      s: glow[i % 3],
    });
  }
  function draw(dt) {
    c.clearRect(0, 0, w, h);
    c.strokeStyle = '#c4b5fd';
    c.lineWidth = 0.7;
    dots.forEach((d, i) => {
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (mouse) {
        const x = d.x - mouse.x,
          y = d.y - mouse.y,
          l = Math.hypot(x, y) || 1;
        if (l < REPEL) {
          const f = ((REPEL - l) / REPEL) * 160 * dt;
          d.x += (x / l) * f;
          d.y += (y / l) * f;
        }
      }
      d.x = ((d.x + 20 + w + 40) % (w + 40)) - 20;
      d.y = ((d.y + 20 + h + 40) % (h + 40)) - 20;
      for (let j = 0; j < i; j++) {
        const o = dots[j],
          l = Math.hypot(d.x - o.x, d.y - o.y);
        if (l < LINK) {
          c.globalAlpha = (1 - l / LINK) * 0.4;
          c.beginPath();
          c.moveTo(d.x, d.y);
          c.lineTo(o.x, o.y);
          c.stroke();
        }
      }
    });
    c.globalAlpha = 0.85;
    dots.forEach((d) => c.drawImage(d.s, d.x - d.r, d.y - d.r, d.r * 2, d.r * 2));
  }
  // 30 кадрів на секунду досить для плавності й не садить батарею
  function loop(t) {
    raf = requestAnimationFrame(loop);
    if (spaceHold) prev = t;
    if (t - prev < 30) return;
    draw(Math.min(0.1, (t - prev) / 1000));
    prev = t;
  }
  const run = () => {
    cancelAnimationFrame(raf);
    if (still.matches) draw(0);
    else if (!document.hidden) raf = requestAnimationFrame(loop);
  };
  addEventListener('resize', () => {
    size();
    draw(0);
  });
  addEventListener('pointermove', (e) => (mouse = { x: e.clientX, y: e.clientY }));
  document.addEventListener('pointerleave', () => (mouse = null));
  addEventListener('pointerup', (e) => e.pointerType !== 'mouse' && (mouse = null));
  document.addEventListener('visibilitychange', run);
  still.addEventListener('change', run);
  run();
})();
