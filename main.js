(() => {
  const root = document.documentElement;
  const sections = [...document.querySelectorAll('main > section')];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- Section changes ---------- */
  const ruler = document.querySelector('.ruler');
  const links = [...document.querySelectorAll('.ruler a')];
  let current = -1;

  function track() {
    const middle = innerHeight / 2;
    let index = 0;
    sections.forEach((s, i) => { if (s.getBoundingClientRect().top <= middle) index = i; });
    if (index === current) return;
    current = index;
    sections.forEach((s, i) => s.classList.toggle('on', i === index));
    ruler.style.setProperty('--at', index);
    links.forEach(a => {
      if (a.hash === '#' + sections[index].id) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
  }
  addEventListener('scroll', track, { passive: true });

  /* ---------- Section menu on small screens ---------- */
  const button = document.querySelector('.menu');
  const toggle = open => {
    ruler.classList.toggle('open', open);
    button.setAttribute('aria-expanded', open);
  };
  button.addEventListener('click', () => toggle(!ruler.classList.contains('open')));
  ruler.addEventListener('click', e => { if (e.target.closest('a')) toggle(false); });
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.ruler, .menu')) toggle(false); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && ruler.classList.contains('open')) { toggle(false); button.focus(); }
  });

  // Snapping can hide content when a section is taller than the screen, so turn it off then.
  const fit = () => {
    root.classList.toggle('loose', sections.some(s => s.offsetHeight > innerHeight + 2));
    track();
  };

  /* ---------- Layer list <-> drawing ---------- */
  const plates = [...document.querySelectorAll('.plate')];
  const rows = [...document.querySelectorAll('.layers li')];
  const light = i => plates.forEach((p, n) => p.classList.toggle('hot', n === i));
  rows.forEach((row, i) => {
    row.addEventListener('pointerenter', () => light(i));
    row.addEventListener('pointerleave', () => light(-1));
    plates[i].addEventListener('pointerenter', () => light(i));
    plates[i].addEventListener('pointerleave', () => light(-1));
  });

  /* ---------- Dotted globe ---------- */
  const canvas = document.getElementById('globe');
  const ctx = canvas.getContext('2d');
  const RAD = Math.PI / 180;
  const TILT = 12 * RAD;        // north pole tilted towards the viewer
  const SECONDS_PER_TURN = 90;
  const LEVELS = 7;             // brightness steps
  const points = [];            // [latitude circle radius, y, longitude, is land]

  const { step, max, bits } = window.HEXOMOR_LAND;
  const mask = atob(bits);
  let n = 0;
  for (let lat = -max; lat <= max; lat += step) {
    const c = Math.cos(lat * RAD), y = Math.sin(lat * RAD);
    const count = Math.round(360 * c / step);
    for (let i = 0; i < count; i++, n++) {
      if (mask.charCodeAt(n >> 3) >> (n & 7) & 1) points.push([c, y, (-180 + 360 * i / count) * RAD, 1]);
    }
  }
  // Latitude and longitude lines as sparse, faint dots
  for (let lat = -75; lat <= 75; lat += 15) {
    const c = Math.cos(lat * RAD), y = Math.sin(lat * RAD), count = Math.round(240 * c);
    for (let i = 0; i < count; i++) points.push([c, y, 2 * Math.PI * i / count, 0]);
  }
  for (let lon = 0; lon < 360; lon += 15)
    for (let lat = -75; lat <= 75; lat += 1.5)
      if (lat % 15) points.push([Math.cos(lat * RAD), Math.sin(lat * RAD), lon * RAD, 0]);

  let w = 0, h = 0, spin = -30 * RAD, last = 0, frame = 0, visible = true;

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  function draw() {
    const text = document.querySelector('.hero-text').getBoundingClientRect();
    const textEnd = text.height + canvas.parentElement.offsetTop + parseFloat(getComputedStyle(canvas.parentElement).paddingTop);
    // Half globe: centred on the bottom edge, its top stays below the text
    const r = Math.max(150, Math.min((h - textEnd - 28) / 1.07, w * 0.62));
    const cx = w / 2, cy = h;
    const st = Math.sin(TILT), ct = Math.cos(TILT);
    const dot = Math.max(0.8, r * 0.0039);
    const land = Array.from({ length: LEVELS }, () => new Path2D());
    const grid = new Path2D();

    ctx.clearRect(0, 0, w, h);
    for (const [c, y, lon, isLand] of points) {
      const a = lon + spin;
      const x = c * Math.sin(a), z0 = c * Math.cos(a);
      const yy = y * ct - z0 * st, z = y * st + z0 * ct;
      if (z < 0.02 || yy < -0.02) continue;
      const px = cx + x * r, py = cy - yy * r;
      if (!isLand) {
        if (z > 0.12) grid.rect(px - 0.5, py - 0.5, 1, 1);
        continue;
      }
      // Light from the top left
      const lit = Math.max(0, Math.min(1, 0.25 + 0.55 * z + 0.35 * yy - 0.3 * x));
      const size = dot * (0.55 + 0.45 * z);
      const path = land[Math.min(LEVELS - 1, lit * LEVELS | 0)];
      path.moveTo(px + size, py);
      path.arc(px, py, size, 0, 7);
    }
    ctx.fillStyle = 'rgba(160,164,168,.38)';
    ctx.fill(grid);
    land.forEach((path, i) => {
      ctx.fillStyle = `rgba(243,244,244,${0.16 + 0.84 * (i / (LEVELS - 1)) ** 1.3})`;
      ctx.fill(path);
    });

    // Protractor: a fixed frame, the globe turns inside it
    ctx.strokeStyle = '#3a3d40';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.03, Math.PI, 0);
    for (let d = 0; d <= 180; d += 2) {
      const a = d * RAD, long = d % 30 === 0 ? 1.06 : d % 10 === 0 ? 1.048 : 1.039;
      ctx.moveTo(cx - Math.cos(a) * r * 1.03, cy - Math.sin(a) * r * 1.03);
      ctx.lineTo(cx - Math.cos(a) * r * long, cy - Math.sin(a) * r * long);
    }
    ctx.stroke();
  }

  function tick(now) {
    const dt = Math.min(now - last, 100);
    last = now;
    spin += dt / 1000 * 2 * Math.PI / SECONDS_PER_TURN;
    draw();
    frame = requestAnimationFrame(tick);
  }
  function play() {
    cancelAnimationFrame(frame);
    if (visible && !calm.matches) { last = performance.now(); frame = requestAnimationFrame(tick); }
  }
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; play(); }).observe(canvas);
  calm.addEventListener('change', play);

  const layout = () => { resize(); fit(); };
  addEventListener('resize', layout);
  document.fonts.ready.then(layout);
  layout();
})();
