/* =========================================
   PHATARIAN — hero/fps.js

   Đo FPS thực của vòng render Hero và báo cáo định kỳ.

   • tick(now) gọi mỗi khung hình ĐƯỢC render (now = timestamp
     của requestAnimationFrame, ms). Hết chu kỳ → trả báo cáo,
     chưa hết → null.
   • Khoảng nghỉ dài (tab ẩn, Hero ngoài màn hình, vòng lặp
     dừng vì cảnh tĩnh…) KHÔNG phải khung hình chậm: chu kỳ đo
     được khởi động lại, không tạo FPS thấp giả.

   Thuần (không đụng DOM / console) → kiểm thử bằng Node.
========================================= */

export class FpsMeter {

  /*
    intervalMs   chu kỳ báo cáo
    gapMs        khoảng giữa hai khung hình lớn hơn mức này
                 = vòng lặp đã nghỉ → đo lại từ đầu
  */
  constructor({ intervalMs = 1000, gapMs = 500 } = {}) {

    this.intervalMs = Math.max(100, intervalMs);

    this.gapMs = gapMs;

    this.reset();
  }

  reset() {

    this.start = 0;

    this.last = 0;

    this.frames = 0;

    this.worst = 0;
  }

  tick(now) {

    if (!this.last || now - this.last > this.gapMs) {

      this.reset();

      this.start = now;

      this.last = now;

      return null;
    }

    const delta = now - this.last;

    this.last = now;

    this.frames++;

    if (delta > this.worst) this.worst = delta;

    const elapsed = now - this.start;

    if (elapsed < this.intervalMs || this.frames < 2) return null;

    const report = {

      fps: (this.frames * 1000) / elapsed,

      avgMs: elapsed / this.frames,

      worstMs: this.worst,

      frames: this.frames
    };

    this.start = now;

    this.frames = 0;

    this.worst = 0;

    return report;
  }
}

/* Dòng console cho một báo cáo. `extra` = chuỗi ngữ cảnh (độ phân giải…). */

export function formatFps(report, { target = 60, extra = "" } = {}) {

  const below = report.fps < target * 0.9;

  return {

    level: below ? "warn" : "log",

    text:
      `[Hero] FPS ${report.fps.toFixed(1)} · ` +
      `avg ${report.avgMs.toFixed(1)} ms · ` +
      `worst ${report.worstMs.toFixed(1)} ms` +
      (extra ? ` · ${extra}` : "") +
      (below ? ` · below target ${target}` : "")
  };
}

/* Cho phép ghi đè bằng URL: ?fps=off | ?fps=on. */

export function fpsLogEnabled(defaultValue, search = "") {

  const match = /[?&]fps=(on|off|0|1|true|false)\b/i.exec(search);

  if (!match) return Boolean(defaultValue);

  return /^(on|1|true)$/i.test(match[1]);
}
