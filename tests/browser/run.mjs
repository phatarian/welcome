/* =========================================
   PHATARIAN — tests/browser/run.mjs

   Test trình duyệt thật (Chromium headless) cho
   Transition Engine + tích hợp Lighting.

   Chạy:
     npm i puppeteer-core @sparticuz/chromium gsap three@0.178.0
     PHATARIAN_ASSETS=/đường/dẫn/chứa/thư-mục/asset \
       node tests/browser/run.mjs

   • Mọi request CDN (jsdelivr) được trả từ node_modules
     → chạy được khi không có Internet.
   • raw.githubusercontent.com → đọc từ PHATARIAN_ASSETS
     (nếu không đặt: 404 → Hero dùng fallback tĩnh).
   • Kết quả ghi ra tests/.generated/browser-results.json
========================================= */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PNG } from "pngjs";

import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../.."
);

const NODE_MODULES = path.join(ROOT, "node_modules");

const ASSETS = process.env.PHATARIAN_ASSETS || "";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".glb": "model/gltf-binary",
  ".hdr": "application/octet-stream",
  ".exr": "application/octet-stream",
  ".webp": "image/webp",
  ".webm": "video/webm",
  ".ttf": "font/ttf",
  ".png": "image/png",
  ".wasm": "application/wasm"
};

const sleep = ms => new Promise(r => setTimeout(r, ms));


/* ---------------------------------------
   Static server (chặn node_modules)
--------------------------------------- */

function serve({ lighting404 = false } = {}) {

  const server = http.createServer((req, res) => {

    const url = new URL(req.url, "http://localhost");

    let file = decodeURIComponent(url.pathname);

    if (file.endsWith("/")) file += "index.html";

    if (lighting404 && file.endsWith("hero_lighting.json")) {

      res.writeHead(404).end("not found");

      return;
    }

    const full = path.join(ROOT, file);

    if (
      !full.startsWith(ROOT) ||
      full.startsWith(NODE_MODULES) ||
      !fs.existsSync(full) ||
      fs.statSync(full).isDirectory()
    ) {
      res.writeHead(404).end("not found");

      return;
    }

    res.writeHead(200, {
      "content-type":
        MIME[path.extname(full)] || "application/octet-stream",
      "cache-control": "no-store"
    });

    fs.createReadStream(full).pipe(res);
  });

  return new Promise(resolve =>
    server.listen(0, "127.0.0.1", () =>
      resolve({
        server,
        origin: `http://127.0.0.1:${server.address().port}`
      })
    )
  );
}


/* ---------------------------------------
   Offline CDN / GitHub interception
--------------------------------------- */

async function intercept(page, { lighting404 = false, assets = false } = {}) {

  await page.setRequestInterception(true);

  page.on("request", request => {

    const url = new URL(request.url());

    const respondFile = (file, type) => {

      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {

        return request.respond({ status: 404, body: "not found" });
      }

      request.respond({
        status: 200,
        headers: {
          "access-control-allow-origin": "*",
          "content-type":
            type || MIME[path.extname(file)] ||
            "application/octet-stream"
        },
        body: fs.readFileSync(file)
      });
    };

    if (url.hostname === "cdn.jsdelivr.net") {

      let match = url.pathname.match(/^\/npm\/(gsap|three)@[^/]+\/(.*)$/);

      if (match) {

        return respondFile(
          path.join(NODE_MODULES, match[1], match[2])
        );
      }

      return request.respond({ status: 404, body: "not found" });
    }

    if (url.hostname === "raw.githubusercontent.com") {

      if (lighting404 && url.pathname.endsWith("hero_lighting.json")) {

        return request.respond({ status: 404, body: "not found" });
      }

      const rel = url.pathname.replace(
        /^\/phatarian\/welcome\/main\//,
        ""
      );

      if (!ASSETS || !assets) {

        return request.respond({ status: 404, body: "not found" });
      }

      return respondFile(path.join(ASSETS, rel));
    }

    if (url.hostname === "api.github.com") {

      const dir = path.join(ASSETS || "/nonexistent", "asset/models/logo");

      if (!ASSETS || !assets || !fs.existsSync(dir)) {

        return request.respond({ status: 404, body: "{}" });
      }

      const list = fs.readdirSync(dir).map(name => ({
        name,
        type: "file",
        path: `asset/models/logo/${name}`,
        download_url:
          "https://raw.githubusercontent.com/phatarian/welcome/main/" +
          `asset/models/logo/${name}`
      }));

      return request.respond({
        status: 200,
        headers: { "access-control-allow-origin": "*" },
        contentType: "application/json",
        body: JSON.stringify(list)
      });
    }

    if (url.hostname === "127.0.0.1") {

      if (lighting404 && url.pathname.endsWith("hero_lighting.json")) {

        return request.respond({ status: 404, body: "not found" });
      }

      return request.continue();
    }

    request.respond({ status: 404, body: "blocked in test" });
  });
}


/* ---------------------------------------
   Reporting
--------------------------------------- */

const results = [];

function check(group, name, ok, detail = "") {

  results.push({ group, name, ok: !!ok, detail: String(detail) });

  console.log(
    `${ok ? "  ✔" : "  ✘"} ${name}` +
    (detail && !ok ? `  → ${detail}` : "")
  );
}

const approx = (a, b, eps) => Math.abs(a - b) <= eps;


