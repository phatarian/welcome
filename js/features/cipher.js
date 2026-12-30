/* Cipher text effect for every button: scramble, then decode. Mouse hover and touch tap. */
const BUTTONS = "button, .button, .social";
const running = new WeakMap();
const calm = matchMedia("(prefers-reduced-motion: reduce)");

function stop(btn) {
  const job = running.get(btn);
  if (!job) return;
  cancelAnimationFrame(job.frame);
  job.parts.forEach(p => { if (p.node.nodeValue === p.shown) p.node.nodeValue = p.text; });
  btn.style.width = job.width;
  running.delete(btn);
}

function play(btn) {
  if (calm.matches) return;
  stop(btn);
  const walker = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT);
  const parts = [];
  for (let node; (node = walker.nextNode()); ) {
    if (/\p{L}/u.test(node.nodeValue)) parts.push({ node, text: node.nodeValue, shown: node.nodeValue });
  }
  if (!parts.length) return;
  const job = { parts, width: btn.style.width, frame: 0 };
  btn.style.width = `${btn.offsetWidth}px`; // no layout shift
  if (!btn.hasAttribute("aria-label")) btn.setAttribute("aria-label", btn.textContent.trim().replace(/\s+/g, " "));
  running.set(btn, job);
  const start = performance.now();
  let last = 0;
  const step = now => {
    const progress = Math.max(now - start, 0) / 450;
    if (progress >= 1) return stop(btn);
    if (now - last > 45) {
      last = now;
      for (const p of parts) {
        const pool = p.text.match(/\p{L}/gu);
        p.shown = p.node.nodeValue = [...p.text].map((c, i) =>
          i < progress * p.text.length || !/\p{L}/u.test(c) ? c : pool[Math.random() * pool.length | 0]).join("");
      }
    }
    job.frame = requestAnimationFrame(step);
  };
  job.frame = requestAnimationFrame(step);
}

const target = e => e.target.closest?.(BUTTONS);
document.addEventListener("pointerover", e => {
  const b = target(e);
  if (b && e.pointerType === "mouse" && !b.contains(e.relatedTarget)) play(b);
});
document.addEventListener("pointerout", e => {
  const b = target(e);
  if (b && e.pointerType === "mouse" && !b.contains(e.relatedTarget)) stop(b);
});
document.addEventListener("pointerdown", e => { const b = target(e); if (b && e.pointerType !== "mouse") play(b); });
