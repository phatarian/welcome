import test from "node:test";
import assert from "node:assert/strict";

import {
  advanceInertia,
  isInertiaActive,
  smoothDragVelocity,
  releaseSpin
} from "../js/hero/inertia.js";

/* Giá trị mặc định của INERTIA trong config.js (khai báo lại để test
   không import config.js, vốn dùng location). */
const CFG = {
  enabled: true, stiffness: 26, damping: 0.72, friction: 1.5,
  releaseGain: 0.85, maxSpin: 6, holdMs: 90,
  restAngle: 0.0004, restSpeed: 0.002
};

const fresh = (patch = {}) => ({
  yaw: 0, pitch: 0, shownYaw: 0, shownPitch: 0,
  shownVelYaw: 0, shownVelPitch: 0, spinYaw: 0, spinPitch: 0,
  ...patch
});

const run = (state, seconds, fps = 60, opts = {}, cfg = CFG) => {
  const dt = 1 / fps;
  const trace = [];
  for (let t = 0; t < seconds; t += dt) {
    advanceInertia(state, dt, cfg, opts);
    trace.push({ t: t + dt, ...state });
  }
  return trace;
};

test("lò xo: hội tụ đúng góc mục tiêu và dừng hẳn", () => {
  const s = fresh({ yaw: 1.2, pitch: 0.3 });
  run(s, 6);
  assert.equal(s.shownYaw, 1.2);
  assert.equal(s.shownPitch, 0.3);
  assert.equal(isInertiaActive(s), false);
});

test("lò xo: hơi vượt (cảm giác vật nặng) nhưng không dao động mạnh", () => {
  const s = fresh({ yaw: 1 });
  const trace = run(s, 3);
  const peak = Math.max(...trace.map(p => p.shownYaw));
  // ζ = 0.72 → vượt lý thuyết ≈ 3.8%
  assert.ok(peak > 1.01 && peak < 1.08, `overshoot ${(peak - 1) * 100}%`);
  const crossings = trace.filter((p, i) =>
    i && (trace[i - 1].shownYaw - 1) * (p.shownYaw - 1) < 0).length;
  assert.ok(crossings <= 3, `crossings ${crossings}`);
});

test("nặng hơn rõ rệt so với nội suy mũ cũ (e^-15t)", () => {
  const settle = (fn) => {
    let t = 0, x = 0;
    while (Math.abs(1 - x) > 0.02 && t < 10) { x = fn(t); t += 1 / 240; }
    return t;
  };
  const old = settle(t => 1 - Math.exp(-15 * t));
  const s = fresh({ yaw: 1 });
  const trace = run(s, 5, 240);
  const neu = trace.find((p, i) =>
    trace.slice(i).every(q => Math.abs(1 - q.shownYaw) <= 0.02))?.t;
  assert.ok(neu > old * 2.5, `mới ${neu.toFixed(2)}s vs cũ ${old.toFixed(2)}s`);
  // thời gian phản hồi 63%
  const t63 = trace.find(p => p.shownYaw >= 0.63).t;
  assert.ok(t63 > 0.12, `t63 = ${t63}`);
});

test("momentum: quãng đường = v / friction, rồi dừng", () => {
  const s = fresh({ spinYaw: 5 });
  run(s, 12, 60);
  assert.ok(Math.abs(s.yaw - 5 / CFG.friction) < 0.06, `yaw = ${s.yaw}`);
  assert.equal(s.spinYaw, 0);
  assert.equal(s.shownYaw, s.yaw);
  assert.equal(isInertiaActive(s), false);
});

test("momentum: nửa vận tốc sau ln2 / friction", () => {
  const s = fresh({ spinYaw: 4 });
  const half = Math.log(2) / CFG.friction;
  run(s, half, 120);
  assert.ok(Math.abs(s.spinYaw - 2) < 0.05, `spin = ${s.spinYaw}`);
});

test("độc lập tốc độ khung hình (30 / 60 / 144 fps)", () => {
  const finals = [30, 60, 144].map(fps => {
    const s = fresh({ spinYaw: 5, yaw: 0.4 });
    run(s, 10, fps);
    return s.shownYaw;
  });
  for (const f of finals) {
    assert.ok(Math.abs(f - finals[1]) < 0.03, JSON.stringify(finals));
  }
});

test("khung hình dài (dt = 0.05 bị kẹp) vẫn ổn định, không nổ số", () => {
  const s = fresh({ yaw: 2 });
  run(s, 6, 8);   // 8 fps → dt 0.125 → kẹp 0.05
  assert.ok(Number.isFinite(s.shownYaw));
  assert.ok(Math.abs(s.shownYaw) < 3);
});

test("đang kéo: đà quay không đẩy góc mục tiêu", () => {
  const s = fresh({ spinYaw: 5 });
  run(s, 1, 60, { dragging: true });
  assert.equal(s.yaw, 0);
  assert.equal(s.spinYaw, 5);
});

test("pitch bị kẹp ở biên và mất đà theo trục đó", () => {
  const s = fresh({ spinPitch: 6 });
  run(s, 3, 60, { pitchLimit: 0.48 });
  assert.ok(s.pitch <= 0.48 + 1e-9);
  assert.equal(s.spinPitch, 0);
  assert.ok(Math.abs(s.shownPitch - 0.48) < 1e-3);
});

test("releaseSpin: giữ đà, kẹp maxSpin, mất đà khi giữ yên / tắt", () => {
  assert.equal(releaseSpin(4, 20, CFG), 4 * 0.85);
  assert.equal(releaseSpin(100, 20, CFG), CFG.maxSpin);
  assert.equal(releaseSpin(-100, 20, CFG), -CFG.maxSpin);
  assert.equal(releaseSpin(4, 400, CFG), 0);
  assert.equal(releaseSpin(4, 20, { ...CFG, enabled: false }), 0);
});

test("smoothDragVelocity hội tụ về vận tốc thật", () => {
  let v = 0;
  for (let i = 0; i < 30; i++) v = smoothDragVelocity(v, 0.09, 0.016);
  assert.ok(Math.abs(v - 0.09 / 0.016) < 0.1, `v = ${v}`);
});

test("trạng thái nghỉ: không còn chuyển động → isInertiaActive = false", () => {
  assert.equal(isInertiaActive(fresh()), false);
  assert.equal(isInertiaActive(fresh({ spinYaw: 0.5 })), true);
  assert.equal(isInertiaActive(fresh({ yaw: 0.1 })), true);
});