/* ---------------------------------------
   Page helpers
--------------------------------------- */

async function openPage(browser, origin, {

  viewport = { width: 1280, height: 800 },

  reducedMotion = false,

  hash = "",

  lighting404 = false,

  mobile = false,

  assets = false

} = {}) {

  const context = await browser.createBrowserContext();

  const page = await context.newPage();

  const logs = [];

  const errors = [];

  page.on("console", message => logs.push({
    type: message.type(),
    text: message.text()
  }));

  page.on("pageerror", error => errors.push(String(error)));

  await page.setViewport({
    ...viewport,
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: 1
  });

  if (reducedMotion) {

    await page.emulateMediaFeatures([{
      name: "prefers-reduced-motion",
      value: "reduce"
    }]);
  }

  await intercept(page, { lighting404, assets });

  await page.goto(`${origin}/index.html?debug&lookdev${hash}`, {
    waitUntil: "domcontentloaded"
  });

  await page.waitForFunction(
    () => document.documentElement.dataset.transition,
    { timeout: 20000 }
  );

  await sleep(500);

  return { page, context, logs, errors };
}

/* Trạng thái từng Section. */
const sectionState = page => page.evaluate(() => {

  const info = {};

  for (const el of document.querySelectorAll("#stage > section")) {

    const style = getComputedStyle(el);

    info[el.id] = {
      state: el.dataset.state ?? null,
      display: style.display,
      opacity: Number(style.opacity),
      transform: style.transform,
      filter: style.filter,
      zIndex: style.zIndex,
      pointerEvents: style.pointerEvents,
      inert: el.hasAttribute("inert"),
      overflowY: style.overflowY,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
      inlineStyle: el.getAttribute("style")
    };
  }

  return info;
});

/* Tách scale / translateZ khỏi matrix3d. */
function parseMatrix(transform) {

  if (!transform || transform === "none") {

    return { scale: 1, z: 0, ty: 0, rotX: 0, identity: true };
  }

  const body = transform.slice(transform.indexOf("(") + 1);

  const nums = body.match(/-?\d*\.?\d+(?:e-?\d+)?/gi).map(Number);

  if (transform.startsWith("matrix3d")) {

    const m = nums;

    const scale = Math.hypot(m[0], m[1], m[2]);

    const rotX = Math.atan2(m[6], m[5]) * 180 / Math.PI;

    return {
      scale,
      z: m[14],
      ty: m[13],
      rotX,
      identity:
        approx(scale, 1, 1e-4) &&
        approx(m[14], 0, 1e-3) &&
        approx(m[13], 0, 1e-3) &&
        approx(rotX, 0, 1e-3)
    };
  }

  const [a, b, , , tx, ty] = nums;

  const scale = Math.hypot(a, b);

  return {
    scale,
    z: 0,
    ty,
    rotX: 0,
    identity:
      approx(scale, 1, 1e-4) &&
      approx(ty, 0, 1e-3) &&
      approx(tx, 0, 1e-3)
  };
}

const setTime = (page, t) => page.evaluate(time => {

  const engine = window.__transitionEngine;

  engine.timeline.time(time);

  return engine.manager.activeIndex;

}, t);

const trigger = page => page.evaluate(() => {

  const st = window.ScrollTrigger.getById("phatarian-story");

  return st
    ? {
        start: st.start,
        end: st.end,
        progress: st.progress,
        scroll: window.scrollY
      }
    : null;
});

/*
  Chờ engine đứng yên: timeline ở số nguyên, không còn tween cuộn,
  chỉ một Section hiển thị. Máy test raster bằng CPU nên khung hình
  chậm; chờ theo điều kiện thay vì ngủ cố định.
*/
const waitSettled = async (page, timeout = 60000) => {

  await sleep(900);

  await page.waitForFunction(() => {

    const engine = window.__transitionEngine;

    if (!engine?.enabled) return true;

    const t = engine.timeline.time();

    const visible = [...document.querySelectorAll("#stage > section")]
      .filter(s => s.dataset.state && s.dataset.state !== "hidden").length;

    return (
      Math.abs(t - Math.round(t)) < 0.01 &&
      !engine.scroll.scrollTween &&
      visible === 1 &&
      !window.ScrollTrigger.isScrolling()
    );

  }, { timeout, polling: 100 });

  await sleep(250);
};

const counts = page => page.evaluate(() => ({

  triggers: window.ScrollTrigger?.getAll().length ?? -1,

  spacers: document.querySelectorAll(".pin-spacer").length,

  transition: document.documentElement.dataset.transition,

  reason: document.documentElement.dataset.transitionReason ?? "",

  stageCount: document.querySelectorAll("#stage").length
}));


/* =========================================
   SCENARIOS
========================================= */

