/* =========================================
   PHATARIAN — hero/typography.js

   Đưa cỡ chữ trong config.js (FONT) vào CSS custom
   properties của Hero. CSS đã có giá trị mặc định cho
   từng biến nên thiếu / sai giá trị thì Hero vẫn đúng.

   Thuần (chỉ cần đối tượng có style.setProperty) →
   kiểm thử bằng Node.
========================================= */

/* key trong FONT → tên CSS custom property. */

export const FONT_VARS = Object.freeze({

  scale: "--hero-font-scale",

  titleSize: "--hero-title-size",

  titleSizeMobile: "--hero-title-size-mobile",

  eyebrowSize: "--hero-eyebrow-size",

  eyebrowSizeMobile: "--hero-eyebrow-size-mobile",

  subtitleSize: "--hero-subtitle-size",

  subtitleSizeMobile: "--hero-subtitle-size-mobile"
});

/* Ký tự được phép trong một giá trị CSS length / clamp() / calc(). */

const SAFE_CSS = /^[0-9a-z\s.,%()+\-*/]+$/i;

/* Từ (đơn vị, hàm) được phép: chặn url(), tên màu, từ khóa lạ… */

const ALLOWED_WORDS = new Set([
  "clamp", "calc", "min", "max",
  "px", "rem", "em", "ch", "ex", "pt",
  "vw", "vh", "vmin", "vmax",
  "svw", "svh", "lvw", "lvh", "dvw", "dvh"
]);

const onlyAllowedWords = text =>
  (text.match(/[a-z]+/gi) ?? [])
    .every(word => ALLOWED_WORDS.has(word.toLowerCase()));

/*
  Số dương hữu hạn → "<n>px"; chuỗi hợp lệ → giữ nguyên;
  còn lại (null, "", NaN, ký tự lạ) → null = dùng mặc định CSS.
*/
export function toCssSize(value) {

  if (value === null || value === undefined) return null;

  if (typeof value === "number") {

    return Number.isFinite(value) && value > 0
      ? `${value}px`
      : null;
  }

  const text = String(value).trim();

  if (!text || !SAFE_CSS.test(text) || !onlyAllowedWords(text)) return null;

  /* "96" (chuỗi số trần) cũng là px. */

  return /^[0-9.]+$/.test(text) ? `${text}px` : text;
}

/* Hệ số nhân: số dương hữu hạn, không thì 1. */

export function toScale(value) {

  return Number.isFinite(value) && value > 0 ? value : 1;
}

/*
  Ghi các biến lên `element`. Trả về { biến: giá trị } đã áp dụng
  (biến không hợp lệ bị gỡ để CSS dùng mặc định).
*/
export function applyHeroTypography(element, font) {

  const applied = {};

  if (!element?.style || !font) return applied;

  for (const [key, name] of Object.entries(FONT_VARS)) {

    const value = key === "scale"
      ? String(toScale(font.scale))
      : toCssSize(font[key]);

    if (value === null) {

      element.style.removeProperty(name);

    } else {

      element.style.setProperty(name, value);

      applied[name] = value;
    }
  }

  return applied;
}
