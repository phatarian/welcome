/* =========================================
   PHATARIAN — hero/load-first.js

   Tải một tài nguyên bằng cách thử lần lượt từng URL
   (cục bộ cùng origin → GitHub raw) và trả về URL đầu tiên
   tải được. Dùng cho các texture của sub-model.

   Độc lập hoàn toàn (không import module nào) → không phụ
   thuộc phiên bản của file khác. Loader được truyền vào
   (createLoader) nên kiểm thử được bằng Node.
========================================= */

export class LoadError extends Error {

  constructor(message) {

    super(message);

    this.name = "LoadError";
  }
}

const describe = error =>
  error instanceof Error
    ? error.message || error.name
    : String(error);

/*
  urls          chuỗi URL hoặc mảng URL, thử theo thứ tự
  createLoader  () => loader có loadAsync(url)
  timeoutMs     quá hạn coi là lỗi
  label         tên hiển thị trong thông báo lỗi
*/
export async function loadFirstAvailable(
  urls,
  { createLoader, timeoutMs = 60000, label = "asset" } = {}
) {

  const list = (Array.isArray(urls) ? urls : [urls])
    .filter(Boolean);

  if (typeof createLoader !== "function") {

    throw new LoadError("createLoader is required");
  }

  if (!list.length) {

    throw new LoadError(`no ${label} URL configured`);
  }

  const failures = [];

  for (const url of list) {

    let timer = 0;

    try {

      const result = await Promise.race([

        createLoader().loadAsync(url),

        new Promise((_, reject) => {

          timer = setTimeout(
            () => reject(new Error(`timeout ${timeoutMs}ms`)),
            timeoutMs
          );
        })
      ]);

      if (!result) throw new Error("loader returned nothing");

      return { texture: result, url };

    } catch (error) {

      failures.push(`${describe(error)} (${url})`);

    } finally {

      clearTimeout(timer);
    }
  }

  throw new LoadError(
    `Cannot load ${label} — ${failures.join(" | ")}`
  );
}
