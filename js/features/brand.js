/* =========================================
   PHATARIAN — features/brand.js

   Nhận diện thương hiệu từ MỘT nguồn: asset/images/logo.webm

   1. Logo ở Header là <video> WebM có kênh alpha.
      • Đảm bảo autoplay (muted + playsinline) và thử phát lại
        khi trình duyệt chặn lần đầu.
      • prefers-reduced-motion: giữ nguyên khung hình đầu.
      • Video không giải mã được (trình duyệt không hỗ trợ
        WebM/alpha, file thiếu) → thay bằng chữ "P" như bản cũ.

   2. Favicon (tab trình duyệt).
      Không trình duyệt nào nhận .webm cho <link rel="icon">,
      nên khung hình đầu của chính logo.webm được vẽ lên
      <canvas> và xuất ra PNG (giữ nguyên alpha), rồi gán vào
      <link id="siteIcon">.

      Dùng một <video> ẩn riêng để lấy khung hình, không tua
      video đang hiển thị ở Header (logo không bị giật).

      Mọi lỗi → giữ favicon SVG "P" có sẵn trong index.html.
========================================= */

export const BRAND = Object.freeze({

  /* Cạnh của favicon PNG (px). 64 đủ nét cho tab + màn hình HiDPI. */
  iconSize: 64,

  /* Khung hình đầu có thể trong suốt hoàn toàn (logo hiện dần).
     Thử lần lượt các mốc thời gian (giây) cho tới khi có hình. */
  sampleTimes: [0, 0.12, 0.35, 0.8, 1.5],

  /* Số pixel có alpha > ngưỡng tối thiểu để coi là "có hình". */
  minVisiblePixels: 24,

  alphaThreshold: 16,

  timeoutMs: 8000
});


/* ---------------------------------------
   Canvas helpers
--------------------------------------- */

/*
  Vẽ khung hình hiện tại của video vào canvas vuông, giữ tỉ lệ
  (contain) và nền trong suốt. Trả về canvas.
*/
export function drawFrame(video, size = BRAND.iconSize) {

  const canvas = document.createElement("canvas");

  canvas.width = size;

  canvas.height = size;

  const context = canvas.getContext("2d", {
    willReadFrequently: true
  });

  const width = video.videoWidth || size;

  const height = video.videoHeight || size;

  const scale = Math.min(size / width, size / height);

  const w = width * scale;

  const h = height * scale;

  context.clearRect(0, 0, size, size);

  context.drawImage(
    video,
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
   Favicon
--------------------------------------- */

function once(target, type, timeoutMs) {

  return new Promise((resolve, reject) => {

    const timer = setTimeout(() => {

      cleanup();

      reject(new Error(`timeout waiting for "${type}"`));

    }, timeoutMs);

    const onType = () => {

      cleanup();

      resolve();
    };

    const onError = () => {

      cleanup();

      reject(new Error("video error"));
    };

    function cleanup() {

      clearTimeout(timer);

      target.removeEventListener(type, onType);

      target.removeEventListener("error", onError);
    }

    target.addEventListener(type, onType, { once: true });

    target.addEventListener("error", onError, { once: true });
  });
}

/*
  Trích khung hình đầu có hình của `url` → data URL image/png.
  Ném lỗi nếu video không tải / không giải mã / canvas bị chặn.
*/
export async function extractFavicon(url, options = {}) {

  const config = { ...BRAND, ...options };

  const video = document.createElement("video");

  video.muted = true;

  video.playsInline = true;

  video.preload = "auto";

  video.crossOrigin = "anonymous";

  video.src = url;

  try {

    if (video.readyState < 2) {

      await once(video, "loadeddata", config.timeoutMs);
    }

    let canvas = null;

    for (const time of config.sampleTimes) {

      if (time > 0) {

        const limit = Number.isFinite(video.duration)
          ? Math.max(0, video.duration - 0.05)
          : time;

        video.currentTime = Math.min(time, limit);

        await once(video, "seeked", config.timeoutMs);
      }

      canvas = drawFrame(video, config.iconSize);

      if (hasVisiblePixels(canvas, config)) break;
    }

    if (!canvas || !hasVisiblePixels(canvas, config)) {

      throw new Error("no visible frame in video");
    }

    return canvas.toDataURL("image/png");

  } finally {

    video.removeAttribute("src");

    video.load();
  }
}

function setFavicon(dataUrl) {

  const link = document.getElementById("siteIcon");

  if (!link) return false;

  link.type = "image/png";

  link.setAttribute("sizes", `${BRAND.iconSize}x${BRAND.iconSize}`);

  link.href = dataUrl;

  /* Một số trình duyệt chỉ đọc lại icon khi thẻ được gắn lại. */

  link.remove();

  document.head.appendChild(link);

  return true;
}


/* ---------------------------------------
   Logo Header
--------------------------------------- */

function replaceWithLetter(video) {

  const letter = document.createElement("span");

  letter.className = "logo-stage";

  letter.setAttribute("aria-hidden", "true");

  letter.textContent = "P";

  video.replaceWith(letter);
}

function initLogoVideo(video) {

  video.muted = true;

  video.defaultMuted = true;

  video.loop = true;

  video.playsInline = true;

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  const play = () => {

    if (reduced.matches) {

      video.pause();

      return;
    }

    video.play?.().catch(() => {

      /* Bị chặn autoplay: thử lại ở cử chỉ đầu tiên. */

      const retry = () => {

        if (!reduced.matches) video.play?.().catch(() => {});
      };

      addEventListener("pointerdown", retry, { once: true });

      addEventListener("keydown", retry, { once: true });
    });
  };

  video.addEventListener("error", () => {

    console.warn(
      "Brand: logo.webm cannot be played → static \"P\" logo."
    );

    replaceWithLetter(video);

  }, { once: true });

  reduced.addEventListener?.("change", play);

  document.addEventListener("visibilitychange", () => {

    if (!document.hidden) play();
  });

  play();
}


/* ---------------------------------------
   Điểm vào
--------------------------------------- */

export function initBrand() {

  const logo = document.getElementById("logoVideo");

  if (!logo) return null;

  initLogoVideo(logo);

  const url = logo.currentSrc || logo.getAttribute("src");

  extractFavicon(url)

    .then(dataUrl => {

      setFavicon(dataUrl);

      console.info(
        "Brand: favicon generated from first visible frame of logo.webm."
      );
    })

    .catch(error => {

      console.info(
        "Brand: favicon kept as static fallback " +
        `(${error?.message || error}).`
      );
    });

  return logo;
}
