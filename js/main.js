/* =========================================
   PHATARIAN — main.js
   Điểm vào duy nhất của JavaScript.

   Mỗi tính năng độc lập: lỗi ở một module không làm
   hỏng các module khác (giống lúc còn là các script
   inline riêng biệt).

   Thứ tự:
     1. Tính năng giao diện (không phụ thuộc CDN), gồm logo/favicon
     2. Transition Engine — phải chạy TRƯỚC Hero vì
        ScrollTrigger pin sẽ bọc lại Stage trong DOM;
        làm xong trước khi canvas WebGPU khởi tạo.
     3. Hero WebGPU (import động: nếu CDN Three.js lỗi,
        phần còn lại của trang vẫn hoạt động)
========================================= */

import { initStars } from "./features/stars.js";

import { initProjectCarousel } from "./features/project-carousel.js";

import { initContactForm } from "./features/contact-form.js";

import { initBrand } from "./features/brand.js";

import { initTransitions } from "./transition/TransitionEngine.js";


function safe(name, task) {

  try {

    return task();

  } catch (error) {

    console.error(`${name} failed to initialize.`, error);

    return null;
  }
}

safe("Stars", initStars);

safe("Project carousel", initProjectCarousel);

safe("Contact form", initContactForm);

/* Logo + favicon từ asset/images/logo.webp. */
safe("Brand", initBrand);

safe("Transition engine", () =>
  initTransitions({
    /* ?debug → window.__transitionEngine */
    debug: new URLSearchParams(location.search).has("debug")
  })
);

import("./hero/hero.js")

  .then(({ startHero }) => startHero())

  .catch(error => {

    const canvas =
      document.getElementById("hero-canvas");

    const fallback =
      document.getElementById("heroFallback");

    if (canvas) canvas.hidden = true;

    if (fallback) fallback.hidden = false;

    console.error(
      "Hero initialization failed. " +
      "Showing static fallback.",
      error
    );
  });

/* CV modal: the PDF loads on first open. */
const cv = document.getElementById("cvDialog");
document.getElementById("openCv").addEventListener("click", () => {
  const frame = cv.querySelector("iframe");
  if (!frame.src) frame.src = frame.dataset.src;
  cv.showModal();
  document.body.classList.add("modal-open");
});
document.getElementById("closeCv").addEventListener("click", () => cv.close());
cv.addEventListener("close", () => document.body.classList.remove("modal-open"));

/* Hero "About": same scrolling as the header link to that section. */
document.getElementById("heroAbout").addEventListener("click", event => {
  event.preventDefault();
  document.querySelector('nav a[href="#contact"]').click();
});