async function desktopScenario(browser, origin) {

  console.log("\n[A] Desktop 1280×800 — Transition Engine");

  const { page, context, errors } = await openPage(browser, origin);

  const G = "TR";

  const c = await counts(page);

  check(G, "engine bật (html[data-transition=on])", c.transition === "on", JSON.stringify(c));

  check(G, "đúng 1 ScrollTrigger + 1 pin-spacer", c.triggers === 1 && c.spacers === 1, JSON.stringify(c));

  let s = await sectionState(page);

  check(G, "chỉ Hero active; 4 Section còn lại display:none",
    s.about.state === "active" &&
    ["skills", "work", "tools", "contact"].every(
      id => s[id].state === "hidden" && s[id].display === "none"
    ),
    JSON.stringify(Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.state]))));

  check(G, "Section không active có inert", ["skills", "work", "tools", "contact"].every(id => s[id].inert));

  check(G, "Hero active nhận pointer-events, không inert",
    s.about.pointerEvents !== "none" && !s.about.inert);

  const geometry = await page.evaluate(() => {

    const stage = document.getElementById("stage");

    const header = document.querySelector("header");

    const hero = document.getElementById("about");

    return {
      stageH: stage.getBoundingClientRect().height,
      stageTop: stage.getBoundingClientRect().top,
      headerH: header.getBoundingClientRect().height,
      heroH: hero.getBoundingClientRect().height,
      vh: window.innerHeight,
      perspective: getComputedStyle(stage).perspective
    };
  });

  check(G, "Stage = 100svh − header, đặt ngay dưới header",
    approx(geometry.stageH, geometry.vh - geometry.headerH, 1) &&
    approx(geometry.stageTop, geometry.headerH, 1),
    JSON.stringify(geometry));

  check(G, "Hero cao đúng bằng Stage (không đổi layout Hero)",
    approx(geometry.heroH, geometry.stageH, 1));

  check(G, "CSS perspective được thiết lập trên Stage",
    geometry.perspective !== "none", geometry.perspective);

  const st0 = await trigger(page);

  check(G, "pin bắt đầu tại scroll 0 và có quãng cuộn cho 4 lần chuyển",
    st0 && Math.abs(st0.start) < 1 && st0.end > 3 * (geometry.stageH - 2),
    JSON.stringify(st0));

  /* ---- giữa chuyển cảnh: p = 0.5 của cặp Hero → Skills ---- */

  await setTime(page, 0.5);

  s = await sectionState(page);

  const exit = parseMatrix(s.about.transform);

  const enter = parseMatrix(s.skills.transform);

  check(G, "giữa chuyển cảnh: Hero outgoing, Skills incoming",
    s.about.state === "outgoing" && s.skills.state === "incoming",
    `${s.about.state}/${s.skills.state}`);

  check(G, "Exit lùi vào sâu: translateZ < 0, scale < 1, rotateX > 0",
    exit.z < -100 && exit.scale < 0.95 && exit.rotX > 5,
    JSON.stringify(exit));

  check(G, "Enter tiến lên: translateZ < 0 (đang tiến), rotateX < 0, đang lệch xuống",
    enter.z < -100 && enter.rotX < -5 && enter.ty > 10,
    JSON.stringify(enter));

  check(G, "Exit đồng thời với Enter (opacity bù nhau ≈ 1)",
    approx(s.about.opacity + s.skills.opacity, 1, 0.02),
    `${s.about.opacity} + ${s.skills.opacity}`);

  check(G, "Exit và Enter cùng mức scale đối xứng (đồng bộ transform)",
    approx(exit.scale, enter.scale, 0.01), `${exit.scale} vs ${enter.scale}`);

  check(G, "Blur đồng bộ hai chiều",
    /blur\(/.test(s.about.filter) && /blur\(/.test(s.skills.filter) &&
    approx(parseFloat(s.about.filter.match(/blur\(([\d.]+)/)[1]),
           parseFloat(s.skills.filter.match(/blur\(([\d.]+)/)[1]), 0.05),
    `${s.about.filter} / ${s.skills.filter}`);

  check(G, "Cả hai Section đều pointer-events:none + inert khi đang chuyển",
    s.about.pointerEvents === "none" && s.skills.pointerEvents === "none" &&
    s.about.inert && s.skills.inert);

  check(G, "Section sau Skills vẫn ẩn (không tốn render)",
    s.work.state === "hidden" && s.work.display === "none");

  /* ---- đảo thứ tự chồng đúng giữa chuyển cảnh ---- */

  await setTime(page, 0.45);

  let z = await sectionState(page);

  const before = [Number(z.about.zIndex), Number(z.skills.zIndex)];

  await setTime(page, 0.55);

  z = await sectionState(page);

  const after = [Number(z.about.zIndex), Number(z.skills.zIndex)];

  check(G, "z-index đảo: Hero ở trước nửa đầu, Skills ở trước nửa sau",
    before[0] > before[1] && after[1] > after[0],
    JSON.stringify({ before, after }));

  /* ---- trạng thái cuối ---- */

  await setTime(page, 1);

  s = await sectionState(page);

  check(G, "cuối chuyển cảnh: Skills active, transform = identity, không filter",
    s.skills.state === "active" &&
    parseMatrix(s.skills.transform).identity &&
    (s.skills.filter === "none" || s.skills.filter === "") &&
    approx(s.skills.opacity, 1, 1e-6),
    JSON.stringify(s.skills));

  check(G, "cuối chuyển cảnh: Hero ẩn, thuộc trạng thái exit",
    s.about.state === "hidden");

  /* ---- reverse chính xác ---- */

  await setTime(page, 0.5);

  const mid2 = await sectionState(page);

  check(G, "reverse: cùng một trạng thái tại p = 0.5 khi đi ngược",
    approx(mid2.about.opacity, 0.5, 0.02) &&
    approx(parseMatrix(mid2.about.transform).scale,
           exit.scale, 0.005),
    `${mid2.about.opacity}, ${parseMatrix(mid2.about.transform).scale} vs ${exit.scale}`);

  await setTime(page, 0);

  s = await sectionState(page);

  check(G, "reverse về đầu: Hero active identity, Skills trở lại trạng thái chờ",
    s.about.state === "active" &&
    parseMatrix(s.about.transform).identity &&
    approx(s.about.opacity, 1, 1e-6) &&
    s.skills.state === "hidden");

  /* ---- chuỗi nhiều Section ---- */

  for (const t of [1, 2, 3, 4]) {

    const active = await setTime(page, t);

    s = await sectionState(page);

    const id = ["about", "skills", "work", "tools", "contact"][t];

    check(G, `p = ${t}: ${id} active, các Section khác hidden`,
      active === t &&
      s[id].state === "active" &&
      Object.entries(s).every(([k, v]) => k === id || v.state === "hidden"));
  }

  await setTime(page, 0);

  /* ---- scroll thật + snap ---- */

  const st = await trigger(page);

  const segment = (st.end - st.start) / 4;

  await page.evaluate(y => window.scrollTo(0, y), segment * 0.4);

  await waitSettled(page);

  let after1 = await trigger(page);

  let boundary = after1.progress * 4;

  check(G, "snap: dừng giữa chừng (40%) → về ranh giới Section",
    approx(boundary, Math.round(boundary), 0.02),
    `progress×4 = ${boundary.toFixed(3)}`);

  await page.evaluate(y => window.scrollTo(0, y), segment * 2.55);

  await waitSettled(page);

  after1 = await trigger(page);

  boundary = after1.progress * 4;

  const activeAfter = await page.evaluate(
    () => document.documentElement.dataset.activeSection
  );

  check(G, "snap: cuộn qua nhiều Section vẫn dừng đúng ranh giới",
    approx(boundary, Math.round(boundary), 0.02) && Math.round(boundary) >= 2,
    `progress×4 = ${boundary.toFixed(3)}, active=${activeAfter}`);

  s = await sectionState(page);

  check(G, "snap: không có Section treo giữa hai trạng thái",
    Object.values(s).filter(v => v.state !== "hidden").length === 1,
    JSON.stringify(Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.state]))));

  /* ---- scrub: bám theo cuộn ---- */

  await page.evaluate(() => window.scrollTo(0, 0));

  await waitSettled(page);

  await page.evaluate(y => window.scrollTo(0, y), segment * 0.5);

  await sleep(350);

  const scrubbed = await page.evaluate(
    () => window.__transitionEngine.timeline.time()
  );

  check(G, "scrub: timeline đã di chuyển theo thao tác cuộn (0 < t < 1)",
    scrubbed > 0.02 && scrubbed < 0.98, `t = ${scrubbed}`);

  await waitSettled(page);

  /* ---- anchor ---- */

  await page.click('nav a[href="#work"]');

  await waitSettled(page);

  let active = await page.evaluate(() => ({
    id: document.documentElement.dataset.activeSection,
    hash: location.hash
  }));

  check(G, "anchor #work → Section Experience active + hash đúng",
    active.id === "work" && active.hash === "#work", JSON.stringify(active));

  await page.click(".brand");

  await waitSettled(page);

  active = await page.evaluate(() => ({
    id: document.documentElement.dataset.activeSection,
    scrollY: window.scrollY
  }));

  check(G, "logo #about → về Hero, scroll = 0",
    active.id === "about" && active.scrollY < 2, JSON.stringify(active));

  /* ---- footer sau pin ---- */

  const endScroll = (await trigger(page)).end;

  await page.evaluate(y => window.scrollTo(0, y + 5000), endScroll);

  await waitSettled(page);

  await sleep(500);

  const footer = await page.evaluate(() => ({
    footerTop: document.querySelector("footer").getBoundingClientRect().top,
    vh: window.innerHeight,
    active: document.documentElement.dataset.activeSection
  }));

  check(G, "Footer vẫn tới được sau Section cuối; Contact vẫn active",
    footer.footerTop < footer.vh && footer.active === "contact",
    JSON.stringify(footer));

  check(G, "không có lỗi JavaScript runtime", errors.length === 0, errors.join(" | "));

  await context.close();
}


