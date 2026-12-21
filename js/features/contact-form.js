/* =========================================
   PHATARIAN — contact-form.js
   Contact dialog + Gmail compose form.
========================================= */

export function initContactForm() {


  const dialog =
    document.getElementById("contactDialog");

  const openButton =
    document.getElementById("openContact");

  const closeButton =
    document.getElementById("closeContact");

  const form =
    document.getElementById("contactForm");

  const notice =
    document.getElementById("formNotice");

  openButton.addEventListener("click", () => {

    dialog.showModal();

    document.body.classList.add("modal-open");

  });

  closeButton.addEventListener("click", () => {
    dialog.close();
  });

  dialog.addEventListener("close", () => {

    document.body.classList.remove("modal-open");

  });

  dialog.addEventListener("click", event => {

    if (event.target !== dialog) return;

    const rect =
      dialog.getBoundingClientRect();

    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    ) {
      dialog.close();
    }
  });

  form.addEventListener("submit", event => {

    event.preventDefault();

    const data = new FormData(form);

    const value = key =>
      String(data.get(key) || "").trim();

    const query = new URLSearchParams({

      view: "cm",
      fs: "1",

      to: "phatarian.3d@gmail.com",

      su: value("subject"),

      body:
        `Hello Phatarian,\n\n` +
        `${value("message")}\n\n` +
        `Name: ${value("name")}\n` +
        `Email: ${value("email")}`

    });

    window.open(
      `https://mail.google.com/mail/?${query}`,
      "_blank",
      "noopener,noreferrer"
    );

    notice.textContent =
      "Review your draft in Gmail and press Send. " +
      "If no tab opens, use the email link below.";

  });
}
