/* =========================================
   PHATARIAN — transition/TransitionEngine.js

   3D Depth Carousel: chuyển cảnh giữa các Section
   theo thao tác cuộn.

   Section hiện tại  → lùi vào không gian 3D,
                        thu nhỏ, mờ dần
   Section kế tiếp   → tiến từ phía dưới / phía sau
                        lên vị trí hiển thị

   Exit và Enter diễn ra ĐỒNG THỜI trong cùng một
   timeline (không nối tiếp, không fade đơn thuần).

   Kiến trúc
     Story (main)
       └ Viewport Stage        ← được pin
           ├ Section 01 … N    ← SectionManager
           └ (UI overlay: header nằm ngoài, giữ nguyên)
     ScrollController          ← 1 ScrollTrigger
       └ Timeline tổng
           └ Timeline từng cặp (current → next)

   Tăng cường tiệm tiến: khi engine tắt (GSAP không tải
   được, prefers-reduced-motion, viewport quá thấp) trang
   giữ NGUYÊN layout gốc, các Section xếp chồng dọc.
========================================= */

import { SectionManager } from "./SectionManager.js";

import { ScrollController } from "./ScrollController.js";


/* =========================================
   1. TRANSITION SPEC (spec §2.2)
========================================= */

export const TRANSITION = Object.freeze({

  exit: {
    from: {
      yPercent: 0,
      z: 0,
      rotationX: 0,
      scale: 1,
      opacity: 1,
      blur: 0
    },
    to: {
      yPercent: -24,
      z: -420,
      rotationX: 24,
      scale: 0.78,
      opacity: 0,
      blur: 12
    }
  },

  enter: {
    from: {
      yVh: 24,
      z: -420,
      rotationX: -24,
      scale: 0.78,
      opacity: 0,
      blur: 12
    },
    to: {
      yVh: 0,
      z: 0,
      rotationX: 0,
      scale: 1,
      opacity: 1,
      blur: 0
    }
  },

  /*
    Cùng một easing cho mọi thuộc tính → đồng bộ.

    Easing được áp ở LỚP CUỘN (tween cuộn của một bước wheel, của
    điều hướng header và của snap — xem ScrollController), còn
    timeline từng cặp Section chạy tuyến tính theo vị trí cuộn.
    Nếu mỗi cặp tự có ease thì chuyển động về 0 ở MỖI ranh giới,
    và bấm Section ở xa sẽ khựng lại ở từng Section trung gian.
    Với một bước, hình dạng chuyển động vẫn là power2.inOut.
  */
  ease: "power2.inOut",

  /* Easing bên trong timeline từng cặp: tuyến tính. */
  pairEase: "none"

});

const DEFAULTS = {

  storySelector: "#story",

  stageSelector: "#stage",

  headerSelector: "header",

  scrub: 0.8,

  /* Quãng cuộn của một lần chuyển, tính theo chiều cao Stage. */
  scrollPerTransition: 1,

  snapDuration: { min: 0.25, max: 0.7 },

  /* Dưới ngưỡng này Section không còn đủ chỗ → tắt engine. */
  minStageHeight: 480,

  /* Thiết bị yếu: giảm blur để tiết kiệm GPU. */
  lowPowerBlurScale: 1 / 3,

  /*
    Thích ứng khi chạy: nếu phần lớn khung hình trong lúc
    chuyển cảnh chậm hơn ngưỡng (GPU yếu / raster bằng CPU),
    bỏ hẳn blur — vẫn giữ nguyên chuyển động 3D.
  */
  adaptiveBlur: true,

  slowFrameMs: 45,

  debug: false
};


/* =========================================
   2. ENGINE
========================================= */

export class TransitionEngine {

  constructor(options = {}) {

    this.options = { ...DEFAULTS, ...options };

    this.gsap = window.gsap;

    this.ScrollTrigger = window.ScrollTrigger;

    this.root = document.documentElement;

    this.story = document.querySelector(
      this.options.storySelector
    );

    this.stage = document.querySelector(
      this.options.stageSelector
    );

    this.header = document.querySelector(
      this.options.headerSelector
    );

    this.sectionEls = this.stage
      ? [...this.stage.querySelectorAll(":scope > section")]
      : [];

    this.reducedMotion = matchMedia(
      "(prefers-reduced-motion: reduce)"
    );

    this.enabled = false;

    this.manager = null;

    this.scroll = null;

    this.timeline = null;

    this.listeners = [];

    this.evaluateTimer = 0;

  }


  /* ---------------------------------------
     Điều kiện bật
  --------------------------------------- */

