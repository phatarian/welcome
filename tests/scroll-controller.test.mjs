/* Mô phỏng ScrollController với window / gsap / ScrollTrigger giả:
   kiểm tra luồng xử lý wheel, cảm ứng và điều hướng header. */

import test from "node:test";
import assert from "node:assert/strict";

/* ---------- môi trường giả ---------- */

let clock = 0;

const listeners = new Map();

const win = {
  scrollY: 0,
  innerHeight: 800,
  innerWidth: 1280,
  addEventListener(type, fn) {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
  },
  removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
  scrollTo(a, b) {
    this.scrollY = typeof a === "object" ? a.top : b;
  }
};

class FakeElement {
  constructor(props = {}) {
    Object.assign(this, {
      scrollHeight: 0, clientHeight: 0, scrollTop: 0,
      overflowY: "visible", parentElement: null
    }, props);
  }
  closest() { return null; }
}

globalThis.window = win;
globalThis.Element = FakeElement;
globalThis.document = { body: { classList: { contains: () => false } } };
globalThis.getComputedStyle = el => ({ overflowY: el.overflowY });
Object.defineProperty(globalThis, "performance", {
  value: { now: () => clock }, configurable: true, writable: true
});

const fire = (type, event = {}) => {
  for (const fn of listeners.get(type) ?? []) fn(event);
};

const wheelEvent = (deltaY, extra = {}) => ({
  deltaY, deltaX: 0, deltaMode: 0, ctrlKey: false,
  defaultPrevented: false,
  target: new FakeElement(),
  preventDefault() { this.defaultPrevented = true; },
  ...extra
});

const { ScrollController } = await import(
  "../js/transition/ScrollController.js"
);

/* 5 Section, mỗi Section 800px → start 0, end 3200 */

function setup() {

  listeners.clear();
  win.scrollY = 0;
  clock = 10_000;

  const tweens = [];

  const gsap = {
    to(state, vars) {
      const tween = {
        state, vars, killed: false, finished: false,
        kill() { this.killed = true; }
      };
      tweens.push(tween);
      return tween;
    }
  };

  const finish = tween => {
    tween.state.y = tween.vars.y;
    tween.vars.onUpdate();
    tween.vars.onComplete();
    tween.finished = true;
  };

  let triggerVars = null;

  const ScrollTrigger = {
    create(vars) {
      triggerVars = vars;
      return { start: 0, end: 3200 };
    },
    getById: () => null
  };

  const stage = new FakeElement({ offsetHeight: 800 });

  const controller = new ScrollController({
    gsap,
    ScrollTrigger,
    stage,
    header: { getBoundingClientRect: () => ({ height: 76 }) },
    timeline: {},
    count: 5,
    options: {
      scrub: 0.8,
      snapDuration: { min: 0.25, max: 0.7 },
      scrollPerTransition: 1,
      ease: "power2.inOut"
    }
  }).create();

  return { controller, tweens, finish, stage, getTriggerVars: () => triggerVars };
}

/* ---------- Desktop: 1 cử chỉ = 1 Section ---------- */

test("wheel: 30 sự kiện liên tiếp → đúng MỘT tween tới Section kế tiếp", () => {

  const { tweens } = setup();

  const events = [];

  for (let i = 0; i < 30; i++) {

    clock += 25;

    const e = wheelEvent(100);

    fire("wheel", e);

    events.push(e);
  }

  assert.equal(tweens.length, 1);

  assert.equal(tweens[0].vars.y, 800);

  assert.equal(tweens[0].vars.ease, "power2.inOut");

  assert.ok(Math.abs(tweens[0].vars.duration - 0.75) < 1e-9);

  assert.ok(events.every(e => e.defaultPrevented),
    "wheel trong vùng pin phải bị chặn mặc định");
});

test("wheel: tween chạy xong, đuôi quán tính vẫn không tạo bước thứ hai", () => {

  const { tweens, finish } = setup();

  clock += 30;
  fire("wheel", wheelEvent(100));

  finish(tweens[0]);

  /* Quán tính: vẫn dồn dập, mỗi 20ms. */
  for (let i = 0; i < 10; i++) {
    clock += 20;
    fire("wheel", wheelEvent(30 - i));
  }

  assert.equal(tweens.length, 1);

  assert.equal(win.scrollY, 800);
});

test("wheel: cử chỉ MỚI sau khoảng lặng → bước tiếp theo", () => {

  const { tweens, finish } = setup();

  clock += 30;
  fire("wheel", wheelEvent(100));
  finish(tweens[0]);

  clock += 400;
  fire("wheel", wheelEvent(100));

  assert.equal(tweens.length, 2);
  assert.equal(tweens[1].vars.y, 1600);

  finish(tweens[1]);

  clock += 400;
  fire("wheel", wheelEvent(-100));

  assert.equal(tweens[2].vars.y, 800, "cuộn ngược về Section liền trước");
});

test("wheel: Hero + cuộn lên, Section cuối + cuộn xuống → để trình duyệt cuộn", () => {

  const { tweens } = setup();

  clock += 30;
  const up = wheelEvent(-100);
  fire("wheel", up);
  assert.equal(up.defaultPrevented, false);

  win.scrollY = 3200;
  clock += 400;
  const down = wheelEvent(100);
  fire("wheel", down);
  assert.equal(down.defaultPrevented, false);

  assert.equal(tweens.length, 0);
});