async function lifecycleScenario(browser, origin) {

  console.log("\n[B] Lifecycle: resize / reduced-motion / hash / cleanup");

  const G = "LC";

  /* resize bật → tắt → bật */

  let { page, context, errors } = await openPage(browser, origin);

  await page.setViewport({ width: 1280, height: 400 });

  await page.waitForFunction(
    () => document.documentElement.dataset.transition === "off",
    { timeout: 30000, polling: 100 }
  ).catch(() => {});

  await sleep(300);

  let c = await counts(page);

  check(G, "viewport quá thấp → engine tự tắt, gỡ pin",
    c.transition === "off" && c.triggers === 0 && c.spacers === 0,
    JSON.stringify(c));

  const restored = await page.evaluate(() => ({
    html: document.documentElement.className,
    inlineStyles: [...document.querySelectorAll("#stage > section")]
      .map(el => el.getAttribute("style")),
    states: [...document.querySelectorAll("#stage > section")]
      .map(el => el.dataset.state ?? null),
    inert: [...document.querySelectorAll("#stage > section")]
      .some(el => el.hasAttribute("inert")),
    stageInSpacer: !!document.getElementById("stage").closest(".pin-spacer"),
    offsetProp: document.documentElement.style.getPropertyValue("--stage-offset")
  }));

  check(G, "tắt engine: khôi phục sạch (class, style, data-state, inert, spacer)",
    !restored.html.includes("is-3d-transition") &&
    restored.inlineStyles.every(v => v === null || v === "") &&
    restored.states.every(v => v === null) &&
    !restored.inert && !restored.stageInSpacer && restored.offsetProp === "",
    JSON.stringify(restored));

  const layout = await page.evaluate(() => {

    const top = id => document.getElementById(id).getBoundingClientRect().top + scrollY;

    return ["about", "skills", "work", "tools", "contact"].map(top);
  });

  check(G, "tắt engine: các Section xếp chồng dọc như layout gốc",
    layout.every((v, i) => i === 0 || v > layout[i - 1] + 100),
    JSON.stringify(layout));

  await page.setViewport({ width: 1280, height: 800 });

  await page.waitForFunction(
    () => document.documentElement.dataset.transition === "on",
    { timeout: 30000, polling: 100 }
  ).catch(() => {});

  await sleep(500);

  c = await counts(page);

  check(G, "viewport đủ cao → engine bật lại, vẫn đúng 1 ScrollTrigger + 1 pin-spacer",
    c.transition === "on" && c.triggers === 1 && c.spacers === 1,
    JSON.stringify(c));

  for (let i = 0; i < 3; i++) {

    await page.setViewport({ width: 1280, height: 380 });

    await sleep(700);

    await page.setViewport({ width: 1280 + i * 10, height: 800 });

    await sleep(900);
  }

  c = await counts(page);

  check(G, "bật/tắt lặp lại 3 lần: không tích lũy ScrollTrigger / spacer / stage",
    c.triggers === 1 && c.spacers === 1 && c.stageCount === 1,
    JSON.stringify(c));

  /* resize lúc đang ở Section giữa: vẫn snap đúng */

  await page.evaluate(() => window.__transitionEngine.goTo(2, { immediate: true }));

  await waitSettled(page);

  await page.setViewport({ width: 1100, height: 700 });

  await sleep(1200);

  await waitSettled(page);

  const st = await trigger(page);

  const p4 = st.progress * 4;

  check(G, "resize khi đang ở Section 3: vẫn dừng đúng ranh giới",
    approx(p4, Math.round(p4), 0.02), `progress×4 = ${p4.toFixed(3)}`);

  const afterResize = await page.evaluate(() => {

    const e = window.__transitionEngine;

    return {
      timeline: e.timeline.time(),
      active: e.activeIndex,
      visible: [...document.querySelectorAll("#stage > section")]
        .filter(s => s.dataset.state !== "hidden").map(s => s.id)
    };
  });

  check(G, "resize: trạng thái Section khớp timeline sau refresh (không lệch)",
    afterResize.active === Math.round(afterResize.timeline) &&
    afterResize.visible.length === 1,
    JSON.stringify(afterResize));

  await page.evaluate(() => window.__transitionEngine.destroy());

  c = await counts(page);

  check(G, "destroy(): sạch hoàn toàn",
    c.triggers === 0 && c.spacers === 0, JSON.stringify(c));

  check(G, "không có lỗi JavaScript runtime", errors.length === 0, errors.join(" | "));

  await context.close();

  /* reduced motion */

  ({ page, context, errors } = await openPage(browser, origin, { reducedMotion: true }));

  c = await counts(page);

  check(G, "prefers-reduced-motion: engine tắt, layout gốc",
    c.transition === "off" && /reduced-motion/.test(c.reason) &&
    c.triggers <= 0 && c.spacers === 0, JSON.stringify(c));

  check(G, "prefers-reduced-motion: không đổi trạng thái Section",
    await page.evaluate(() =>
      [...document.querySelectorAll("#stage > section")].every(
        el => !el.dataset.state && !el.hasAttribute("inert"))));

  await context.close();

  /* hash trong URL lúc tải */

  ({ page, context, errors } = await openPage(browser, origin, { hash: "#tools" }));

  await waitSettled(page);

  const hash = await page.evaluate(() => ({
    id: document.documentElement.dataset.activeSection,
    states: Object.fromEntries(
      [...document.querySelectorAll("#stage > section")].map(e => [e.id, e.dataset.state]))
  }));

  check(G, "mở trang với #tools → Section Tools active ngay",
    hash.id === "tools" && hash.states.tools === "active", JSON.stringify(hash));

  await context.close();
}


