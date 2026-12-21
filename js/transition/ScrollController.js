/* =========================================
   PHATARIAN — transition/ScrollController.js

   Duy nhất MỘT ScrollTrigger cho cả Stage:

     pin       Viewport Stage cố định trong lúc chuyển cảnh
     scrub     bám theo thao tác cuộn (làm mượt 0.8 s)
     snap      chỉ dừng tại ranh giới Section
     animation Timeline tổng (mỗi cặp Section một
               timeline con, xem TransitionEngine)

   Không dùng CSS scroll-snap (xung đột với GSAP).

   Cuộn TỪNG Section (logic thuần: paging.js)

     Desktop   MỘT lần cuộn chuột = đúng MỘT Section liền kề.
               Wheel được chặn mặc định và đổi thành một tween
               cuộn mượt tới ranh giới kế tiếp; trong lúc đó (và
               cho tới hết đợt cuộn / quán tính touchpad) mọi
               sự kiện wheel bị bỏ qua → không bao giờ vọt qua
               nhiều Section.
               Ngoại lệ (để trình duyệt cuộn): nội dung bên trong
               Section còn cuộn được theo hướng đó, cuộn ngang,
               hộp thoại đang mở, đầu/cuối trang (Hero + lên,
               Contact + xuống → footer).

     Mobile    Giữ nguyên cuộn cảm ứng gốc (kể cả cuộn nội dung
               bên trong Section) nhưng kẹp vị trí cuộn trong
               ±1 Section quanh nơi bắt đầu chạm: vuốt nhanh /
               mạnh, quán tính, đều dừng tại Section kế tiếp.

     Header    Bấm Section ở xa → MỘT tween liên tục tới đích.
               Easing nằm ở tween này (không ở từng cặp Section
               trong timeline) nên không bị khựng ở Section
               trung gian.

   Vòng đời: create() / destroy() sạch sẽ; không tạo
   pin hay listener trùng lặp khi khởi tạo lại.
========================================= */

import {
  WHEEL,
  wheelPixels,
  isNewWheelStream,
  stepTarget,
  travelDuration,
  snapIndex,
  touchBase,
  touchLimit,
  clampScroll
} from "./paging.js";

const TRIGGER_ID = "phatarian-story";

/* Sau khi nhấc tay + hết cuộn, đợi chừng này (ms) rồi mới
   thả giới hạn ±1 Section. */
const TOUCH_RELEASE_MS = 160;


export class ScrollController {

  /*
    gsap, ScrollTrigger
    stage          phần tử được pin
    header         header sticky (để tính điểm bắt đầu pin)
    timeline       Timeline tổng (đã paused)
    count          số Section
    options        { scrub, snapDuration, scrollPerTransition, ease }
  */
  constructor({
    gsap,
    ScrollTrigger,
    stage,
    header,
    timeline,
    count,
    options,
    onSync
  }) {

    this.gsap = gsap;

    this.ScrollTrigger = ScrollTrigger;

    this.stage = stage;

    this.header = header;

    this.timeline = timeline;

    this.count = count;

    this.options = options;

    /*
      Đồng bộ lại trạng thái Section theo timeline. Cần sau
      refresh: ScrollTrigger khôi phục tiến trình timeline
      mà KHÔNG phát onUpdate của timeline.
    */
    this.onSync = onSync ?? (() => {});

    this.trigger = null;

    this.scrollTween = null;

    /* "step" (một cử chỉ wheel) | "jump" (anchor / header). */
    this.tweenKind = null;

    /* Trạng thái đợt wheel hiện tại. */
    this.wheel = {
      lastAt: 0,
      lastMag: 0,
      locked: false,
      native: false
    };

    /* Trạng thái cử chỉ cảm ứng. */
    this.touch = {
      active: false,
      base: null,
      timer: 0
    };

    this.cleanups = [];

  }

  /* Điểm bắt đầu pin: ngay dưới header sticky. */
  #headerHeight() {

