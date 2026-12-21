/* =========================================
   PHATARIAN — hero/inertia.js

   Vật lý quán tính khi xoay logo bằng chuột/cảm ứng.
   Module thuần (không DOM, không THREE) → test được
   bằng Node. Tham số: INERTIA trong config.js.

   state = {
     yaw, pitch               góc MỤC TIÊU (tay kéo đặt)
     shownYaw, shownPitch     góc HIỂN THỊ (đuổi theo mục tiêu)
     shownVelYaw/Pitch        vận tốc của lò xo
     spinYaw, spinPitch       đà quay sau khi thả (rad/s)
   }

   Mỗi khung hình:
     1. MOMENTUM  đà quay đẩy góc mục tiêu đi tiếp, tắt
                  dần theo ma sát (chỉ khi không kéo)
     2. SPRING    góc hiển thị đuổi theo mục tiêu bằng lò xo
                  giảm chấn:  a = k·(target − shown) − c·v
========================================= */

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/* Bước con cố định 1/120 s: ổn định khi khung hình dài. */
const SUBSTEP = 1 / 120;

export function advanceInertia(
  state,
  dt,
  config,
  { dragging = false, pitchLimit = Infinity } = {}
) {

  /* Khung hình đầu của một chuỗi: dt = 0 → dùng 1/60. */

  const step = Math.min(dt || 1 / 60, 0.05);

  /* 1. MOMENTUM */

  if (!dragging) {

    const decay = Math.exp(-config.friction * step);

    /*
      Tích phân CHÍNH XÁC của v(t) = v0·e^(−f·t) trong một
      khung hình:  Δθ = v0·(1 − e^(−f·dt)) / f
      → quãng đường tổng = v0 / f, không phụ thuộc fps.
    */

    const travel = (1 - decay) / config.friction;

    state.yaw += state.spinYaw * travel;

    state.pitch = clamp(
      state.pitch + state.spinPitch * travel,
      -pitchLimit,
      pitchLimit
    );

    /* Chạm biên pitch: mất đà theo trục đó. */

    if (Math.abs(state.pitch) >= pitchLimit - 1e-6) {

      state.spinPitch = 0;
    }

    state.spinYaw *= decay;
    state.spinPitch *= decay;

    if (Math.abs(state.spinYaw) < config.restSpeed) {

      state.spinYaw = 0;
    }

    if (Math.abs(state.spinPitch) < config.restSpeed) {

      state.spinPitch = 0;
    }
  }

  /* 2. SPRING */

  const k = config.stiffness;

  const c = 2 * config.damping * Math.sqrt(k);

  const substeps = Math.max(1, Math.ceil(step / SUBSTEP));

  const h = step / substeps;

  for (let i = 0; i < substeps; i++) {

    state.shownVelYaw +=
      (k * (state.yaw - state.shownYaw) -
        c * state.shownVelYaw) * h;

    state.shownVelPitch +=
      (k * (state.pitch - state.shownPitch) -
        c * state.shownVelPitch) * h;

    state.shownYaw += state.shownVelYaw * h;

    state.shownPitch += state.shownVelPitch * h;
  }

  /* Đã yên: chốt đúng góc mục tiêu, tránh rung vô hạn. */

  if (
    Math.abs(state.yaw - state.shownYaw) < config.restAngle &&
    Math.abs(state.shownVelYaw) < config.restSpeed
  ) {

    state.shownYaw = state.yaw;

    state.shownVelYaw = 0;
  }

  if (
    Math.abs(state.pitch - state.shownPitch) < config.restAngle &&
    Math.abs(state.shownVelPitch) < config.restSpeed
  ) {

    state.shownPitch = state.pitch;

    state.shownVelPitch = 0;
  }

  return state;
}

/* Còn chuyển động cần vẽ tiếp? */
export function isInertiaActive(state) {

  return (
    state.shownYaw !== state.yaw ||
    state.shownPitch !== state.pitch ||
    state.shownVelYaw !== 0 ||
    state.shownVelPitch !== 0 ||
    state.spinYaw !== 0 ||
    state.spinPitch !== 0
  );
}

/*
  Làm mượt vận tốc kéo (EMA) từ một sự kiện pointermove.
  delta: góc thay đổi (rad); dtSeconds: thời gian từ sự kiện trước.
*/
export function smoothDragVelocity(
  previous,
  delta,
  dtSeconds,
  mix = 0.35
) {

  const dt = Math.max(dtSeconds, 0.004);

  return previous + (delta / dt - previous) * mix;
}

/* Đà quay lúc thả tay: 0 nếu người dùng đã dừng trước khi thả. */
export function releaseSpin(
  dragVelocity,
  heldMs,
  config
) {

  if (!config.enabled || heldMs > config.holdMs) return 0;

  return clamp(
    dragVelocity * config.releaseGain,
    -config.maxSpin,
    config.maxSpin
  );
}