async function mobileScenario(browser, origin) {

  console.log("\n[C] Mobile 390×844 (touch)");

  const G = "MB";

  const { page, context, errors } = await openPage(browser, origin, {
    viewport: { width: 390, height: 844 },
    mobile: true
  });

  const c = await counts(page);

  check(G, "engine bật trên mobile", c.transition === "on" && c.triggers === 1, JSON.stringify(c));

  const locks = await page.evaluate(() => ({
    htmlOverflow: getComputedStyle(document.documentElement).overflow,
    bodyOverflow: getComputedStyle(document.body).overflow,
    bodyTouch: getComputedStyle(document.body).touchAction,
    htmlTouch: getComputedStyle(document.documentElement).touchAction,
    stageTouch: getComputedStyle(document.getElementById("stage")).touchAction
  }));

  check(G, "không khóa cuộn dọc, không chặn touch gesture mặc định",
    !/hidden/.test(locks.htmlOverflow + locks.bodyOverflow) &&
    ![locks.bodyTouch, locks.htmlTouch, locks.stageTouch].some(v => v === "none"),
    JSON.stringify(locks));

  const geometry = await page.evaluate(() => ({
    stage: document.getElementById("stage").getBoundingClientRect().height,
    vh: innerHeight,
    header: document.querySelector("header").getBoundingClientRect().height
  }));

  check(G, "Stage = 100svh − header thực tế (header 82px trên mobile)",
    approx(geometry.stage, geometry.vh - geometry.header, 1), JSON.stringify(geometry));

  /* Section cao hơn Stage cuộn được bên trong */

  await setTime(page, 3);

  const s = await sectionState(page);

  const tall = Object.entries(s).filter(([, v]) => v.state === "active");

  const [id, info] = tall[0];

  check(G, `Section ${id}: overflow-y auto để cuộn nội dung bên trong`,
    info.overflowY === "auto", JSON.stringify(info));

  const all = {};

  for (const t of [1, 2, 3, 4]) {

    await setTime(page, t);

    const st = await sectionState(page);

    const active = Object.entries(st).find(([, v]) => v.state === "active");

    all[active[0]] = active[1].scrollHeight > active[1].clientHeight + 1;
  }

  console.log("    nội dung cao hơn Stage (cuộn trong):", JSON.stringify(all));

  /* Cuộn bằng touch thật qua CDP */

  await setTime(page, 0);

  const before = await page.evaluate(() => scrollY);

  await page.touchscreen.touchStart(195, 650);

  for (let i = 1; i <= 10; i++) {

    await page.touchscreen.touchMove(195, 650 - i * 30);

    await sleep(16);
  }

  await page.touchscreen.touchEnd();

  await waitSettled(page);

  const after = await trigger(page);

  check(G, "vuốt touch: trang cuộn, ScrollTrigger chạy và snap về ranh giới",
    after.scroll > before + 50 && approx(after.progress * 4, Math.round(after.progress * 4), 0.03),
    JSON.stringify({ before, after }));

  check(G, "không có lỗi JavaScript runtime", errors.length === 0, errors.join(" | "));

  await context.close();
}


