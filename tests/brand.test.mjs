import test from "node:test";
import assert from "node:assert/strict";

import { hasVisiblePixels, BRAND } from "../js/features/brand.js";

/* Canvas giả: chỉ cần getContext().getImageData(). */
const fakeCanvas = (alphas, width = 8, height = 8) => ({
  width,
  height,
  getContext: () => ({
    getImageData: () => {
      const data = new Uint8ClampedArray(width * height * 4);
      alphas.forEach((a, i) => { data[i * 4 + 3] = a; });
      return { data };
    }
  })
});

test("hasVisiblePixels: khung trong suốt hoàn toàn → false", () => {
  assert.equal(hasVisiblePixels(fakeCanvas([])), false);
});

test("hasVisiblePixels: đủ pixel có alpha → true", () => {
  const alphas = new Array(BRAND.minVisiblePixels + 5).fill(255);
  assert.equal(hasVisiblePixels(fakeCanvas(alphas)), true);
});

test("hasVisiblePixels: vài pixel nhiễu / alpha quá thấp → false", () => {
  assert.equal(hasVisiblePixels(fakeCanvas([255, 255, 255])), false);
  assert.equal(hasVisiblePixels(fakeCanvas(new Array(60).fill(8))), false);
});
