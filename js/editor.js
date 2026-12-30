/* Visual editor: open the site with ?edit. Saves to css/custom.css. */
if (new URLSearchParams(location.search).has("edit")) start();

async function start() {
  const MARK = "/*@editor ";
  let text = "";
  try { const r = await fetch("css/custom.css", { cache: "no-store" }); if (r.ok) text = await r.text(); }
  catch (e) { console.error("[Editor] custom.css:", e); }
  const [head, tail] = text.split(MARK);
  let state = tail ? JSON.parse(tail.slice(0, tail.indexOf("*/"))) : { d: {}, m: {} };
  const link = document.querySelector('link[href="css/custom.css"]');
  if (link) link.disabled = true;

  const css = () => {
    const block = (rules, q) => `@media (${q}) {\n` + Object.entries(rules).map(([sel, v]) => {
      const d = [];
      if (v.x || v.y) d.push(`translate: ${v.x || 0}px ${v.y || 0}px`);
      if (v.s) d.push(`scale: ${v.s / 100}`);
      if (v.fs) d.push(`font-size: ${v.fs}px`);
      if (v.w) d.push(`width: ${v.w}px`);
      if (v.ff) d.push(`font-family: var(--font-${v.ff})`);
      return `  ${sel} { ${d.map(x => x + " !important;").join(" ")} }`;
    }).join("\n") + "\n}\n";
    return block(state.d, "min-width: 651px") + block(state.m, "max-width: 650px");
  };
  const style = document.head.appendChild(document.createElement("style"));
  const ui = document.body.appendChild(document.createElement("div"));
  ui.id = "ed";
  ui.innerHTML = `<style>
    #ed-panel{position:fixed;right:10px;bottom:10px;z-index:99999;width:200px;padding:12px;display:grid;gap:6px;background:#2c2c2c;color:#fff;font:12px system-ui;border-radius:10px}
    #ed-panel label{display:flex;justify-content:space-between;align-items:center}
    #ed-panel :is(input[type=number],select){width:90px}
    #ed-box{position:fixed;z-index:99998;border:1.5px solid #0d99ff;pointer-events:none;display:none}
    #ed-grip{position:absolute;right:-6px;bottom:-6px;width:11px;height:11px;background:#fff;border:1.5px solid #0d99ff;pointer-events:auto;cursor:nwse-resize}
    .editing :is(.hero-heading,.hero-heading *){pointer-events:auto!important}
  </style><div id="ed-box"><div id="ed-grip"></div></div>
  <div id="ed-panel"><b id="ed-name">Bấm vào một phần tử</b>
    <label>X <input type="number" data-k="x"></label><label>Y <input type="number" data-k="y"></label>
    <label>Tỉ lệ % <input type="number" data-k="s"></label><label>Cỡ chữ <input type="number" data-k="fs"></label>
    <label>Rộng <input type="number" data-k="w"></label>
    <label>Font <select data-k="ff"><option value="">Mặc định</option><option>hero</option><option>title</option><option>text</option></select></label>
    <label>Sửa cả nhóm <input type="checkbox" id="ed-all"></label>
    <button data-a="up">Chọn khối cha</button><button data-a="reset">Đặt lại phần tử</button>
    <button data-a="undo">Hoàn tác (Ctrl+Z)</button><button data-a="view">Chế độ: Sửa</button>
    <button data-a="save">Tải custom.css</button></div>`;
  const $ = q => ui.querySelector(q);
  const box = $("#ed-box"), history = [];
  let el = null, on = true, drag = null;
  const dev = () => (innerWidth <= 650 ? "m" : "d");
  const selector = () => {
    if ($("#ed-all").checked && el.classList[0]) return "." + CSS.escape(el.classList[0]);
    const path = [];
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      if (n.id) { path.unshift("#" + CSS.escape(n.id)); break; }
      const same = [...n.parentElement.children].filter(c => c.tagName === n.tagName);
      path.unshift(`${n.tagName.toLowerCase()}:nth-of-type(${same.indexOf(n) + 1})`);
    }
    return path.join(" > ");
  };
  const value = () => (el && state[dev()][selector()]) || {};
  const render = () => {
    style.textContent = head + css();
    ui.querySelectorAll("[data-k]").forEach(i => { i.value = value()[i.dataset.k] ?? ""; });
    $("#ed-name").textContent = el ? `${el.tagName.toLowerCase()}.${el.classList[0] || ""} (${dev() === "m" ? "mobile" : "desktop"})` : "Bấm vào một phần tử";
  };
  const snap = () => history.push(JSON.stringify(state));
  const set = patch => { if (el) { state[dev()][selector()] = { ...value(), ...patch }; render(); } };
  const undo = () => { if (history.length) { state = JSON.parse(history.pop()); render(); } };

  ui.addEventListener("change", e => {
    const k = e.target.dataset.k;
    if (k && el) { snap(); set({ [k]: k === "ff" ? e.target.value : Number(e.target.value) }); } else render();
  });
  ui.addEventListener("click", e => {
    const a = e.target.dataset.a;
    if (a === "up" && el?.parentElement !== document.body) el = el?.parentElement;
    if (a === "reset" && el) { snap(); delete state[dev()][selector()]; }
    if (a === "undo") undo();
    if (a === "view") { on = !on; document.body.classList.toggle("editing", on); e.target.textContent = "Chế độ: " + (on ? "Sửa" : "Xem"); }
    if (a === "save") {
      const out = (head || "") + MARK + JSON.stringify(state) + " */\n" + css();
      const url = URL.createObjectURL(new Blob([out], { type: "text/css" }));
      Object.assign(document.createElement("a"), { href: url, download: "custom.css" }).click();
      URL.revokeObjectURL(url);
    }
    if (a) render();
  });

  addEventListener("pointerdown", e => {
    const grip = e.target.id === "ed-grip";
    if (!on || (ui.contains(e.target) && !grip)) return;
    e.preventDefault(); e.stopPropagation();
    if (!grip) el = document.elementsFromPoint(e.clientX, e.clientY).find(n => !ui.contains(n) && !["CANVAS", "HTML", "BODY"].includes(n.tagName)) || null;
    if (!el) return;
    const v = value();
    drag = { grip, px: e.clientX, py: e.clientY, x: v.x || 0, y: v.y || 0, s: v.s || 100, moved: false };
    render();
  }, true);
  addEventListener("pointermove", e => {
    if (!drag) return;
    e.stopPropagation();
    const dx = e.clientX - drag.px, dy = e.clientY - drag.py;
    if (!drag.moved) { if (Math.abs(dx) + Math.abs(dy) < 3) return; snap(); drag.moved = true; }
    set(drag.grip ? { s: Math.max(10, Math.round(drag.s + (dx + dy) / 3)) } : { x: Math.round(drag.x + dx), y: Math.round(drag.y + dy) });
  }, true);
  addEventListener("pointerup", () => { drag = null; }, true);
  addEventListener("click", e => { if (on && !ui.contains(e.target) && e.target.download !== "custom.css") { e.preventDefault(); e.stopPropagation(); } }, true);
  addEventListener("keydown", e => {
    if (!on || ui.contains(e.target)) return;
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if ((e.ctrlKey || e.metaKey) && e.key === "z") undo();
    else if (move && el) { const n = e.shiftKey ? 10 : 1, v = value(); snap(); set({ x: (v.x || 0) + move[0] * n, y: (v.y || 0) + move[1] * n }); }
    else return;
    e.preventDefault(); e.stopPropagation();
  }, true);

  (function track() {
    const r = on && el?.getBoundingClientRect();
    box.style.display = r ? "block" : "none";
    if (r) Object.assign(box.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
    requestAnimationFrame(track);
  })();
  document.body.classList.add("editing");
  render();
}
