/* =========================================
   PHATARIAN — project-carousel.js
   Auto-scrolling, draggable project carousel.
========================================= */

export function initProjectCarousel() {


  const viewport =
    document.getElementById("projectCarousel");

  const track =
    document.getElementById("projectTrack");

  const originals = [...track.children];

  const motion = matchMedia(
    "(prefers-reduced-motion: reduce)"
  );

  for (const slide of originals) {

    const copy = slide.cloneNode(true);

    copy.setAttribute("aria-hidden", "true");

    track.append(copy);
  }

  /* Backgrounds: asset/ first, then assets/; every failure is logged. */
  for (const slide of track.children) {
    const img = new Image();
    img.className = "project-bg";
    img.alt = "";
    let root = "asset/";
    img.onerror = event => {
      console.error("[Projects] Image failed to load:", img.src, event);
      if (root === "asset/") img.src = (root = "assets/") + slide.dataset.bg;
      else img.remove();
    };
    img.src = root + slide.dataset.bg;
    slide.prepend(img);
  }

  const videos = [
    ...track.querySelectorAll("video")
  ].filter(video => {

    const url = video.dataset.video;

    if (!url || url.startsWith("REPLACE_WITH_")) {
      video.hidden = true;
      return false;
    }

    video.src = url;
    video.muted = true;

    return true;
  });

  let offset = 0;
  let step = 0;
  let cycle = 0;

  let pointer = null;
  let lastX = 0;
  let dragging = false;

  let inView = false;
  let paused = false;

  let frameId = 0;
  let lastTime = 0;
  let lastVideoCheck = 0;

  const wrap = value =>
    cycle
      ? (value % cycle + cycle) % cycle
      : 0;

  const canAnimate = () =>
    inView &&
    !paused &&
    !motion.matches &&
    !document.hidden;

  function paint() {

    track.style.transform =
      `translate3d(${-offset}px,0,0)`;

  }

  function syncVideos() {

    if (!videos.length) return;

    const bounds =
      viewport.getBoundingClientRect();

    for (const video of videos) {

      const rect =
        video.getBoundingClientRect();

      const visibleWidth =
        Math.min(rect.right, bounds.right) -
        Math.max(rect.left, bounds.left);

      const shouldPlay =
        canAnimate() && visibleWidth > 24;

      if (shouldPlay && video.paused) {
        video.play().catch(() => {});
      } else if (!shouldPlay && !video.paused) {
        video.pause();
      }
    }
  }

  function move(dx) {
    offset = wrap(offset + dx);
    paint();
  }

  function measure() {

    if (!originals.length) return;

    /*
      Section đang bị ẩn (display: none trong Stage của
      Transition Engine) → width = 0. Bỏ qua để không mất
      vị trí cuộn; sẽ đo lại khi hiện ra (ResizeObserver).
    */

    if (!viewport.clientWidth) return;

    const previousStep = step;

    step =
      originals[0].getBoundingClientRect().width +
      (parseFloat(getComputedStyle(track).gap) || 0);

    cycle = step * originals.length;

    offset = wrap(
      previousStep
        ? offset * step / previousStep
        : step * .04
    );

    paint();
    syncVideos();
  }

  function tick(now) {

    const dt = lastTime
      ? Math.min(
          (now - lastTime) / 1000,
          .05
        )
      : 0;

    lastTime = now;

    if (!dragging) {
      move(dt * 32);
    }

    if (
      videos.length &&
      now - lastVideoCheck >= 250
    ) {
      syncVideos();
      lastVideoCheck = now;
    }

    frameId = requestAnimationFrame(tick);
  }

  function sync() {

    cancelAnimationFrame(frameId);

    frameId = 0;
    lastTime = 0;

    const animate = canAnimate();

    track.classList.toggle(
      "is-animated",
      animate
    );

    if (animate) {
      frameId = requestAnimationFrame(tick);
    }

    syncVideos();
  }

  viewport.addEventListener("pointerdown", event => {

    if (
      event.button !== 0 ||
      pointer !== null
    ) return;

    pointer = event.pointerId;
    lastX = event.clientX;

    viewport.setPointerCapture(pointer);
  });

  viewport.addEventListener("pointermove", event => {

    if (event.pointerId !== pointer) return;

    if (
      !dragging &&
      Math.abs(event.clientX - lastX) < 4
    ) return;

    dragging = true;

    viewport.classList.add("is-dragging");

    move(lastX - event.clientX);

    lastX = event.clientX;
  });

  for (const type of [
    "pointerup",
    "pointercancel",
    "lostpointercapture"
  ]) {

    viewport.addEventListener(type, event => {

      if (event.pointerId !== pointer) return;

      pointer = null;
      dragging = false;

      viewport.classList.remove("is-dragging");

      syncVideos();

    });
  }

  viewport.addEventListener("wheel", event => {

    if (
      Math.abs(event.deltaX) <=
      Math.abs(event.deltaY)
    ) return;

    event.preventDefault();

    const unit =
      event.deltaMode === 1 ? 16 :
      event.deltaMode === 2
        ? viewport.clientWidth
        : 1;

    move(event.deltaX * unit);

    syncVideos();

  }, { passive: false });

  viewport.addEventListener("keydown", event => {

    if (
      event.key === "ArrowLeft" ||
      event.key === "ArrowRight"
    ) {

      event.preventDefault();

      move(
        event.key === "ArrowRight"
          ? step
          : -step
      );

      syncVideos();

    } else if (event.code === "Space") {

      event.preventDefault();

      if (event.repeat || motion.matches) return;

      paused = !paused;

      sync();
    }
  });

  new ResizeObserver(measure).observe(viewport);

  new IntersectionObserver(([entry]) => {

    inView = entry.isIntersecting;

    sync();

  }).observe(viewport);

  motion.addEventListener("change", sync);

  document.addEventListener(
    "visibilitychange",
    sync
  );

  measure();
}
