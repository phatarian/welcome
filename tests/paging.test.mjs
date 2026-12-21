import test from "node:test";
import assert from "node:assert/strict";

import {
  WHEEL,
  wheelPixels,
  isNewWheelStream,
  stepTarget,
  travelDuration,
  snapIndex,
  touchBase,
  touchLimit,
  clampScroll
} from "../js/transition/paging.js";

const STEPS = 4;

/* ---------- wheel ---------- */

test("wheelPixels: px / dòng / trang", () => {
  assert.equal(wheelPixels(100, 0, 800), 100);
  assert.equal(wheelPixels(3, 1, 800), 48);
  assert.equal(wheelPixels(1, 2, 800), 800);
  assert.equal(wheelPixels(NaN, 0, 800), 0);
});

test("isNewWheelStream: nấc con lăn cách xa = lần cuộn mới", () => {
  const t0 = 1000;
  assert.equal(isNewWheelStream({ now: t0, lastAt: 0, mag: 100, lastMag: 0 }), true);
  assert.equal(isNewWheelStream({ now: t0 + 400, lastAt: t0, mag: 100, lastMag: 100 }), true);
});

test("isNewWheelStream: xoay nhanh liên tục = cùng một lần cuộn", () => {
  let last = 1000;
  for (let i = 1; i <= 12; i++) {
    const now = last + 35;
    assert.equal(
      isNewWheelStream({ now, lastAt: last, mag: 100, lastMag: 100 }),
      false,
      `nấc ${i}`
    );
    last = now;
  }
});

test("isNewWheelStream: quán tính touchpad giảm dần không mở lần cuộn mới", () => {
  const mags = [60, 52, 44, 36, 28, 20, 14, 9, 5, 3, 2, 1];
  let last = 1000;
  let prev = mags[0];
  for (const mag of mags.slice(1)) {
    const now = last + 16;
    assert.equal(isNewWheelStream({ now, lastAt: last, mag, lastMag: prev }), false);
    last = now;
    prev = mag;
  }
});

test("isNewWheelStream: delta tăng vọt (vuốt lại) = lần cuộn mới", () => {
  assert.equal(
    isNewWheelStream({ now: 1050, lastAt: 1034, mag: 80, lastMag: 10 }),
    true
  );
  assert.equal(
    isNewWheelStream({ now: 1050, lastAt: 1034, mag: 20, lastMag: 5 }),
    false, "dưới accelMin thì là nhiễu"
  );
});

/* ---------- stepTarget ---------- */

test("stepTarget: đứng đúng một Section → đúng Section liền kề", () => {
  for (let i = 0; i <= STEPS; i++) {
    assert.equal(stepTarget(i, +1, STEPS), i < STEPS ? i + 1 : null);
    assert.equal(stepTarget(i, -1, STEPS), i > 0 ? i - 1 : null);
  }
});

test("stepTarget: đang lửng lơ → ranh giới kế tiếp THEO HƯỚNG", () => {
  assert.equal(stepTarget(2.4, +1, STEPS), 3);
  assert.equal(stepTarget(2.4, -1, STEPS), 2);
  assert.equal(stepTarget(2.9, +1, STEPS), 3);
  assert.equal(stepTarget(2.1, -1, STEPS), 2);
});

test("stepTarget: sai số số thực quanh ranh giới không tạo bước ma", () => {
  /* Sai số float quanh Section 2: coi như đang đứng ở 2. */
  assert.equal(stepTarget(2.0000001, +1, STEPS), 3);
  assert.equal(stepTarget(1.9999999, +1, STEPS), 3);
  assert.equal(stepTarget(2.0000001, -1, STEPS), 1);
  assert.equal(stepTarget(1.9999999, -1, STEPS), 1);
});

test("stepTarget: hết Section → null (cuộn tự nhiên: footer / đầu trang)", () => {
  assert.equal(stepTarget(0, -1, STEPS), null);
  assert.equal(stepTarget(STEPS, +1, STEPS), null);
});