async function lightingScenario(browser, origin) {

  console.log("\n[D] Tích hợp Lighting trong trình duyệt (WebGL2 backend của WebGPURenderer)");

  const G = "LT";

  if (!ASSETS) {

    console.log("    (bỏ qua: đặt PHATARIAN_ASSETS để có LogoModel.glb)");

    return;
  }

  /* 1. JSON hợp lệ */

  let { page, context, logs, errors } = await openPage(browser, origin, { assets: true });

  await page.waitForFunction(
    () => !document.getElementById("hero-canvas").hidden,
    { timeout: 60000 }
  ).catch(() => {});

  await sleep(2500);

  const text = logs.map(l => l.text).join("\n");

  check(G, "JSON hợp lệ: log 'Lighting: hero_lighting.json loaded'",
    /Lighting: hero_lighting\.json loaded/.test(text),
    text.slice(0, 600));

  check(G, "JSON hợp lệ: không rơi vào fallback",
    !/Lighting: fallback JS/.test(text));

  const dom = await page.evaluate(() => ({
    canvasHidden: document.getElementById("hero-canvas").hidden,
    fallbackHidden: document.getElementById("heroFallback").hidden
  }));

  check(G, "Hero hiển thị canvas 3D (không phải fallback tĩnh)",
    dom.canvasHidden === false && dom.fallbackHidden === true, JSON.stringify(dom));

  const shot = path.join(ROOT, "tests/.generated/hero-json.png");

  fs.mkdirSync(path.dirname(shot), { recursive: true });

  await page.screenshot({ path: shot });

  check(G, "không có lỗi JavaScript runtime", errors.length === 0, errors.join(" | "));

  await bloomScenario(page, logs);

  await inertiaScenario(page);

  await context.close();

  /* 2. JSON 404 → fallback */

  ({ page, context, logs, errors } = await openPage(browser, origin, { lighting404: true, assets: true }));

  await page.waitForFunction(
    () => !document.getElementById("hero-canvas").hidden,
    { timeout: 60000 }
  ).catch(() => {});

  await sleep(2500);

  const text2 = logs.map(l => l.text).join("\n");

  check(G, "JSON 404: log 'Lighting: fallback JS' + 'Reason:' cụ thể",
    /Lighting: fallback JS/.test(text2) && /Reason: .*HTTP 404/.test(text2),
    text2.slice(0, 600));

  const shot2 = path.join(ROOT, "tests/.generated/hero-fallback.png");

  await page.screenshot({ path: shot2 });

  check(G, "JSON 404: Hero vẫn có ánh sáng (canvas hiển thị)",
    await page.evaluate(() => document.getElementById("hero-canvas").hidden === false));

  await context.close();
}




/* =========================================
   BLOOM (emissive) — trong trình duyệt thật
========================================= */

const png = buffer => PNG.sync.read(buffer);

const luminance = (data, i) =>
  0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];