test("wheel: cuộn ngang / zoom (ctrl) / hộp thoại không chuyển Section", () => {

  const { tweens } = setup();

  clock += 30;
  const horizontal = wheelEvent(10, { deltaX: 90 });
  fire("wheel", horizontal);
  assert.equal(horizontal.defaultPrevented, false);

  clock += 400;
  const zoom = wheelEvent(100, { ctrlKey: true });
  fire("wheel", zoom);
  assert.equal(zoom.defaultPrevented, false);

  clock += 400;
  const inDialog = wheelEvent(100, {
    target: Object.assign(new FakeElement(), { closest: () => ({}) })
  });
  fire("wheel", inDialog);
  assert.equal(inDialog.defaultPrevented, false);

  assert.equal(tweens.length, 0);
});

test("wheel: nội dung bên trong Section còn cuộn được → cuộn nội dung, hết mép mới chuyển", () => {

  const { tweens } = setup();

  const section = new FakeElement({
    scrollHeight: 1500, clientHeight: 800, scrollTop: 100, overflowY: "auto"
  });

  const inner = new FakeElement({ parentElement: section });

  clock += 30;
  const mid = wheelEvent(100, { target: inner });
  fire("wheel", mid);
  assert.equal(mid.defaultPrevented, false, "còn chỗ cuộn → để native");
  assert.equal(tweens.length, 0);

  /* Quán tính chạm mép dưới: vẫn thuộc lần cuộn nội dung → không chuyển. */
  section.scrollTop = 700;
  clock += 20;
  const tail = wheelEvent(60, { target: inner });
  fire("wheel", tail);
  assert.equal(tweens.length, 0, "đuôi quán tính không được chuyển Section");

  /* Cử chỉ MỚI khi đã ở mép → chuyển Section. */
  clock += 400;
  fire("wheel", wheelEvent(100, { target: inner }));
  assert.equal(tweens.length, 1);
  assert.equal(tweens[0].vars.y, 800);
});

test("wheel: từ footer cuộn lên không tụt qua Section cuối", () => {

  const { tweens } = setup();

  win.scrollY = 3200 + 500;
  clock += 30;
  const inside = wheelEvent(-100);
  fire("wheel", inside);
  assert.equal(inside.defaultPrevented, false, "còn trong footer → native");

  win.scrollY = 3200 + 40;
  clock += 400;
  const crossing = wheelEvent(-100);
  fire("wheel", crossing);
  assert.equal(crossing.defaultPrevented, true);
  assert.equal(win.scrollY, 3200, "dừng đúng tại Section cuối");

  /* Đuôi cùng cử chỉ không kéo thêm một bước. */
  clock += 20;
  fire("wheel", wheelEvent(-50));
  assert.equal(tweens.length, 0);
});

/* ---------- Header: một tween liên tục ---------- */

test("header: nhảy từ Hero tới Section cuối = MỘT tween, easing ở toàn quãng", () => {

  const { controller, tweens } = setup();

  controller.goTo(4);

  assert.equal(tweens.length, 1);

  assert.equal(tweens[0].vars.y, 3200);

  assert.equal(tweens[0].vars.ease, "power2.inOut");

  assert.ok(tweens[0].vars.duration > 1.5 && tweens[0].vars.duration <= 2.2);

});

test("header: snap không cạnh tranh với tween đang chạy", () => {

  const { controller, getTriggerVars } = setup();

  controller.goTo(4);

  win.scrollY = 1234;

  const { snap } = getTriggerVars();

  const progress = 1234 / 3200;

  assert.equal(snap.snapTo(progress, { direction: 1 }), progress);
});

test("header: người dùng cuộn wheel giữa chừng → giành lại quyền điều khiển", () => {

  const { controller, tweens } = setup();

  controller.goTo(4);

  win.scrollY = 1000;     /* đang bay, lửng lơ giữa Section 1 và 2 */

  clock += 30;
  fire("wheel", wheelEvent(100));

  assert.equal(tweens[0].killed, true);

  assert.equal(tweens.length, 2);

  assert.equal(tweens[1].vars.y, 1600, "Section kế tiếp theo hướng cuộn");
});

/* ---------- snap dự phòng ---------- */

test("snap dự phòng: directional + về ranh giới", () => {

  const { getTriggerVars } = setup();

  const { snap } = getTriggerVars();

  /* 40% của Section 0 → cuộn xuống → Section 1 */
  assert.equal(snap.snapTo(0.4 / 4, { direction: 1 }) * 4, 1);

  /* Cuộn lên từ 2.3 → Section 2 */
  assert.ok(Math.abs(snap.snapTo(2.3 / 4, { direction: -1 }) * 4 - 2) < 1e-9);
});

/* ---------- Cảm ứng: kẹp ±1 Section ---------- */

test("cảm ứng: vuốt mạnh từ Section 1 bị chặn tại Section 2", () => {

  const { getTriggerVars } = setup();

  win.scrollY = 800;                 /* Section 1 */

  fire("touchstart", {});

  win.scrollY = 2600;                /* quán tính vọt tới giữa Section 3 */

  fire("scroll", {});

  assert.equal(win.scrollY, 1600);

  /* Snap dự phòng cũng bị giới hạn. */
  const { snap } = getTriggerVars();

  assert.equal(snap.snapTo(0.9, { direction: 1 }) * 4, 2);
});

test("cảm ứng: vuốt ngược lên cũng chỉ một Section", () => {

  setup();

  win.scrollY = 2400;                /* Section 3 */

  fire("touchstart", {});

  win.scrollY = 100;

  fire("scroll", {});

  assert.equal(win.scrollY, 1600);
});

test("cảm ứng: ở Section cuối vẫn cuộn xuống footer được", () => {

  setup();

  win.scrollY = 3200;

  fire("touchstart", {});

  win.scrollY = 3700;

  fire("scroll", {});

  assert.equal(win.scrollY, 3700);
});

test("cảm ứng: không chạm thì không kẹp (thanh cuộn / bàn phím do snap xử lý)", () => {

  setup();

  win.scrollY = 3000;

  fire("scroll", {});

  assert.equal(win.scrollY, 3000);
});
