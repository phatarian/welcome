/* =========================================
   PHATARIAN — stars.js
   Animated background star field (#site-stars).
========================================= */

export function initStars() {


  const canvas = document.getElementById("site-stars");
  const ctx = canvas.getContext("2d");

  if (!ctx) return;

  const motion = matchMedia(
    "(prefers-reduced-motion: reduce)"
  );

  const random = (a, b) =>
    a + Math.random() * (b - a);

  const colors = [
    "#e6ebff",
    "#a9c6ff",
    "#ffe4be"
  ];

  const halos = colors.map(color => {

    const sprite = document.createElement("canvas");

    sprite.width = 32;
    sprite.height = 32;

    const pen = sprite.getContext("2d");

    const gradient = pen.createRadialGradient(
      16, 16, 0,
      16, 16, 16
    );

    gradient.addColorStop(0, color);
    gradient.addColorStop(.22, color + "70");
    gradient.addColorStop(1, color + "00");

    pen.fillStyle = gradient;
    pen.fillRect(0, 0, 32, 32);

    return sprite;

  });

  let w = 1;
  let h = 1;
  let raf = 0;

  let tx = 0;
  let ty = 0;

  let px = 0;
  let py = 0;

  let stars = [];

  let meteor = null;
  let nextMeteor = Infinity;

  function resize() {

    w = innerWidth;
    h = innerHeight;

    const dpr = Math.min(
      devicePixelRatio || 1,
      1.6
    );

    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);

    ctx.setTransform(
      dpr, 0,
      0, dpr,
      0, 0
    );

    const count = Math.max(
      100,
      Math.min(
        490,
        Math.round(w * h / 3800)
      )
    );

    stars = Array.from(
      { length: count },
      (_, i) => {

        const layer =
          i < count * .62 ? 0 :
          i < count * .92 ? 1 : 2;

        return {
          u: Math.random(),
          v: Math.random(),

          layer,

          radius: random(.32, .64) + layer * .21,
          alpha: random(.2, .48) + layer * .09,

          phase: random(0, Math.PI * 2),
          speed: random(.65, 2.25),

          color:
            i % 7 === 0 ? 2 :
            i % 4 === 0 ? 1 : 0
        };

      }
    );

    meteor = null;

    draw(performance.now());
  }

  function draw(now) {

    const still = motion.matches;

    px = still
      ? 0
      : px + (tx - px) * .055;

    py = still
      ? 0
      : py + (ty - py) * .055;

    const scroll = still
      ? 0
      : Math.min(
          1,
          scrollY / Math.max(1, h * 2)
        );

    ctx.clearRect(0, 0, w, h);

    for (const star of stars) {

      const depth = [3, 10, 23][star.layer];

      const x = star.u * w + px * depth;

      const y =
        star.v * h +
        (py - scroll * .75) * depth;

      const pulse = still
        ? .8
        : .71 + .29 * Math.sin(
            now * .001 * star.speed +
            star.phase
          );

      if (star.layer) {

        const size =
          star.layer === 2 ? 12 : 6;

        ctx.globalAlpha =
          star.alpha * pulse * .58;

        ctx.drawImage(
          halos[star.color],
          x - size / 2,
          y - size / 2,
          size,
          size
        );

      }

      ctx.globalAlpha = star.alpha * pulse;

      ctx.fillStyle = colors[star.color];

      ctx.beginPath();

      ctx.arc(
        x,
        y,
        star.radius,
        0,
        Math.PI * 2
      );

      ctx.fill();

    }

    ctx.globalAlpha = 1;

    if (still) return;

    if (!meteor && now >= nextMeteor) {

      const direction =
        Math.random() < .22 ? -1 : 1;

      meteor = {

        start: now,
        life: random(800, 1250),

        x: (
          direction === 1
            ? random(.04, .28)
            : random(.72, .96)
        ) * w,

        y: random(.12, .48) * h,

        dx: direction * random(.52, .78) * w,
        dy: random(.06, .16) * h,

        tail: random(70, 145)

      };

      nextMeteor = now + random(9000, 17000);
    }

    if (!meteor) return;

    const m = meteor;

    const progress =
      (now - m.start) / m.life;

    if (progress >= 1) {
      meteor = null;
      return;
    }

    const x = m.x + m.dx * progress;
    const y = m.y + m.dy * progress;

    const length = Math.hypot(m.dx, m.dy);

    const tailX =
      x - m.tail * m.dx / length;

    const tailY =
      y - m.tail * m.dy / length;

    const gradient = ctx.createLinearGradient(
      tailX,
      tailY,
      x,
      y
    );

    gradient.addColorStop(0, "#a9c6ff00");
    gradient.addColorStop(.77, "#a9c6ff78");
    gradient.addColorStop(1, "#fff");

    ctx.globalAlpha =
      .86 * Math.sin(Math.PI * progress);

    ctx.lineWidth = 1.2;
    ctx.strokeStyle = gradient;

    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(x, y);
    ctx.stroke();

    ctx.drawImage(
      halos[1],
      x - 7,
      y - 7,
      14,
      14
    );

    ctx.globalAlpha = 1;
  }

  function tick(now) {
    draw(now);
    raf = requestAnimationFrame(tick);
  }

  function sync() {

    cancelAnimationFrame(raf);

    meteor = null;

    nextMeteor =
      performance.now() + random(4500, 8500);

    if (document.hidden) return;

    if (motion.matches) {
      draw(performance.now());
    } else {
      raf = requestAnimationFrame(tick);
    }
  }

  addEventListener(
    "resize",
    resize,
    { passive: true }
  );

  addEventListener("pointermove", event => {

    if (event.pointerType !== "mouse") return;

    tx =
      2 * event.clientX /
      Math.max(1, w) - 1;

    ty =
      2 * event.clientY /
      Math.max(1, h) - 1;

  }, { passive: true });

  document.documentElement.addEventListener(
    "pointerleave",
    () => {
      tx = 0;
      ty = 0;
    }
  );

  document.addEventListener(
    "visibilitychange",
    sync
  );

  motion.addEventListener("change", sync);

  resize();
  sync();

}