async function bloomScenario(page, logs) {

  const G = "BL";

  console.log("  — Bloom (emissive)");

  const api = await page.evaluate(() => Boolean(window.PHATARIAN?.bloom));

  check(G, "LookDev API (?lookdev) có bloom", api);

  if (!api) return;

  await page.evaluate(() => window.PHATARIAN.setHDRRotation?.(0));

  const before = await page.evaluate(() => ({
    active: window.PHATARIAN.bloom.active,
    mode: window.PHATARIAN.bloom.config.mode
  }));

  check(G, "logo không có emissive → bloom tắt (mode auto, không tốn GPU)",
    before.active === false && before.mode === "auto", JSON.stringify(before));

  const frame = async () => {

    await page.evaluate(() => window.PHATARIAN.invalidate());

    await sleep(2500);

    return png(await page.screenshot({
      clip: await page.evaluate(() => {

        const r = document.getElementById("hero-canvas").getBoundingClientRect();

        return { x: r.x, y: r.y, width: r.width, height: r.height };
      })
    }));
  };

  const base = await frame();

  /* Gán emissive cho logo chính. */

  const assigned = await page.evaluate(async () => {

    const THREE = await import("three/webgpu");

    let count = 0;

    window.PHATARIAN.logo.traverse(object => {

      if (!object.isMesh) return;

      const list = Array.isArray(object.material)
        ? object.material
        : [object.material];

      for (const m of list) {

        m.emissive = new THREE.Color(1.0, 0.35, 0.05);

        m.emissiveIntensity = 4;

        m.needsUpdate = true;

        count++;
      }
    });

    window.PHATARIAN.bloom.refresh();

    return {
      count,
      active: window.PHATARIAN.bloom.active
    };
  });

  check(G, "có vật liệu emissive → bloom tự bật",
    assigned.count > 0 && assigned.active === true, JSON.stringify(assigned));

  const withBloom = await frame();

  /* Cùng emissive nhưng tắt bloom. */

  await page.evaluate(() => {

    window.PHATARIAN.bloom.config.mode = "off";

    window.PHATARIAN.bloom.refresh();
  });

  const noBloom = await frame();

  const w = withBloom.width;

  const h = withBloom.height;

  let glowPixels = 0;

  let brighter = 0;

  let cornerDiff = 0;

  let cornerCount = 0;

  for (let y = 0; y < h; y++) {

    for (let x = 0; x < w; x++) {

      const i = (y * w + x) * 4;

      const a = luminance(withBloom.data, i);

      const b = luminance(noBloom.data, i);

      if (a - b > 6) glowPixels++;

      if (a > b) brighter++;

      const corner =
        (x < w * 0.08 || x > w * 0.92) && (y < h * 0.08 || y > h * 0.92);

      if (corner) {

        cornerDiff += Math.abs(a - b);

        cornerCount++;
      }
    }
  }

  const baseDiff = (() => {

    let n = 0;

    for (let i = 0; i < noBloom.data.length; i += 4) {

      if (Math.abs(luminance(noBloom.data, i) - luminance(base.data, i)) > 6) n++;
    }

    return n;
  })();

  console.log(
    `    glow pixels (+${glowPixels}), brighter ${brighter}, ` +
    `corner mean diff ${(cornerDiff / cornerCount).toFixed(3)}, ` +
    `emissive-only change ${baseDiff}`
  );

  check(G, "bloom thêm quầng sáng (nhiều pixel sáng hơn so với không bloom)",
    glowPixels > 400, `glowPixels = ${glowPixels}`);

  check(G, "bloom chọn lọc: nền xa model không bị đổi",
    cornerDiff / cornerCount < 1.5, `corner mean diff = ${cornerDiff / cornerCount}`);

  fs.mkdirSync(path.join(ROOT, "tests/.generated"), { recursive: true });

  for (const [name, image] of [["bloom-none", base], ["bloom-on", withBloom], ["bloom-off-emissive", noBloom]]) {

    fs.writeFileSync(
      path.join(ROOT, `tests/.generated/${name}.png`),
      PNG.sync.write(image)
    );
  }

  const text = logs.map(l => l.text).join("\n");

  check(G, "không có cảnh báo 'Bloom failed'", !/Bloom failed/.test(text));

  check(G, "không có lỗi WebGL (GL_INVALID_OPERATION / thiếu fragment output)",
    !/GL_INVALID|missing fragment/.test(text),
    (text.match(/GL_INVALID[^\n]*/) || [""])[0]);

  /* Model KHÔNG biến mất khi bật bloom (lỗi đã gặp ở r178 khi
     dùng chung camera với render trực tiếp). */

  const modelPixels = image => {

    let n = 0;

    for (let i = 0; i < image.data.length; i += 4) {

      if (luminance(image.data, i) > 90) n++;
    }

    return n;
  };

  const withModel = modelPixels(withBloom);

  const withoutBloomModel = modelPixels(noBloom);

  check(G, "model vẫn hiển thị khi bật bloom (không mất hình)",
    withModel >= withoutBloomModel * 0.9,
    `sáng: ${withModel} (bloom) vs ${withoutBloomModel} (không bloom)`);

  /* Trả trạng thái để các test sau không bị ảnh hưởng. */

  await page.evaluate(() => {

    window.PHATARIAN.bloom.config.mode = "auto";

    window.PHATARIAN.bloom.refresh();
  });
}


/* =========================================
   INERTIA — kéo logo bằng chuột thật
========================================= */