  #blockedReason() {

    if (!this.gsap || !this.ScrollTrigger) {

      return "GSAP/ScrollTrigger not loaded";
    }

    if (!this.story || !this.stage) {

      return "story/stage markup not found";
    }

    if (this.sectionEls.length < 2) {

      return "fewer than two sections";
    }

    if (this.reducedMotion.matches) {

      return "prefers-reduced-motion";
    }

    const available =
      window.innerHeight -
      (this.header?.offsetHeight ?? 0);

    if (available < this.options.minStageHeight) {

      return `viewport too short (${available}px)`;
    }

    return null;
  }

  #lowPower() {

    const cores = navigator.hardwareConcurrency || 8;

    const memory = navigator.deviceMemory || 8;

    const phone =
      matchMedia("(pointer: coarse)").matches &&
      Math.min(innerWidth, innerHeight) < 700;

    return cores <= 4 || memory <= 4 || phone;
  }


  /* ---------------------------------------
     Timeline từng cặp + timeline tổng
  --------------------------------------- */

  #pairTimeline(current, next, blurMax) {

    const { gsap } = this;

    const { exit, enter, pairEase } = TRANSITION;

    const tl = gsap.timeline({
      defaults: { ease: pairEase, duration: 1, force3D: true }
    });

    /* Exit: lùi vào sâu, thu nhỏ, mờ dần. */

    tl.fromTo(
      current,
      {
        yPercent: exit.from.yPercent,
        z: exit.from.z,
        rotationX: exit.from.rotationX,
        scale: exit.from.scale,
        opacity: exit.from.opacity,
        filter: `blur(${exit.from.blur}px)`
      },
      {
        yPercent: exit.to.yPercent,
        z: exit.to.z,
        rotationX: exit.to.rotationX,
        scale: exit.to.scale,
        opacity: exit.to.opacity,
        filter: `blur(${blurMax}px)`,
        immediateRender: false
      },
      0
    );

    /* Enter: tiến từ dưới + phía sau lên vị trí hiển thị
       (khoảng dịch dạng vh, tính lại khi refresh). */

    tl.fromTo(
      next,
      {
        y: () => innerHeight * enter.from.yVh / 100,
        z: enter.from.z,
        rotationX: enter.from.rotationX,
        scale: enter.from.scale,
        opacity: enter.from.opacity,
        filter: `blur(${blurMax}px)`
      },
      {
        y: 0,
        z: enter.to.z,
        rotationX: enter.to.rotationX,
        scale: enter.to.scale,
        opacity: enter.to.opacity,
        filter: `blur(${enter.to.blur}px)`,
        immediateRender: false
      },
      0
    );

    /* Thứ tự chồng: Section hiện tại ở trước nửa đầu,
       Section kế tiếp ở trước nửa sau (đảo đúng giữa
       chuyển cảnh, đảo chiều chính xác khi cuộn ngược). */

    tl.set(current, { zIndex: 2 }, 0)
      .set(next, { zIndex: 1 }, 0)
      .set(current, { zIndex: 1 }, 0.5)
      .set(next, { zIndex: 2 }, 0.5);

    return tl;
  }

  #buildTimeline() {

    const { gsap } = this;

    const blurMax =
      TRANSITION.exit.to.blur *
      (this.#lowPower() ? this.options.lowPowerBlurScale : 1);

    const { enter } = TRANSITION;

    /* Trạng thái khởi đầu: Section đầu đứng yên,
       các Section sau ở điểm bắt đầu "enter". */

    this.sectionEls.forEach((el, index) => {

      if (index === 0) {

        gsap.set(el, { zIndex: 2 });

        return;
      }

      gsap.set(el, {
        y: () => innerHeight * enter.from.yVh / 100,
        z: enter.from.z,
        rotationX: enter.from.rotationX,
        scale: enter.from.scale,
        opacity: enter.from.opacity,
        filter: `blur(${blurMax}px)`,
        zIndex: 1
      });
    });

    const master = gsap.timeline({
      paused: true,
      defaults: { ease: "none" }
    });

    for (let i = 0; i < this.sectionEls.length - 1; i++) {

      master.add(
        this.#pairTimeline(
          this.sectionEls[i],
          this.sectionEls[i + 1],
          blurMax
        ),
        i
      );
    }

    /* Trạng thái Section theo tiến trình THỰC của timeline
       (đã làm mượt bởi scrub), không theo vị trí cuộn. */

    master.eventCallback("onUpdate", () => {

      this.manager?.sync(master.time());
    });

    return master;
  }


  /* ---------------------------------------
     Theo dõi hiệu năng: bỏ blur nếu khung hình chậm
  --------------------------------------- */

  #watchPerformance() {

    if (!this.options.adaptiveBlur) return;

    let last = performance.now();

    let samples = 0;

    let slow = 0;

    this.perfTick = () => {

      const now = performance.now();

      const delta = now - last;

      last = now;

      const manager = this.manager;

      if (!manager || manager.suppressBlur) return;

      if (!manager.isTransitioning()) {

        samples = 0;

        slow = 0;

        return;
      }

      /* Bỏ qua khung hình do tab bị ẩn / treo. */

      if (delta > 1000) return;

      samples++;

      if (delta > this.options.slowFrameMs) slow++;

      if (samples < 12) return;

      if (slow / samples >= 0.5) {

        manager.suppressBlur = true;

        this.blurSuppressed = true;

        console.info(
          "Transition: slow frames detected → blur disabled " +
          "(3D motion kept)."
        );
      }

      samples = 0;

      slow = 0;
    };

    this.gsap.ticker.add(this.perfTick);
  }

  #unwatchPerformance() {

    if (this.perfTick) {

      this.gsap.ticker.remove(this.perfTick);

      this.perfTick = null;
    }
  }


  /* ---------------------------------------
     Chiều cao header thực tế → --stage-offset
     (header có thể cao hơn --header khi xuống dòng)
  --------------------------------------- */

  #syncHeaderOffset() {

    const height = Math.round(
      this.header?.getBoundingClientRect().height ?? 0
    );

    const value = `${height}px`;

    if (this.root.style.getPropertyValue("--stage-offset") === value) {

      return false;
    }

    this.root.style.setProperty("--stage-offset", value);

    return true;
  }

  #observeHeader() {

    if (!this.header || typeof ResizeObserver === "undefined") return;

    this.#syncHeaderOffset();

    this.headerObserver = new ResizeObserver(() => {

      if (this.#syncHeaderOffset()) {

        requestAnimationFrame(() => this.ScrollTrigger.refresh());
      }
    });

    this.headerObserver.observe(this.header);
  }

  /* ---------------------------------------
     Bật / tắt
  --------------------------------------- */

  /* Section đang nằm gần đỉnh viewport nhất (khi chưa pin). */
  #nearestSectionIndex() {

    const top = this.header?.offsetHeight ?? 0;

    let best = 0;

    let bestDistance = Infinity;

    this.sectionEls.forEach((el, index) => {

      const distance = Math.abs(el.getBoundingClientRect().top - top);

      if (distance < bestDistance) {

        bestDistance = distance;

        best = index;
      }
    });

    return best;
  }

  enable() {

    if (this.enabled) return true;

    const reason = this.#blockedReason();

    if (reason) {

      this.root.dataset.transition = "off";

      this.root.dataset.transitionReason = reason;

      return false;
    }

    const { gsap, ScrollTrigger } = this;

    gsap.registerPlugin(ScrollTrigger);

    /* Thanh địa chỉ mobile co giãn không được kích hoạt refresh. */

    ScrollTrigger.config({ ignoreMobileResize: true });

    const resumeAt = this.#nearestSectionIndex();

    this.root.classList.add("is-3d-transition");

    this.#observeHeader();

    this.root.dataset.transition = "on";

    delete this.root.dataset.transitionReason;

    this.manager = new SectionManager({
      stage: this.stage,
      sections: this.sectionEls
    }).init();

    this.timeline = this.#buildTimeline();

    this.blurSuppressed = false;

    this.#watchPerformance();

    this.scroll = new ScrollController({
      gsap,
      ScrollTrigger,
      stage: this.stage,
      header: this.header,
      timeline: this.timeline,
      count: this.sectionEls.length,
      options: { ...this.options, ease: TRANSITION.ease },
      onSync: () => this.manager?.sync(this.timeline?.time() ?? 0)
    }).create();

    this.enabled = true;

    this.#bindNavigation();

    /* Khôi phục vị trí: hash trong URL, hoặc Section đang xem. */

    const hashIndex = this.#indexFromHash();

    const startIndex = hashIndex >= 0
      ? hashIndex
      : resumeAt;

    if (startIndex > 0) {

      this.ScrollTrigger.refresh();

      this.scroll.goTo(startIndex, { immediate: true });

      this.timeline.progress(startIndex / this.scroll.steps);

      this.manager.sync(this.timeline.time());
    }

    return true;
  }

  disable(reason = "disabled") {

    if (!this.enabled) return;

    const activeIndex = this.manager?.activeIndex ?? 0;

    this.#unbindNavigation();

    this.#unwatchPerformance();

    this.scroll?.destroy();

    this.scroll = null;

    this.timeline?.kill();

    this.timeline = null;

    this.gsap.set(this.sectionEls, { clearProps: "all" });

    this.manager?.restore();

    this.manager = null;

    this.headerObserver?.disconnect();

    this.headerObserver = null;

    this.root.style.removeProperty("--stage-offset");

    this.root.classList.remove("is-3d-transition");

    this.root.dataset.transition = "off";

    this.root.dataset.transitionReason = reason;

    this.enabled = false;

    /* Layout gốc trở lại → cuộn tới Section đang xem. */

    requestAnimationFrame(() => {

      if (activeIndex > 0) {

        this.sectionEls[activeIndex]?.scrollIntoView({
          block: "start",
          behavior: "instant"
        });
      }
    });
  }

  /* Đánh giá lại điều kiện khi viewport / motion đổi. */
  evaluate() {

    const blocked = this.#blockedReason();

    if (this.enabled && blocked) {

      this.disable(blocked);

    } else if (!this.enabled && !blocked) {

      this.enable();

    } else if (!this.enabled) {

      this.root.dataset.transitionReason = blocked;
    }
  }

  #scheduleEvaluate() {

    clearTimeout(this.evaluateTimer);

    this.evaluateTimer = setTimeout(
      () => this.evaluate(),
      160
    );
  }


  /* ---------------------------------------
     Anchor (#about, #skills, …) và hash
  --------------------------------------- */

  #indexFromHash() {

    const id = decodeURIComponent(location.hash.slice(1));

    if (!id) return -1;

    return this.manager?.indexOfId(id) ?? -1;
  }

  #bindNavigation() {

    const onClick = event => {

      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) return;

      const link = event.target.closest?.('a[href^="#"]');

      if (!link) return;

      const id = decodeURIComponent(
        link.getAttribute("href").slice(1)
      );

      const index = this.manager?.indexOfId(id) ?? -1;

      if (index < 0) return;

      event.preventDefault();

      if (location.hash !== `#${id}`) {

        history.pushState(null, "", `#${id}`);
      }

      this.goTo(index);
    };

    const onHash = () => {

      const index = this.#indexFromHash();

      if (index >= 0) this.goTo(index);
    };

    document.addEventListener("click", onClick);

    window.addEventListener("hashchange", onHash);

    this.listeners.push(
      () => document.removeEventListener("click", onClick),
      () => window.removeEventListener("hashchange", onHash)
    );
  }

  #unbindNavigation() {

    for (const off of this.listeners) off();

    this.listeners = [];
  }

  goTo(target, options = {}) {

    if (!this.enabled) return;

    const index = typeof target === "string"
      ? this.manager.indexOfId(target)
      : target;

    if (index < 0) return;

    this.scroll.goTo(index, {
      reduced: this.reducedMotion.matches,
      ...options
    });
  }

  get activeIndex() {

    return this.manager?.activeIndex ?? 0;
  }


  /* ---------------------------------------
     Khởi tạo / hủy toàn bộ
  --------------------------------------- */

  init() {

    this.enable();

    /* Viewport, hướng màn hình, reduced-motion thay đổi. */

    const evaluate = () => this.#scheduleEvaluate();

    window.addEventListener("resize", evaluate);

    window.addEventListener("orientationchange", evaluate);

    this.reducedMotion.addEventListener("change", evaluate);

    /* Hash trong URL lúc tải trang: trình duyệt có thể cuộn
       tới phần tử rồi mới tới đây. */

    const onLoad = () => {

      if (!this.enabled) return;

      const index = this.#indexFromHash();

      if (index >= 0) this.goTo(index, { immediate: true });
    };

    window.addEventListener("load", onLoad, { once: true });

    this.persistent = [
      () => window.removeEventListener("resize", evaluate),
      () => window.removeEventListener("orientationchange", evaluate),
      () => this.reducedMotion.removeEventListener("change", evaluate),
      () => window.removeEventListener("load", onLoad)
    ];

    return this;
  }

  destroy() {

    clearTimeout(this.evaluateTimer);

    for (const off of this.persistent ?? []) off();

    this.persistent = [];

    this.disable("destroyed");
  }

}


/*
  Điểm vào cho main.js. Trả về null (và ghi lý do trên
  <html data-transition-reason>) nếu không thể bật.
*/
export function initTransitions(options = {}) {

  const engine = new TransitionEngine(options).init();

  if (engine.options.debug) {

    window.__transitionEngine = engine;
  }

  return engine;
}
