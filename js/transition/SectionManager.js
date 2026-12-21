/* =========================================
   PHATARIAN — transition/SectionManager.js

   Quản lý các Section như những mặt phẳng 3D độc
   lập bên trong Viewport Stage:

   • Tự xác định Current / Next theo tiến trình.
   • Quản lý state, visibility và interaction.
   • Chỉ Section đang active (đứng yên) mới nhận
     tương tác; Section khác: pointer-events none
     + inert (không focus được, không đọc được).
   • Không phụ thuộc vào nội dung bên trong Section.

   Trạng thái (data-state):

     active    đứng yên, nhận tương tác
     incoming  đang tiến vào (đang chuyển cảnh)
     outgoing  đang lùi ra  (đang chuyển cảnh)
     hidden    cách ≥ 1 section → display: none
               (dừng luôn IntersectionObserver / render
                của nội dung bên trong, như khi cuộn xa)

   Style cho từng state nằm ở css/transition.css.
========================================= */

/* Sai số để coi vị trí là "đứng yên" / "đã ẩn". */
const REST = 0.02;

const HIDDEN_AT = 1 - 1e-3;

export class SectionManager {

  /*
    stage     phần tử Viewport Stage
    sections  mảng phần tử Section (theo thứ tự)
    root      phần tử nhận data-active-section
  */
  constructor({ stage, sections, root = document.documentElement }) {

    this.stage = stage;

    this.sections = sections;

    this.root = root;

    this.states = new Array(sections.length).fill(null);

    this.activeIndex = -1;

    this.saved = [];

    /* Thiết bị chậm: bỏ blur (xem TransitionEngine). */
    this.suppressBlur = false;

  }

  get count() {

    return this.sections.length;
  }

  get ids() {

    return this.sections.map(section => section.id);
  }

  /* Ghi lại thuộc tính gốc để khôi phục nguyên trạng. */
  init() {

    this.saved = this.sections.map(section => ({

      inert: section.hasAttribute("inert"),

      style: section.getAttribute("style")
    }));

    this.sections.forEach((section, index) => {

      section.dataset.sectionIndex = String(index);

      section.dataset.state = "hidden";
    });

    this.states.fill(null);

    this.activeIndex = -1;

    this.sync(0);

    return this;
  }

  /*
    position: 0 … count − 1 (số thực).
    Số nguyên = đang dừng đúng tại một Section.
  */
  sync(position) {

    let nextActive = this.activeIndex;

    this.sections.forEach((section, index) => {

      const distance = index - position;

      const abs = Math.abs(distance);

      let state;

      if (abs >= HIDDEN_AT) state = "hidden";
      else if (abs <= REST) state = "active";
      else state = distance > 0 ? "incoming" : "outgoing";

      if (state === "active") nextActive = index;

      this.#clearIdleFilter(section, state);

      if (state === this.states[index]) return;

      this.states[index] = state;

      section.dataset.state = state;

      /* Chỉ Section active nhận tương tác. */

      if (state === "active") {

        section.removeAttribute("inert");

      } else {

        section.setAttribute("inert", "");
      }
    });

    if (nextActive !== this.activeIndex) {

      this.activeIndex = nextActive;

      const section = this.sections[nextActive];

      this.root.dataset.activeSection = section.id;

      document.dispatchEvent(
        new CustomEvent("phatarian:section", {
          detail: { index: nextActive, id: section.id }
        })
      );
    }
  }

  /*
    GSAP để lại "blur(0px)" khi xong. Filter luôn tồn
    tại sẽ giữ một layer compositing tốn GPU, nên bỏ
    hẳn khi không còn mờ.
  */
  #clearIdleFilter(section, state) {

    const filter = section.style.filter;

    if (!filter) return;

    if (
      state === "hidden" ||
      this.suppressBlur ||
      /^blur\(\s*0(\.0+)?(px)?\s*\)$/.test(filter)
    ) {
      section.style.filter = "none";
    }
  }

  /* Đang có Section chuyển cảnh (không đứng yên)? */
  isTransitioning() {

    return this.states.some(
      state => state === "incoming" || state === "outgoing"
    );
  }

  indexOfId(id) {

    return this.sections.findIndex(section => section.id === id);
  }

  /* Trả mọi thuộc tính về như trước khi init(). */
  restore() {

    this.sections.forEach((section, index) => {

      delete section.dataset.sectionIndex;

      delete section.dataset.state;

      const saved = this.saved[index];

      if (!saved?.inert) section.removeAttribute("inert");

      if (saved?.style == null) section.removeAttribute("style");
      else section.setAttribute("style", saved.style);
    });

    delete this.root.dataset.activeSection;

    this.states.fill(null);

    this.activeIndex = -1;
  }

}
