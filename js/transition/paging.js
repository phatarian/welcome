/* =========================================
   PHATARIAN — transition/paging.js

   Logic THUẦN (không đụng DOM / GSAP) của cuộn từng
   Section. Tách riêng để kiểm thử được bằng Node
   (tests/paging.test.mjs).

   Đơn vị "position": số thực 0 … steps, số nguyên = đang
   đứng đúng tại một Section (steps = số Section − 1).
========================================= */


/* ---------------------------------------
   Wheel (Desktop)
--------------------------------------- */

export const WHEEL = Object.freeze({

  /* Khoảng lặng (ms) giữa hai sự kiện wheel để coi là một
     lần cuộn MỚI. Con lăn chuột bấm từng nấc cách nhau lâu
     hơn mức này; một cú xoay nhanh / quán tính touchpad thì
     không → chỉ được tính là MỘT bước. */
  gapMs: 110,

  /* Sự kiện nhỏ hơn mức này (px) là nhiễu, không kích hoạt bước. */
  minDelta: 4,

  /* Quán tính touchpad vừa tắt dần vừa có thể bắt đầu cú vuốt mới:
     delta tăng đột ngột (≥ accelRatio lần và ≥ accelMin px) =
     người dùng vuốt lại → cho phép bước mới. */
  accelRatio: 1.8,

  accelMin: 25
});

/* deltaY / deltaX → px (deltaMode 0 = px, 1 = dòng, 2 = trang). */
export function wheelPixels(delta, deltaMode, pageSize) {

  if (!Number.isFinite(delta)) return 0;

  if (deltaMode === 1) return delta * 16;

  if (deltaMode === 2) return delta * pageSize;

  return delta;
}

/* Sự kiện wheel này mở đầu một lần cuộn mới? */
export function isNewWheelStream(
  { now, lastAt, mag, lastMag },
  config = WHEEL
) {

  if (!lastAt) return true;

  if (now - lastAt > config.gapMs) return true;

  return (
    mag >= config.accelMin &&
    mag >= lastMag * config.accelRatio
  );
}

/*
  Section đích của MỘT bước theo hướng `dir` (+1 xuống, −1 lên).

  Luôn là ranh giới kế tiếp THEO HƯỚNG cuộn — kể cả khi đang
  lửng lơ giữa hai Section. Trả về null khi không còn Section
  nào theo hướng đó (Hero + cuộn lên, Section cuối + cuộn xuống):
  khi đó để trình duyệt cuộn bình thường (xuống footer).
*/
export function stepTarget(position, dir, steps, eps = 0.01) {

  const base = dir > 0
    ? Math.floor(position + eps)
    : Math.ceil(position - eps);

  const index = base + dir;

  if (index < 0 || index > steps) return null;

  return index;
}

/* Thời lượng (s) cuộn qua `hops` Section: 1 bước ≈ 0.75 s,
   càng xa càng lâu nhưng có trần. */
export function travelDuration(
  hops,
  { base = 0.45, perHop = 0.3, max = 2.2 } = {}
) {

  return Math.min(max, base + perHop * Math.max(0, hops));
}


/* ---------------------------------------
   Snap
--------------------------------------- */

/*
  Section để snap tới khi cuộn dừng.

  • Mặc định chọn ranh giới GẦN NHẤT, trừ khi nó nằm ngược hướng
    đang cuộn → lấy ranh giới kế tiếp theo hướng cuộn
    (giống snap "directional" của ScrollTrigger).
  • `limit` ({ min, max }, đơn vị Section) chặn không cho đi quá
    xa so với nơi cử chỉ bắt đầu (cảm ứng).
*/
export function snapIndex(
  position,
  direction,
  steps,
  limit = null,
  threshold = 0.001
) {

  let index = Math.round(position);

  const delta = index - position;

  if (
    direction &&
    Math.abs(delta) > threshold &&
    (delta < 0) !== (direction < 0)
  ) {

    index = direction > 0
      ? Math.ceil(position)
      : Math.floor(position);
  }

  index = Math.min(steps, Math.max(0, index));

  if (limit) {

    index = Math.min(limit.max, Math.max(limit.min, index));
  }

  return index;
}


/* ---------------------------------------
   Cảm ứng: giới hạn ±1 Section quanh nơi chạm
--------------------------------------- */

/*
  Chỉ số Section "gốc" khi bắt đầu chạm.
    • đang trong vùng ghim → Section gần nhất;
    • đang ở footer (dưới vùng ghim) → steps + 1.
*/
export function touchBase(position, steps, belowPin) {

  if (belowPin) return steps + 1;

  return Math.min(steps, Math.max(0, Math.round(position)));
}

/* Khoảng Section được phép tới trong một cử chỉ (đơn vị Section). */
export function touchLimit(base, steps) {

  return {

    min: Math.min(steps, Math.max(0, base - 1)),

    max: Math.min(steps, Math.max(0, base + 1))
  };
}

/*
  Vị trí cuộn (px) cần ép về nếu vượt khoảng cho phép,
  hoặc null nếu vẫn hợp lệ.

  Footer luôn tự do: bắt đầu ở Section cuối thì được cuộn xuống
  footer; bắt đầu ở footer thì không được tụt vào Section cuối − 1.

  scrollFor(index) → px của ranh giới Section `index`.
*/
export function clampScroll({ y, base, steps, scrollFor }) {

  const lowIndex = Math.min(steps, Math.max(0, base - 1));

  const min = scrollFor(lowIndex);

  if (y < min - 0.5) return min;

  if (base < steps) {

    const max = scrollFor(base + 1);

    if (y > max + 0.5) return max;
  }

  return null;
}
