/* =========================================
   PHATARIAN — lighting/HDRILoader.js

   Nạp HDRI môi trường (hero_hdri.exr) cho Hero.

   • Thử lần lượt từng URL (cục bộ cùng origin trước, rồi
     GitHub raw), trả về URL đầu tiên tải được.
   • Mọi URL đều lỗi → ném HDRIError với lý do TỪNG URL
     (để log rõ ràng và để Hero chọn chế độ ánh sáng).
   • Loader được truyền vào (createLoader) nên module này không
     phụ thuộc Three.js và kiểm thử được bằng Node.
========================================= */

export class HDRIError extends Error {

  constructor(message) {

    super(message);

    this.name = "HDRIError";
  }
}

const describe = error =>
  error instanceof Error
    ? error.message || error.name
    : String(error);

/*
  urls          chuỗi URL hoặc mảng URL, thử theo thứ tự
  label         tên hiển thị trong thông báo lỗi ("HDRI", "texture"…)
  createLoader  () => loader có loadAsync(url)
                  (EXRLoader cho .exr, RGBELoader cho .hdr)
  timeoutMs     file EXR có thể nặng; quá hạn coi là lỗi
*/
export async function loadHDRI(
  urls,
  { createLoader, timeoutMs = 60000, label = "HDRI" } = {}
) {

  const list = (Array.isArray(urls) ? urls : [urls])
    .filter(Boolean);

  if (typeof createLoader !== "function") {

    throw new HDRIError("createLoader is required");
  }

  if (!list.length) {

    throw new HDRIError(`no ${label} URL configured`);
  }

  const failures = [];

  for (const url of list) {

    let timer = 0;

    try {

      const texture = await Promise.race([

        createLoader().loadAsync(url),

        new Promise((_, reject) => {

          timer = setTimeout(
            () => reject(new Error(`timeout ${timeoutMs}ms`)),
            timeoutMs
          );
        })
      ]);

      if (!texture) {

        throw new Error("loader returned no texture");
      }

      return { texture, url };

    } catch (error) {

      failures.push(`${describe(error)} (${url})`);

    } finally {

      clearTimeout(timer);
    }
  }

  throw new HDRIError(
    `Cannot load ${label} — ${failures.join(" | ")}`
  );
}

/* Cùng cơ chế "thử lần lượt các URL" dùng cho texture, JSON… */

export { loadHDRI as loadFirstAvailable };
