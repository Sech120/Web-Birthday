import { h, toast, store } from '../ui.js';
import { api } from '../api.js';

export function renderLogic(root, { phaseId, game, onComplete }) {
  const d = game.data;
  const key = `logic:${phaseId}:${game.id}`;
  const st = store.get(key, { marks: {}, used: [], answer: {} });
  const save = () => store.set(key, st);

  // ---- pistas (se pueden tachar al usarlas) ----
  const clues = h('ol.clues', d.clues.map((c, i) => {
    const li = h('li', { tabindex: '0', title: 'Clic para tachar', class: st.used.includes(i) ? 'used' : '' }, c);
    const toggle = () => {
      li.classList.toggle('used');
      st.used = li.classList.contains('used') ? [...st.used, i] : st.used.filter(x => x !== i);
      save();
    };
    li.addEventListener('click', toggle);
    li.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    return li;
  }));

  // ---- cuadrícula de deducción ----
  const cycle = { '': 'x', x: 'v', v: '' };
  const symbol = { '': '', x: '✗', v: '✓' };
  const head1 = h('tr', h('th', { rowspan: 2 }, d.rowLabel), d.categories.map((c, ci) => h('th.cat', { colspan: c.options.length, class: ci ? 'sep' : '' }, c.name)));
  const head2 = h('tr', d.categories.flatMap((c, ci) => c.options.map((o, oi) => h('th.vert', { class: ci && !oi ? 'sep' : '' }, o))));
  const rows = d.rows.map(row => h('tr', h('th', row), d.categories.flatMap((c, ci) => c.options.map((o, oi) => {
    const id = `${row}|${ci}|${o}`;
    const td = h('td', { class: [st.marks[id] || '', ci && !oi ? 'sep' : ''].join(' ') });
    const btn = h('button', { type: 'button', 'aria-label': `${row} · ${o}: ${st.marks[id] === 'v' ? 'sí' : st.marks[id] === 'x' ? 'no' : 'sin marcar'}` }, symbol[st.marks[id] || '']);
    btn.addEventListener('click', () => {
      const next = cycle[st.marks[id] || ''];
      st.marks[id] = next;
      td.classList.remove('x', 'v');
      if (next) td.classList.add(next);
      btn.textContent = symbol[next];
      btn.setAttribute('aria-label', `${row} · ${o}: ${next === 'v' ? 'sí' : next === 'x' ? 'no' : 'sin marcar'}`);
      save();
    });
    td.append(btn);
    return td;
  }))));
  const grid = h('div.lg-wrap', h('table.lg-grid', h('thead', head1, head2), h('tbody', rows)));

  // ---- tabla de respuesta ----
  const selects = {};
  const answerTable = h('table.answer-table',
    h('thead', h('tr', h('th', d.rowLabel), d.categories.map(c => h('th', c.name)))),
    h('tbody', d.rows.map(row => h('tr', h('th', row), d.categories.map((c, ci) => {
      const sel = h('select', { 'aria-label': `${row}: ${c.name}` }, h('option', { value: '' }, '—'), c.options.map(o => h('option', { value: o }, o)));
      const pre = game.completed ? d.solution?.[row]?.[ci] : st.answer[row]?.[ci];
      if (pre) sel.value = pre;
      sel.addEventListener('change', () => { (st.answer[row] ??= [])[ci] = sel.value; save(); });
      (selects[row] ??= [])[ci] = sel;
      return h('td', { 'data-label': c.name }, sel);
    })))));

  const result = h('div', { 'aria-live': 'polite' });
  const checkBtn = h('button.btn.primary', { type: 'button', onclick: check }, 'Enviar informe');
  const clearBtn = h('button.btn', { type: 'button', onclick: () => {
    if (!confirm('¿Borrar todas las marcas de la cuadrícula?')) return;
    st.marks = {}; save();
    grid.querySelectorAll('td').forEach(td => { td.classList.remove('x', 'v'); const b = td.querySelector('button'); if (b) b.textContent = ''; });
  } }, 'Limpiar cuadrícula');
  if (game.completed) checkBtn.disabled = true;

  root.append(
    h('p.game-intro', game.intro),
    h('div.logic-layout',
      h('div.panel', h('h3', 'La historia'), h('p', d.story), h('h3', 'Notas recuperadas'), clues),
      h('div.panel', h('h3', 'Cuadrícula de deducción'), h('p.muted', 'Clic en una casilla: ✗ → ✓ → vacía. Es solo tu borrador.'), grid, h('div.btn-row', clearBtn)),
      h('div.panel', h('h3', 'Informe final'), h('div.lg-wrap', answerTable), h('div.btn-row', checkBtn), result),
    ),
  );

  async function check() {
    const answer = Object.fromEntries(d.rows.map(row => [row, d.categories.map((_, ci) => selects[row][ci].value)]));
    if (Object.values(answer).some(v => v.includes(''))) { toast('Rellena toda la tabla antes de enviar el informe'); return; }
    const res = await api.post(`/logic/${phaseId}/${game.id}/check`, { answer });
    if (res.complete) {
      result.replaceChildren(h('div.feedback.ok', h('strong', '¡Cuaderno reconstruido! '), 'Eres toda una detective submarina.'));
      checkBtn.disabled = true;
      onComplete('¡Misión cumplida!');
    } else {
      result.replaceChildren(h('div.feedback.ko', h('strong', `${res.correctCount} de ${res.total} datos correctos. `), 'Revisa las notas y vuelve a intentarlo.'));
    }
  }
}