async function inertiaScenario(page) {

  const G = "IN";

  console.log("  — Inertia (kéo logo)");

  const orbit = () => page.evaluate(() => window.PHATARIAN.getOrbit());

  /*
    Máy test raster WebGL bằng CPU nên mỗi khung hình hero có thể
    mất cả giây; sự kiện con trỏ bị gom theo khung hình. Thu nhỏ
    viewport để khung hình nhẹ hơn và nới holdMs cho khớp độ trễ
    của môi trường này (logic "giữ yên → không đà" vẫn được test
    bằng khoảng dừng dài hơn nhiều).
  */

  await page.setViewport({ width: 560, height: 620 });

  /* Chờ hero thật sự co lại theo viewport mới rồi mới đo vị trí canvas. */

  await page.waitForFunction(
    () => {

      const r = document.getElementById("hero-canvas").getBoundingClientRect();

      return r.width > 0 && r.width <= 560;
    },
    { timeout: 60000, polling: 100 }
  );

  await sleep(1500);

  await page.evaluate(async () => {

    const { INERTIA } = await import("/js/hero/config.js");

    INERTIA.holdMs = 1200;
  });

  const box = await page.evaluate(() => {

    const r = document.getElementById("hero-canvas").getBoundingClientRect();

    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });

  await page.mouse.move(box.x - 150, box.y);

  await page.mouse.down();

  let lagMax = 0;

  /* Chỉ đo giữa chừng; các bước cuối và nhả chuột liền nhau,
     vì "đà quay" phụ thuộc khoảng cách thời gian di chuyển → thả. */

  for (let i = 1; i <= 12; i++) {

    await page.mouse.move(box.x - 150 + i * 25, box.y);

    await sleep(12);

    if (i === 7) {

      const o = await orbit();

      lagMax = Math.max(lagMax, o.yaw - o.shownYaw);
    }
  }

  await page.mouse.up();

  const atRelease = await orbit();

  check(G, "đang kéo: góc hiển thị chậm hơn góc mục tiêu (lò xo nặng)",
    lagMax > 0.05, `lag max = ${lagMax.toFixed(3)} rad`);

  check(G, "thả tay nhanh: có đà quay (spinYaw > 0.5 rad/s)",
    atRelease.spinYaw > 0.5, JSON.stringify(atRelease));

  /* Chờ theo trạng thái (không theo thời gian): máy test chậm. */

  await page.waitForFunction(
    yaw0 => {

      const o = window.PHATARIAN.getOrbit();

      return o.yaw - yaw0 > 0.5 || o.spinYaw === 0;
    },
    { timeout: 40000, polling: 100 },
    atRelease.yaw
  ).catch(() => {});

  const after = await orbit();

  check(G, "sau khi thả: logo vẫn tiếp tục quay (yaw tăng thêm)",
    after.yaw - atRelease.yaw > 0.2,
    `Δyaw = ${(after.yaw - atRelease.yaw).toFixed(3)} rad`);

  /* Chạm vào logo để chặn đà. */

  await page.mouse.move(box.x, box.y);

  await page.mouse.down();

  const grabbed = await orbit();

  check(G, "chạm vào logo: đà quay bị chặn ngay (spinYaw = 0)",
    grabbed.spinYaw === 0, JSON.stringify(grabbed));

  await page.mouse.up();

  /* Dừng hẳn: không rung vô hạn, không còn đà. */

  await page.waitForFunction(() => {

    const o = window.PHATARIAN.getOrbit();

    return o.spinYaw === 0 && o.shownYaw === o.yaw && o.shownVelYaw === 0;

  }, { timeout: 40000, polling: 200 }).catch(() => {});

  const rest = await orbit();

  check(G, "cuối cùng dừng hẳn đúng góc mục tiêu",
    rest.spinYaw === 0 && rest.shownYaw === rest.yaw, JSON.stringify(rest));

  /* Giữ yên trước khi thả → không có đà. */

  await page.mouse.move(box.x - 100, box.y);

  await page.mouse.down();

  for (let i = 1; i <= 6; i++) {

    await page.mouse.move(box.x - 100 + i * 25, box.y);

    await sleep(12);
  }

  await sleep(2600);

  await page.mouse.up();

  const held = await orbit();

  check(G, "giữ yên rồi mới thả: không có đà quay",
    held.spinYaw === 0, JSON.stringify(held));
}


/* =========================================
   MAIN
========================================= */

const { server, origin } = await serve();

const server404 = await serve({ lighting404: true });

const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [
    ...chromium.args,
    "--no-sandbox",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist"
  ],
  headless: "shell"
});

const only = process.argv[2];

try {

  if (!only || only === "A") await desktopScenario(browser, origin);

  if (!only || only === "B") await lifecycleScenario(browser, origin);

  if (!only || only === "C") await mobileScenario(browser, origin);

  if (!only || only === "D") await lightingScenario(browser, origin);

} finally {

  await browser.close();

  server.close();

  server404.server.close();
}

fs.mkdirSync(path.join(ROOT, "tests/.generated"), { recursive: true });

fs.writeFileSync(
  path.join(ROOT, "tests/.generated/browser-results.json"),
  JSON.stringify(results, null, 2)
);

const failed = results.filter(r => !r.ok);

console.log(
  `\n${results.length - failed.length}/${results.length} checks passed` +
  (failed.length ? `, ${failed.length} FAILED` : "")
);

process.exit(failed.length ? 1 : 0);