    return Math.round(
      this.header?.getBoundingClientRect().height ?? 0
    );
  }

  /* Quãng cuộn của MỘT lần chuyển cảnh. */
  #segment() {

    return Math.max(
      1,
      Math.round(
        this.stage.offsetHeight *
        this.options.scrollPerTransition
      )
    );
  }

  create() {

    this.destroy();

    const { ScrollTrigger, options } = this;

    const steps = Math.max(1, this.count - 1);

    this.trigger = ScrollTrigger.create({

      id: TRIGGER_ID,

      trigger: this.stage,

      start: () => `top ${this.#headerHeight()}px`,

      end: () => `+=${this.#segment() * steps}`,

      pin: this.stage,

      pinSpacing: true,

      anticipatePin: 1,

      /* Timeline bám trực tiếp tiến trình cuộn. */
      animation: this.timeline,

      scrub: options.scrub,

      /* Tính lại giá trị dạng hàm (ví dụ 24vh) khi resize. */
      invalidateOnRefresh: true,

      /*
        Snap dự phòng cho những thao tác KHÔNG đi qua wheel /
        chạm đã được kiểm soát: kéo thanh cuộn, bàn phím
        (PageDown, Space, Home/End…), kết thúc cử chỉ cảm ứng.

        Dùng hàm để:
          • không cạnh tranh với tween của chính controller;
          • tôn trọng giới hạn ±1 Section của cảm ứng.
        Snap tắt inertia: một cú vuốt mạnh không đẩy xa theo
        vận tốc.
      */
      snap: {

        snapTo: (progress, self) => this.#snapTo(progress, self),

        duration: options.snapDuration,

        delay: 0.08,

        ease: options.ease,

        inertia: false
      },

      onRefresh: () => {

        this.onSync();

        /* Viewport đổi cỡ: không để Section treo giữa
           hai vị trí. */
        requestAnimationFrame(() => {

          this.settle();

          this.onSync();
        });
      },

      onScrubComplete: () => this.onSync()
    });

    this.#bindInput();

    return this;
  }

  /* ---------------------------------------
     Vị trí cuộn ↔ chỉ số Section
  --------------------------------------- */

  get steps() {

    return Math.max(1, this.count - 1);
  }

  scrollFor(index) {

    const { start, end } = this.trigger;

    const clamped = Math.min(
      this.count - 1,
      Math.max(0, index)
    );

    return start + (clamped / this.steps) * (end - start);
  }

  /* Vị trí hiện tại theo đơn vị Section (số thực). */
  position() {

    if (!this.trigger) return 0;

    const { start, end } = this.trigger;

    const progress = (window.scrollY - start) / (end - start || 1);

    return Math.min(1, Math.max(0, progress)) * this.steps;
  }

  /* ---------------------------------------
     Điều hướng (anchor, hash, wheel)
  --------------------------------------- */

  /*
    kind
      "jump"  điều hướng (header, anchor): MỘT tween liên tục,
              easing đặt ở toàn quãng → không khựng ở Section
              trung gian.
      "step"  một cử chỉ wheel tới Section liền kề.
  */
  goTo(
    index,
    {
      immediate = false,
      reduced = false,
      kind = "jump",
      duration = null
    } = {}
  ) {

    if (!this.trigger) return;

    this.#stopTween();

    const target = this.scrollFor(index);

    const distance = Math.abs(target - window.scrollY);

    if (immediate || reduced || distance < 2) {

      window.scrollTo({ top: target, behavior: "instant" });

      return;
    }

    /* Thời lượng tăng theo số Section phải đi qua. */

    const hops = distance / this.#segment();

    const seconds = duration ?? travelDuration(hops);

    const state = { y: window.scrollY };

    this.tweenKind = kind;

    this.scrollTween = this.gsap.to(state, {

      y: target,

      duration: seconds,

      ease: this.options.ease,

      overwrite: true,

      onUpdate: () => window.scrollTo(0, state.y),

      onComplete: () => {

        window.scrollTo(0, target);

        this.scrollTween = null;

        this.tweenKind = null;
      }
    });
  }

  /* Một bước theo hướng cuộn (+1 xuống, −1 lên). */
  step(dir) {

    const index = stepTarget(this.position(), dir, this.steps);

    if (index === null) return false;

    this.goTo(index, { kind: "step" });

    return true;
  }

  /* Đưa về ranh giới Section gần nhất ngay lập tức. */
  settle() {

    if (!this.trigger || this.scrollTween) return;

    const position = this.position();

    const nearest = Math.round(position);

    if (Math.abs(position - nearest) < 0.002) return;

    /* Đang trong vùng pin mới cần snap; ngoài vùng
       (ở footer) thì giữ nguyên. */
    if (
      window.scrollY < this.trigger.start ||
      window.scrollY > this.trigger.end
    ) return;

    window.scrollTo({
      top: this.scrollFor(nearest),
      behavior: "instant"
    });
  }

  #stopTween() {

    if (this.scrollTween) {

      this.scrollTween.kill();

      this.scrollTween = null;

      this.tweenKind = null;
    }
  }

  /* ---------------------------------------
     Snap dự phòng
  --------------------------------------- */

  #snapTo(progress, self) {

    /* Tween của controller đang điều khiển cuộn. */
    if (this.scrollTween) return progress;

    const steps = this.steps;

    const limit = this.touch.base === null
      ? null
      : touchLimit(this.touch.base, steps);

    const index = snapIndex(
      progress * steps,
      self?.direction ?? 0,
      steps,
      limit
    );

    return index / steps;
  }

  /* ---------------------------------------
     Đầu vào: wheel / chạm / bàn phím
  --------------------------------------- */

  #bindInput() {

    const on = (type, handler, options) => {

      window.addEventListener(type, handler, options);

      this.cleanups.push(
        () => window.removeEventListener(type, handler, options)
      );
    };

    /* Người dùng chạm / bấm phím / bấm chuột → hủy cuộn tự động.
       (wheel xử lý riêng trong #onWheel.) */

    const stop = () => this.#stopTween();

    for (const type of ["keydown", "mousedown"]) {

      on(type, stop, { passive: true });
    }

    on("wheel", event => this.#onWheel(event), { passive: false });

    on("touchstart", event => this.#onTouchStart(event), {
      passive: true
    });

    on("touchend", () => this.#onTouchEnd(), { passive: true });

    on("touchcancel", () => this.#onTouchEnd(), { passive: true });

    on("scroll", () => this.#onScroll(), { passive: true });
  }

  /* ---- Desktop: một cử chỉ wheel = một Section ---- */

  /*
    Phần tử cuộn được bên trong Section (nội dung cao hơn Stage)
    còn chỗ cuộn theo hướng `dir`? Nếu có, để trình duyệt cuộn.
  */
  #innerScrollable(target, dir) {

    let el = target instanceof Element
      ? target
      : target?.parentElement;

    while (el) {

      if (el.scrollHeight > el.clientHeight + 1) {

        const overflow = getComputedStyle(el).overflowY;

        if (overflow === "auto" || overflow === "scroll") {

          const room = dir > 0
            ? el.scrollTop + el.clientHeight < el.scrollHeight - 1
            : el.scrollTop > 1;

          if (room) return true;
        }
      }

      if (el === this.stage) break;

      el = el.parentElement;
    }

    return false;
  }

  #onWheel(event) {

    if (!this.trigger) return;

    if (event.defaultPrevented || event.ctrlKey) return;

    /* Hộp thoại liên hệ: cuộn thuộc về hộp thoại. */

    if (
      document.body.classList.contains("modal-open") ||
      event.target?.closest?.("dialog")
    ) return;

    const dy = wheelPixels(
      event.deltaY,
      event.deltaMode,
      window.innerHeight
    );

    const dx = wheelPixels(
      event.deltaX,
      event.deltaMode,
      window.innerWidth
    );

    /* Cuộn ngang (carousel dự án) không phải chuyển Section. */

    if (!dy || Math.abs(dx) > Math.abs(dy)) return;

    const dir = dy > 0 ? 1 : -1;

    const mag = Math.abs(dy);

    const now = performance.now();

    const stream = this.wheel;

    if (isNewWheelStream({
      now,
      lastAt: stream.lastAt,
      mag,
      lastMag: stream.lastMag
    })) {

      stream.locked = false;

      stream.native = false;
    }

    stream.lastAt = now;

    stream.lastMag = mag;

    const { start, end } = this.trigger;

    const y = window.scrollY;

    /* ---- Footer (dưới vùng pin) ---- */

    if (y > end + 1) {

      /* Cuộn xuống / còn nằm trong footer: tự nhiên. */

      if (dir > 0 || y + dy >= end) return;

      /* Sắp tụt vào Section cuối: dừng đúng tại đó; phần đuôi
         quán tính của cú cuộn này không được tính thành một bước. */

      event.preventDefault();

      window.scrollTo(0, end);

      stream.locked = true;

      return;
    }

    if (y < start - 1) return;

    /* ---- Trong vùng pin ---- */

    if (this.#innerScrollable(event.target, dir)) {

      /* Đang cuộn nội dung bên trong Section. */

      stream.native = true;

      return;
    }

    /* Quán tính của lần cuộn nội dung vừa chạm mép: để yên,
       cử chỉ MỚI sau đó mới chuyển Section. */

    if (stream.native) return;

    const index = stepTarget(this.position(), dir, this.steps);

    /* Hero + cuộn lên, Section cuối + cuộn xuống (→ footer). */

    if (index === null) return;

    event.preventDefault();

    if (this.scrollTween) {

      /* Đang chuyển MỘT bước: nuốt sự kiện thừa. */

      if (this.tweenKind === "step") return;

      /* Đang bay tới Section xa (header): người dùng giành lại quyền. */

      this.#stopTween();

      stream.locked = false;
    }

    if (stream.locked || mag < WHEEL.minDelta) return;

    stream.locked = true;

    this.goTo(index, { kind: "step" });
  }

  /* ---- Mobile: giữ cuộn gốc, kẹp ±1 Section ---- */

  #onTouchStart() {

    if (!this.trigger) return;

    this.#stopTween();

    clearTimeout(this.touch.timer);

    const belowPin = window.scrollY > this.trigger.end + 2;

    this.touch.active = true;

    this.touch.base = touchBase(
      this.position(),
      this.steps,
      belowPin
    );
  }

  #onTouchEnd() {

    this.touch.active = false;

    this.#armTouchRelease();
  }

  /* Thả giới hạn khi đã hết cuộn (kể cả quán tính) và không còn chạm. */
  #armTouchRelease() {

    clearTimeout(this.touch.timer);

    this.touch.timer = setTimeout(() => {

      if (!this.touch.active) this.touch.base = null;

    }, TOUCH_RELEASE_MS);
  }

  #onScroll() {

    if (this.touch.base === null || !this.trigger) return;

    this.#armTouchRelease();

    const target = clampScroll({
      y: window.scrollY,
      base: this.touch.base,
      steps: this.steps,
      scrollFor: index => this.scrollFor(index)
    });

    if (target !== null) {

      window.scrollTo({ top: target, behavior: "instant" });
    }
  }

  refresh() {

    this.ScrollTrigger.refresh();
  }

  /* ---------------------------------------
     Dọn dẹp: revert pin, bỏ listener.
  --------------------------------------- */

  destroy() {

    this.#stopTween();

    clearTimeout(this.touch.timer);

    this.touch = { active: false, base: null, timer: 0 };

    this.wheel = {
      lastAt: 0,
      lastMag: 0,
      locked: false,
      native: false
    };

    for (const cleanup of this.cleanups) cleanup();

    this.cleanups = [];

    /* kill(true) trả Stage về đúng vị trí DOM ban đầu. */

    this.ScrollTrigger.getById(TRIGGER_ID)?.kill(true);

    this.trigger = null;
  }

}
