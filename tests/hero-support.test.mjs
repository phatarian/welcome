import test from "node:test";
import assert from "node:assert/strict";

import {
  toCssSize,
  toScale,
  applyHeroTypography,
  FONT_VARS
} from "../js/hero/typography.js";

import {
  FpsMeter,
  formatFps,
  fpsLogEnabled
} from "../js/hero/fps.js";

/* ---------- typography ---------- */

test("toCssSize: số → px, chuỗi CSS hợp lệ giữ nguyên", () => {
  assert.equal(toCssSize(96), "96px");
  assert.equal(toCssSize("96"), "96px");
  assert.equal(toCssSize("6vw"), "6vw");
  assert.equal(toCssSize("clamp(36px, 8vw, 100px)"), "clamp(36px, 8vw, 100px)");
  assert.equal(toCssSize("calc(2rem + 1vw)"), "calc(2rem + 1vw)");
});

test("toCssSize: giá trị không hợp lệ → null (dùng mặc định CSS)", () => {
  for (const bad of [null, undefined, "", "   ", NaN, 0, -5, Infinity, "red;}", "10px; color:red", "url(x)"]) {
    assert.equal(toCssSize(bad), null, String(bad));
  }
});

test("toScale", () => {
  assert.equal(toScale(1.25), 1.25);
  assert.equal(toScale(0), 1);
  assert.equal(toScale(-2), 1);
  assert.equal(toScale(undefined), 1);
});

const fakeElement = () => {
  const props = new Map();
  return {
    props,
    style: {
      setProperty: (k, v) => props.set(k, v),
      removeProperty: k => props.delete(k)
    }
  };
};

test("applyHeroTypography: ghi biến hợp lệ, gỡ biến không hợp lệ", () => {
  const el = fakeElement();
  el.props.set(FONT_VARS.subtitleSize, "stale");

  const applied = applyHeroTypography(el, {
    scale: 1.1,
    titleSize: 90,
    titleSizeMobile: "clamp(27px, 9.5vw, 65px)",
    eyebrowSize: 10,
    eyebrowSizeMobile: null,
    subtitleSize: "bad;value",
    subtitleSizeMobile: 9
  });

  assert.equal(el.props.get("--hero-font-scale"), "1.1");
  assert.equal(el.props.get("--hero-title-size"), "90px");
  assert.equal(el.props.get("--hero-title-size-mobile"), "clamp(27px, 9.5vw, 65px)");
  assert.equal(el.props.get("--hero-eyebrow-size"), "10px");
  assert.equal(el.props.has("--hero-eyebrow-size-mobile"), false);
  assert.equal(el.props.has("--hero-subtitle-size"), false, "giá trị rác bị gỡ");
  assert.equal(el.props.get("--hero-subtitle-size-mobile"), "9px");
  assert.equal(applied["--hero-title-size"], "90px");
});

test("applyHeroTypography: không có element / config thì không lỗi", () => {
  assert.deepEqual(applyHeroTypography(null, {}), {});
  assert.deepEqual(applyHeroTypography(fakeElement(), null), {});
});

/* ---------- FPS ---------- */

const runFrames = (meter, { fromMs, frames, stepMs }) => {
  const reports = [];
  let t = fromMs;
  for (let i = 0; i < frames; i++) {
    t += stepMs;
    const r = meter.tick(t);
    if (r) reports.push(r);
  }
  return { reports, t };
};

test("FpsMeter: 60 fps ổn định → báo ≈ 60 mỗi giây", () => {
  const meter = new FpsMeter({ intervalMs: 1000 });
  const { reports } = runFrames(meter, { fromMs: 1000, frames: 190, stepMs: 1000 / 60 });
  assert.ok(reports.length >= 2 && reports.length <= 3);
  for (const r of reports) {
    assert.ok(Math.abs(r.fps - 60) < 1.5, `fps ${r.fps}`);
    assert.ok(Math.abs(r.avgMs - 16.67) < 0.5);
  }
});

test("FpsMeter: ghi nhận khung hình chậm nhất", () => {
  const meter = new FpsMeter({ intervalMs: 1000 });
  let t = 1000;
  let report = null;
  for (let i = 0; i < 80 && !report; i++) {
    t += i === 10 ? 90 : 16;
    report = meter.tick(t);
  }
  assert.ok(report);
  assert.equal(Math.round(report.worstMs), 90);
});

test("FpsMeter: khoảng nghỉ dài (tab ẩn / cảnh tĩnh) không tạo FPS thấp giả", () => {
  const meter = new FpsMeter({ intervalMs: 1000, gapMs: 500 });
  runFrames(meter, { fromMs: 1000, frames: 30, stepMs: 16 });
  assert.equal(meter.tick(30_000), null, "khung đầu sau khoảng nghỉ chỉ khởi động lại");
  const { reports } = runFrames(meter, { fromMs: 30_000, frames: 70, stepMs: 16 });
  assert.ok(reports.length >= 1);
  assert.ok(reports[0].fps > 55, `fps ${reports[0].fps}`);
});

test("formatFps: dưới 90% mục tiêu → warn", () => {
  const ok = formatFps({ fps: 59.8, avgMs: 16.7, worstMs: 20 }, { target: 60, extra: "1920×1080px @1.50x" });
  assert.equal(ok.level, "log");
  assert.match(ok.text, /FPS 59\.8 · avg 16\.7 ms · worst 20\.0 ms · 1920×1080px @1\.50x$/);

  const low = formatFps({ fps: 31, avgMs: 32, worstMs: 80 }, { target: 60 });
  assert.equal(low.level, "warn");
  assert.match(low.text, /below target 60/);
});

test("fpsLogEnabled: URL ghi đè config", () => {
  assert.equal(fpsLogEnabled(true, ""), true);
  assert.equal(fpsLogEnabled(false, ""), false);
  assert.equal(fpsLogEnabled(true, "?fps=off"), false);
  assert.equal(fpsLogEnabled(false, "?a=1&fps=on"), true);
  assert.equal(fpsLogEnabled(true, "?fps=0"), false);
});
