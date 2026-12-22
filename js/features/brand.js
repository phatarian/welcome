/* =========================================
   PHATARIAN — features/brand.js

   Nhận diện thương hiệu từ MỘT nguồn: asset/images/logo.webp
   (WebP động hoặc tĩnh, có kênh alpha).

   1. Logo Header là <img id="logoImage">. WebP động tự phát và
      tự lặp, không cần script.
      • Không tải được → thay bằng chữ "P" như bản cũ.
      • prefers-reduced-motion → hiển thị KHUNG HÌNH ĐẦU (tĩnh),
        trở lại ảnh động khi người dùng tắt chế độ này.

   2. Favicon <link id="siteIcon"> trỏ thẳng tới logo.webp
      (khai báo trong index.html).
      • logo.webp không tải được → dùng SVG chữ "P"
        (data-fallback của thẻ link).
      • BRAND.staticFavicon = true → thay bằng PNG tĩnh của khung
        hình đầu (vẽ qua <canvas>, giữ alpha), hữu ích khi không
        muốn icon tab chuyển động.
========================================= */

export const BRAND = Object.freeze({

  /*
    false: favicon dùng thẳng logo.webp (mặc định).
    true : favicon là PNG tĩnh của khung hình đầu.
  */
  staticFavicon: false,

  /* Cạnh của favicon / khung hình tĩnh (px). 64 đủ nét cho HiDPI. */
  iconSize: 64,

  /* Số pixel có alpha > ngưỡng tối thiểu để coi là "có hình". */
  minVisiblePixels: 24,

  alphaThreshold: 16,

  timeoutMs: 8000
});


/* ---------------------------------------
   Canvas helpers
--------------------------------------- */

/*
  Vẽ ảnh vào canvas vuông, giữ tỉ lệ (contain), nền trong suốt.
  Trả về canvas.
*/
export function drawFrame(image, size = BRAND.iconSize) {

  const canvas = document.createElement("canvas");

  canvas.width = size;

  canvas.height = size;

  const context = canvas.getContext("2d", {
    willReadFrequently: true
  });

  const width = image.naturalWidth || image.width || size;

  const height = image.naturalHeight || image.height || size;

  const scale = Math.min(size / width, size / height);

  const w = width * scale;

  const h = height * scale;

  context.clearRect(0, 0, size, size);

  context.drawImage(
    image,
    (size - w) / 2,
    (size - h) / 2,
    w,
    h
  );

  return canvas;
}

/* Canvas có pixel nhìn thấy được không (không phải khung trống)? */
export function hasVisiblePixels(
  canvas,
  {
    alphaThreshold = BRAND.alphaThreshold,
    minVisiblePixels = BRAND.minVisiblePixels
  } = {}
) {

  const { width, height } = canvas;

  const { data } = canvas
    .getContext("2d", { willReadFrequently: true })
    .getImageData(0, 0, width, height);

  let visible = 0;

  for (let i = 3; i < data.length; i += 4) {

    if (data[i] > alphaThreshold && ++visible >= minVisiblePixels) {

      return true;
    }
  }

  return false;
}


/* ---------------------------------------
   Khung hình đầu → PNG tĩnh
--------------------------------------- */

/*
  Tải `url` vào một <img> RIÊNG (không gắn vào DOM nên WebP động
  đứng ở khung đầu) và xuất PNG giữ alpha.
  Ném lỗi nếu không tải được / khung trống / canvas bị chặn.
*/
export async function extractFirstFrame(url, options = {}) {

  const config = { ...BRAND, ...options };

  const image = new Image();

  image.decoding = "async";

  image.src = url;

  await Promise.race([

    image.decode(),

    new Promise((_, reject) => setTimeout(
      () => reject(new Error("timeout decoding image")),
      config.timeoutMs
    ))
  ]);

  const canvas = drawFrame(image, config.iconSize);

  if (!hasVisiblePixels(canvas, config)) {

    throw new Error("first frame is empty");
  }

  return canvas.toDataURL("image/png");
}


/* ---------------------------------------
   Favicon
--------------------------------------- */

function replaceIcon(link, { href, type, sizes }) {

  link.type = type;

  if (sizes) link.setAttribute("sizes", sizes);

  else link.removeAttribute("sizes");

  link.href = href;

  /* Một số trình duyệt chỉ đọc lại icon khi thẻ được gắn lại. */

  link.remove();

  document.head.appendChild(link);
}

/* logo.webp lỗi → SVG chữ "P" khai báo sẵn trong index.html. */

function useFallbackIcon(link) {

  const fallback = link?.dataset?.fallback;

  if (!fallback) return;

  replaceIcon(link, { href: fallback, type: "image/svg+xml" });
}

/*
  Kiểm tra logo.webp có tải được không; nếu có và
  staticFavicon = true thì thay bằng PNG tĩnh.
*/
async function initFavicon(url) {

  const link = document.getElementById("siteIcon");

  if (!link) return;

  try {

    const dataUrl = await extractFirstFrame(url);

    if (BRAND.staticFavicon) {

      replaceIcon(link, {
        href: dataUrl,
        type: "image/png",
        sizes: `${BRAND.iconSize}x${BRAND.iconSize}`
      });

      console.info("Brand: favicon = static first frame of logo.webp.");

    } else {

      console.info("Brand: favicon = logo.webp.");
    }

  } catch (error) {

    /*
      Không đọc được logo.webp (thiếu file, không giải mã được).
      Khung đầu trống vẫn là ảnh hợp lệ, chỉ không dùng làm PNG.
    */

    const empty = /empty/.test(error?.message ?? "");

    if (empty) {

      console.info(
        "Brand: first frame is empty → favicon keeps logo.webp."
      );

      return;
    }

    useFallbackIcon(link);

    console.info(
      `Brand: logo.webp unavailable (${error?.message || error}) ` +
      "→ favicon uses the SVG fallback."
    );
  }
}


/* ---------------------------------------
   Logo Header
--------------------------------------- */

function replaceWithLetter(image) {

  const letter = document.createElement("span");

  letter.className = "logo-stage";

  letter.setAttribute("aria-hidden", "true");

  letter.textContent = "P";

  image.replaceWith(letter);
}

function initLogoImage(image, url) {

  image.addEventListener("error", () => {

    console.warn(
      "Brand: logo.webp cannot be loaded → static \"P\" logo."
    );

    replaceWithLetter(image);

  }, { once: true });

  /*
    prefers-reduced-motion: WebP động không thể tạm dừng, nên đổi
    sang khung hình đầu (PNG tĩnh), và trả lại ảnh động khi tắt.
  */

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  let still = null;

  const apply = async () => {

    if (!reduced.matches) {

      if (image.getAttribute("src") !== url) image.src = url;

      return;
    }

    try {

      still ??= await extractFirstFrame(url, { iconSize: 128 });

      if (reduced.matches) image.src = still;

    } catch {

      /* Giữ ảnh gốc. */
    }
  };

  reduced.addEventListener?.("change", apply);

  apply();
}


/* ---------------------------------------
   Điểm vào
--------------------------------------- */

export function initBrand() {

  const logo = document.getElementById("logoImage");

  if (!logo) return null;

  const url = logo.getAttribute("src");

  initLogoImage(logo, url);

  initFavicon(url);

  return logo;
}
