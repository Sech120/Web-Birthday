import { h, toast } from '../ui.js';
import { api } from '../api.js';

const ZOOMS = [5, 3.4, 2.4, 1.7, 1.25, 1];

export function renderFramed(root, { phaseId, game, onComplete, reload }) {
  const d = game.data;
  const base = `/framed/${phaseId}/${game.id}`;
  const wasCompleted = game.completed;
  const rounds = d.rounds;
  let cur = Math.max(0, rounds.findIndex(r => !r.done));
  if (rounds.every(r => r.done)) cur = 0;
  let viewFrame = null;

  const listId = `fr-options-${game.id}`;
  const datalist = h('datalist', { id: listId }, d.options.map(o => h('option', { value: o })));
  const nav = h('div.fr-rounds', { role: 'group', 'aria-label': 'Juegos' });
  const body = h('div');
  const summary = h('div');
  root.append(h('p.game-intro', game.intro), datalist, nav, body, summary);
  draw();

  function frameUrl(r, n) { return r.mode === 'frames' ? r.frames[Math.min(n, r.frames.length) - 1] : r.image; }
  function available(r) { return r.done ? 6 : Math.min(r.attempts + 1, 6); }

  function drawNav() {
    nav.replaceChildren(...rounds.map((r, i) => h('button', {
      type: 'button', 'aria-current': i === cur ? 'true' : 'false',
      'aria-label': `Juego ${i + 1}${r.done ? (r.solved ? ', acertado' : ', fallado') : ''}`,
      class: r.done ? (r.solved ? 'won' : 'lost') : '',
      onclick: () => { cur = i; viewFrame = null; draw(); },
    }, String(i + 1))));
  }

  function stage(r, n) {
    const box = h('div.fr-stage');
    if (r.mode === 'missing') {
      box.append(h('div.missing', h('p', `Falta la captura de este juego.`), h('p.muted', `Pon los 6 fotogramas en media/framed/${r.id}/ (1.png … 6.png) y añádelos a «frames» en data/fase2-videojuegos.json.`)));
    } else if (r.mode === 'frames') {
      box.append(h('img', { src: frameUrl(r, n), alt: `Fotograma ${n}` }));
    } else {
      const z = ZOOMS[n - 1];
      const [fx, fy] = r.focus;
      const pos = v => z === 1 ? 50 : Math.min(100, Math.max(0, ((v * z - 0.5) / (z - 1)) * 100));
      box.append(h('div.zoom', {
        role: 'img', 'aria-label': `Fotograma ${n}`,
        style: { backgroundImage: `url("${frameUrl(r, 1)}")`, backgroundSize: `${z * 100}%`, backgroundPosition: `${pos(fx)}% ${pos(fy)}%` },
      }));
    }
    return box;
  }

  function draw() {
    drawNav();
    const r = rounds[cur];
    const n = viewFrame ?? available(r);
    const frames = h('div.fr-frames', { role: 'group', 'aria-label': 'Fotogramas' }, [1, 2, 3, 4, 5, 6].map(i => h('button', {
      type: 'button', disabled: i > available(r), 'aria-pressed': i === n ? 'true' : 'false',
      onclick: () => { viewFrame = i; draw(); },
    }, String(i))));

    const parts = [
      h('p.muted', `Juego ${cur + 1} de ${rounds.length} · intento ${Math.min(r.attempts + 1, 6)} de 6`),
      stage(r, n), frames,
    ];
    if (r.guesses.length) parts.push(h('ul.fr-guesses', r.guesses.map((g, i) =>
      h('li', { class: r.solved && i === r.guesses.length - 1 ? 'hit' : '' }, `${r.solved && i === r.guesses.length - 1 ? '✓' : '✗'} ${g}`))));

    if (r.done) {
      parts.push(h('div.feedback', { class: r.solved ? 'ok' : 'ko' },
        h('strong', r.solved ? `¡Sí! Era ${r.answer}. ` : `Era ${r.answer}. `), r.fact || ''));
      const next = rounds.findIndex((x, i) => !x.done && i !== cur);
      if (next >= 0) parts.push(h('div.btn-row', h('button.btn.gold', { type: 'button', onclick: () => { cur = next; viewFrame = null; draw(); } }, 'Siguiente juego')));
    } else {
      const input = h('input.text-input', { type: 'text', list: listId, placeholder: 'Escribe el nombre del juego…', 'aria-label': 'Nombre del juego', autocomplete: 'off' });
      const go = h('button.btn.primary', { type: 'submit' }, 'Adivinar');
      const skip = h('button.btn', { type: 'button', onclick: () => send('') }, 'Saltar');
      parts.push(h('form', { onsubmit: e => { e.preventDefault(); if (input.value.trim()) send(input.value); } }, h('div.fr-form', input, go, skip)));
      setTimeout(() => input.focus({ preventScroll: true }), 0);
    }
    body.replaceChildren(...parts);
    drawSummary();
  }

  async function send(guess) {
    const r = rounds[cur];
    const res = await api.post(`${base}/guess`, { roundId: r.id, guess });
    Object.assign(r, { attempts: res.attempts, solved: res.solved, done: res.done, guesses: res.guesses, answer: res.answer, fact: res.fact });
    viewFrame = null;
    if (!res.done && guess) toast('No es ese. Aquí tienes otro fotograma…');
    draw();
    if (res.finished && res.passed) onComplete(`¡${res.solvedCount} de ${rounds.length} juegos acertados!`);
  }

  function drawSummary() {
    if (!rounds.every(r => r.done)) { summary.replaceChildren(); return; }
    const solved = rounds.filter(r => r.solved).length;
    if (wasCompleted || solved >= d.pass) {
      summary.replaceChildren(h('div.feedback.ok', h('strong', `${solved} de ${rounds.length} acertados. `), 'Prueba superada.'));
    } else {
      summary.replaceChildren(h('div.feedback.ko',
        h('p', h('strong', `${solved} de ${rounds.length}. `), `Necesitas al menos ${d.pass}. Puedes volver a empezar (ya conoces algunos… 😉).`),
        h('button.btn.primary', { type: 'button', onclick: async () => { await api.post(`${base}/reset`); reload(); } }, 'Volver a empezar')));
    }
  }
}
