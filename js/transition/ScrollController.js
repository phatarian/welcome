/* =========================================
   PHATARIAN — transition/ScrollController.js

   Duy nhất MỘT ScrollTrigger cho cả Stage:

     pin       Viewport Stage cố định trong lúc chuyển cảnh
     scrub     bám theo thao tác cuộn (làm mượt 0.8 s)
     snap      chỉ dừng tại ranh giới Section
     animation Timeline tổng (mỗi cặp Section một
               timeline con, xem TransitionEngine)

   Không dùng CSS scroll-snap (xung đột với GSAP).
   Không khóa cuộn dọc, không chặn touch mặc định.

   Vòng đời: create() / destroy() sạch sẽ; không tạo
   pin hay listener trùng lặp khi khởi tạo lại.
========================================= */

const TRIGGER_ID = "phatarian-story";


export class ScrollController {

  /*
    gsap, ScrollTrigger
    stage          phần tử được pin
    header         header sticky (để tính điểm bắt đầu pin)
    timeline       Timeline tổng (đã paused)
    count          số Section
    options        { scrub, snapDuration, scrollPerTransition }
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

    this.userScrolling = false;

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

      snap: {

        /* Mỗi ranh giới Section. Mặc định snap theo
           hướng vuốt, nên cuộn liên tục qua nhiều
           Section vẫn dừng đúng Section kế tiếp. */
        snapTo: 1 / steps,

        duration: options.snapDuration,

        delay: 0.08,

        ease: "power2.inOut",

        /* Không đẩy xa theo vận tốc: một cú vuốt mạnh chỉ
           tới ranh giới kế tiếp theo hướng cuộn, không vọt
           qua nhiều Section ngoài ý muốn. */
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

    /* Người dùng chạm / cuộn → hủy cuộn tự động. */

    const stop = () => this.#stopTween();

    for (const type of ["wheel", "touchstart", "keydown", "mousedown"]) {

      window.addEventListener(type, stop, { passive: true });

      this.cleanups.push(
        () => window.removeEventListener(type, stop)
      );
    }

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
     Điều hướng (anchor, hash)
  --------------------------------------- */

  goTo(index, { immediate = false, reduced = false } = {}) {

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

    const duration = Math.min(2.2, 0.9 + 0.35 * hops);

    const state = { y: window.scrollY };

    this.scrollTween = this.gsap.to(state, {

      y: target,

      duration,

      ease: "power2.inOut",

      overwrite: true,

      onUpdate: () => window.scrollTo(0, state.y),

      onComplete: () => {

        this.scrollTween = null;
      }
    });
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

    for (const cleanup of this.cleanups) cleanup();

    this.cleanups = [];

    /* kill(true) trả Stage về đúng vị trí DOM ban đầu. */

    this.ScrollTrigger.getById(TRIGGER_ID)?.kill(true);

    this.trigger = null;
  }

}
