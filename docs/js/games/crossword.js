import { h, toast, store } from '../ui.js';
import { api } from '../api.js';

export function renderCrossword(root, { phaseId, game, onComplete }) {
  const d = game.data;
  // La firma de la disposición evita recuperar letras guardadas de una cuadrícula anterior.
  const layout = d.clues.map(c => `${c.row}.${c.col}.${c.dir}.${c.length}`).sort().join('|');
  let sig = 0;
  for (const ch of `${d.rows}x${d.cols}|${layout}`) sig = (sig * 31 + ch.charCodeAt(0)) | 0;
  const saveKey = `cw:${phaseId}:${game.id}:${(sig >>> 0).toString(36)}`;
  const saved = store.get(saveKey, {});
  const cells = {};          // "r,c" -> { input, words: [clueId], el }
  const byId = Object.fromEntries(d.clues.map(c => [c.id, c]));
  let hintsLeft = d.hintsLeft;
  let current = null;        // clue activo
  const solved = new Set();

  const cellsOf = clue => Array.from({ length: clue.length }, (_, i) =>
    clue.dir === 'A' ? `${clue.row},${clue.col + i}` : `${clue.row + i},${clue.col}`);

  // ---- cuadrícula ----
  const grid = h('div.cw-grid', { style: { gridTemplateColumns: `repeat(${d.cols}, var(--cell))` }, role: 'grid', 'aria-label': 'Crucigrama' });
  // El tamaño de celda del CSS está pensado para 15 columnas: se escala para que quepa la misma anchura total.
  if (d.cols > 15) {
    const k = 15 / d.cols;
    grid.style.setProperty('--cell', `clamp(${(19 * k).toFixed(1)}px, ${(5.4 * k).toFixed(2)}vw, ${Math.floor(34 * k)}px)`);
  }
  const numbers = {};
  d.clues.forEach(c => { numbers[`${c.row},${c.col}`] = c.number; });
  d.clues.forEach(c => cellsOf(c).forEach(k => { (cells[k] ??= { words: [] }).words.push(c.id); }));

  for (let r = 0; r < d.rows; r++) {
    for (let c = 0; c < d.cols; c++) {
      const k = `${r},${c}`;
      if (!cells[k]) { grid.append(h('div.cw-cell', { 'aria-hidden': 'true' })); continue; }
      const input = h('input', { maxlength: 1, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, 'aria-label': `Fila ${r + 1}, columna ${c + 1}` });
      input.value = saved[k] || '';
      const el = h('div.cw-cell.white', numbers[k] ? h('span.num', String(numbers[k])) : null, input);
      cells[k].input = input; cells[k].el = el;
      input.addEventListener('mousedown', e => {
        if (document.activeElement === input && cells[k].words.length > 1) {
          e.preventDefault();
          const other = cells[k].words.find(id => id !== current?.id);
          select(byId[other], k);
        }
      });
      input.addEventListener('focus', () => {
        if (!current || !cellsOf(current).includes(k)) select(byId[cells[k].words[0]], k);
        else highlight(k);
      });
      input.addEventListener('keydown', e => onKey(e, k));
      input.addEventListener('input', () => {
        const v = input.value.replace(/[^a-zA-ZñÑ]/g, '').slice(-1).toUpperCase();
        input.value = v;
        el.classList.remove('good');
        persist();
        if (v) move(k, 1);
      });
      grid.append(el);
    }
  }

  // ---- pistas ----
  const clueNow = h('div.cw-clue-now', { 'aria-live': 'polite' }, 'Toca una casilla para empezar.');
  const listItem = {};
  const makeList = dir => h('ol', d.clues.filter(c => c.dir === dir).map(c => {
    const li = h('li', h('button', { type: 'button', onclick: () => { select(c); cells[cellsOf(c)[0]].input.focus(); } },
      h('strong', `${c.number}. `), `${c.clue} (${c.length})`));
    listItem[c.id] = li;
    return li;
  }));

  const hintBtn = h('button.btn', { type: 'button', onclick: hint }, `💡 Pista de letra (${hintsLeft})`);
  const checkBtn = h('button.btn.primary', { type: 'button', onclick: check }, 'Comprobar');

  root.append(
    h('p.game-intro', game.intro),
    h('div.cw-layout',
      h('div.cw-scroll', grid),
      h('div',
        clueNow,
        h('div.btn-row', { style: { marginTop: 0, marginBottom: '10px' } }, checkBtn, hintBtn),
        h('div.cw-clues', h('h4', 'Horizontales'), makeList('A'), h('h4', 'Verticales'), makeList('D')),
      ),
    ),
  );

  if (game.completed) {
    d.clues.forEach(c => cellsOf(c).forEach((k, i) => { cells[k].input.value = c.answer[i]; cells[k].el.classList.add('good'); }));
    d.clues.forEach(c => listItem[c.id].classList.add('solved'));
    checkBtn.disabled = hintBtn.disabled = true;
  }

  function persist() {
    const data = {};
    for (const [k, c] of Object.entries(cells)) if (c.input.value) data[k] = c.input.value;
    store.set(saveKey, data);
  }

  function select(clue, focusKey) {
    current = clue;
    Object.values(listItem).forEach(li => li.classList.remove('current'));
    listItem[clue.id].classList.add('current');
    clueNow.textContent = `${clue.number} ${clue.dir === 'A' ? 'horizontal' : 'vertical'}: ${clue.clue} (${clue.length})`;
    highlight(focusKey);
  }

  function highlight(activeKey) {
    Object.values(cells).forEach(c => c.el.classList.remove('in-word', 'active'));
    if (!current) return;
    cellsOf(current).forEach(k => cells[k].el.classList.add('in-word'));
    if (activeKey && cells[activeKey]) cells[activeKey].el.classList.add('active');
  }

  function move(k, step) {
    if (!current) return;
    const ks = cellsOf(current);
    const i = ks.indexOf(k) + step;
    if (i >= 0 && i < ks.length) cells[ks[i]].input.focus();
  }

  function onKey(e, k) {
    const [r, c] = k.split(',').map(Number);
    const go = (dr, dc) => {
      e.preventDefault();
      let rr = r + dr, cc = c + dc;
      while (rr >= 0 && cc >= 0 && rr < d.rows && cc < d.cols) {
        if (cells[`${rr},${cc}`]) {
          const target = `${rr},${cc}`;
          const dir = dr === 0 ? 'A' : 'D';
          const clue = cells[target].words.map(id => byId[id]).find(x => x.dir === dir) || byId[cells[target].words[0]];
          select(clue, target);
          cells[target].input.focus();
          return;
        }
        rr += dr; cc += dc;
      }
    };
    if (e.key === 'ArrowRight') go(0, 1);
    else if (e.key === 'ArrowLeft') go(0, -1);
    else if (e.key === 'ArrowDown') go(1, 0);
    else if (e.key === 'ArrowUp') go(-1, 0);
    else if (e.key === 'Backspace' && !cells[k].input.value) { e.preventDefault(); move(k, -1); }
    else if (e.key === 'Enter') { e.preventDefault(); check(); }
  }

  function currentText(clue) {
    return cellsOf(clue).map(k => cells[k].input.value || ' ').join('');
  }

  async function hint() {
    if (!current) { toast('Elige primero una palabra'); return; }
    if (hintsLeft <= 0) { toast('No te quedan pistas'); return; }
    const res = await api.post(`/crossword/${phaseId}/${game.id}/hint`, { wordId: current.id, current: currentText(current) });
    hintsLeft = res.hintsLeft;
    hintBtn.textContent = `💡 Pista de letra (${hintsLeft})`;
    if (res.index < 0) { toast('Esa palabra ya está bien'); return; }
    const k = cellsOf(current)[res.index];
    cells[k].input.value = res.letter;
    cells[k].el.classList.add('good');
    persist();
  }

  async function check() {
    const entries = Object.fromEntries(d.clues.map(c => [c.id, currentText(c).replace(/ /g, '')]));
    const res = await api.post(`/crossword/${phaseId}/${game.id}/check`, { entries });
    let ok = 0;
    Object.values(cells).forEach(c => c.el.classList.remove('bad'));
    for (const c of d.clues) {
      const right = res.results[c.id];
      const full = !currentText(c).includes(' ');
      if (right) { ok++; solved.add(c.id); listItem[c.id].classList.add('solved'); cellsOf(c).forEach(k => cells[k].el.classList.add('good')); }
      else if (full) cellsOf(c).forEach(k => { if (!cells[k].el.classList.contains('good')) cells[k].el.classList.add('bad'); });
    }
    setTimeout(() => Object.values(cells).forEach(c => c.el.classList.remove('bad')), 1600);
    if (res.complete) {
      checkBtn.disabled = hintBtn.disabled = true;
      onComplete('¡Crucigrama completado!');
    } else toast(`${ok} de ${d.clues.length} palabras correctas`);
  }
}