test("MỘT cử chỉ luôn đi đúng 1 Section, kể cả 30 sự kiện wheel", () => {
  /* Mô phỏng controller: bước chỉ được tạo khi chưa khóa. */
  let position = 0;
  let locked = false;
  let steps = 0;
  let last = 0;
  let prev = 0;
  for (let i = 0; i < 30; i++) {
    const now = 1000 + i * 25;
    if (isNewWheelStream({ now, lastAt: last, mag: 100, lastMag: prev })) locked = false;
    last = now;
    prev = 100;
    if (locked) continue;
    const index = stepTarget(position, +1, STEPS);
    if (index === null) continue;
    locked = true;
    position = index;
    steps++;
  }
  assert.equal(steps, 1);
  assert.equal(position, 1);
});

test("travelDuration: tăng theo số Section, có trần", () => {
  assert.ok(Math.abs(travelDuration(1) - 0.75) < 1e-9);
  assert.ok(travelDuration(4) > travelDuration(1));
  assert.equal(travelDuration(50), 2.2);
  assert.equal(travelDuration(-3), 0.45);
});

/* ---------- snap ---------- */

test("snapIndex: gần nhất, trừ khi nằm ngược hướng cuộn", () => {
  assert.equal(snapIndex(2.3, +1, STEPS), 3);
  assert.equal(snapIndex(2.7, +1, STEPS), 3);
  assert.equal(snapIndex(2.3, -1, STEPS), 2);
  assert.equal(snapIndex(2.7, -1, STEPS), 2);
  assert.equal(snapIndex(2.3, 0, STEPS), 2);
  assert.equal(snapIndex(2.7, 0, STEPS), 3);
});

test("snapIndex: kẹp trong [0, steps] và trong giới hạn cảm ứng", () => {
  assert.equal(snapIndex(-0.2, -1, STEPS), 0);
  assert.equal(snapIndex(4.4, +1, STEPS), 4);
  assert.equal(snapIndex(3.9, +1, STEPS, { min: 1, max: 3 }), 3);
  assert.equal(snapIndex(0.1, -1, STEPS, { min: 1, max: 3 }), 1);
});

/* ---------- cảm ứng ---------- */

test("touchBase / touchLimit", () => {
  assert.equal(touchBase(2.4, STEPS, false), 2);
  assert.equal(touchBase(2.6, STEPS, false), 3);
  assert.equal(touchBase(4, STEPS, true), STEPS + 1);
  assert.deepEqual(touchLimit(2, STEPS), { min: 1, max: 3 });
  assert.deepEqual(touchLimit(0, STEPS), { min: 0, max: 1 });
  assert.deepEqual(touchLimit(4, STEPS), { min: 3, max: 4 });
  assert.deepEqual(touchLimit(5, STEPS), { min: 4, max: 4 });
});

const SEG = 800;
const scrollFor = i => i * SEG;          /* start = 0, end = 3200 */

test("clampScroll: vuốt mạnh từ Section 1 không vượt Section 2", () => {
  assert.equal(clampScroll({ y: 2600, base: 1, steps: STEPS, scrollFor }), 1600);
  assert.equal(clampScroll({ y: 1600, base: 1, steps: STEPS, scrollFor }), null);
  assert.equal(clampScroll({ y: 1000, base: 1, steps: STEPS, scrollFor }), null);
});

test("clampScroll: vuốt mạnh ngược lên không vượt Section liền trước", () => {
  assert.equal(clampScroll({ y: 100, base: 2, steps: STEPS, scrollFor }), 800);
});

test("clampScroll: ở Section cuối được cuộn xuống footer", () => {
  assert.equal(clampScroll({ y: 3600, base: STEPS, steps: STEPS, scrollFor }), null);
  assert.equal(clampScroll({ y: 1000, base: STEPS, steps: STEPS, scrollFor }), 2400);
});

test("clampScroll: bắt đầu từ footer không tụt qua Section cuối", () => {
  assert.equal(clampScroll({ y: 2500, base: STEPS + 1, steps: STEPS, scrollFor }), 3200);
  assert.equal(clampScroll({ y: 3500, base: STEPS + 1, steps: STEPS, scrollFor }), null);
});
