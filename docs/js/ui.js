// Utilidades de interfaz compartidas por todos los minijuegos

/** Crea un elemento: h('div.clase#id', {atributos}, ...hijos) */
export function h(tag, attrs = {}, ...children) {
  const [name, ...rest] = tag.split(/(?=[.#])/);
  const el = document.createElement(name || 'div');
  for (const part of rest) {
    if (part.startsWith('.')) el.classList.add(part.slice(1));
    else if (part.startsWith('#')) el.id = part.slice(1);
  }
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) {
    children.unshift(attrs);
    attrs = {};
  }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') { if (v) el.classList.add(...String(v).split(' ').filter(Boolean)); }
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

/** Una palabra en fichas de crucigrama */
export function tiles(text, { cls = '', numbered = false, gold = [] } = {}) {
  const box = h('div.tiles', { role: 'img', 'aria-label': text });
  if (cls) box.classList.add(...cls.split(' '));
  [...text].forEach((ch, i) => {
    if (ch === ' ') { box.append(h('span', { style: { width: '12px' } })); return; }
    const t = h('span.tile', { 'aria-hidden': 'true' }, ch);
    if (numbered && i === 0) t.prepend(h('sup', '1'));
    if (gold.includes(i)) t.classList.add('gold');
    box.append(t);
  });
  return box;
}

let toastTimer;
export function toast(msg, ms = 2600) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

/** Confeti con forma de fichas */
export function confetti(duration = 2600) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.getElementById('confetti');
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
  ctx.scale(dpr, dpr);
  const colors = ['#FFD15C', '#1F7A8C', '#B4235A', '#2E9D63', '#1C2B3A'];
  const parts = Array.from({ length: 140 }, () => ({
    x: Math.random() * innerWidth, y: -20 - Math.random() * innerHeight * .5,
    s: 6 + Math.random() * 8, vy: 2 + Math.random() * 3.5, vx: -1.5 + Math.random() * 3,
    r: Math.random() * Math.PI, vr: -.1 + Math.random() * .2, c: colors[Math.floor(Math.random() * colors.length)],
  }));
  const start = performance.now();
  (function frame(now) {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of parts) {
      p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
      ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s);
      ctx.restore();
    }
    if (now - start < duration) requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, innerWidth, innerHeight);
  })(start);
}

/** Imagen con mensaje alternativo si no carga */
export function img(src, alt, cls, missingText) {
  const el = h('img', { src, alt, loading: 'lazy' });
  if (cls) el.className = cls;
  el.addEventListener('error', () => {
    el.replaceWith(h('div.img-missing', missingText || `No se encuentra la foto (${src}).`));
  });
  return el;
}

export function lightbox(src) {
  const box = h('div.lightbox', { role: 'dialog', 'aria-label': 'Foto ampliada', tabindex: '-1' }, h('img', { src, alt: '' }));
  const close = () => { box.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  box.addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  document.body.append(box);
  box.focus();
}

export const store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem('cm:' + key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem('cm:' + key, JSON.stringify(value)); } catch { } },
};
