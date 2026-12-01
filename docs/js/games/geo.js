import { h, img, lightbox } from '../ui.js';
import { api } from '../api.js';

const QUESTIONS = { ciudad: '¿Qué ciudad es?', festival: '¿Qué festival es?', pais: '¿Qué país es?' };
const PLACEHOLDERS = { ciudad: 'Escribe la ciudad', festival: 'Escribe el festival', pais: 'Escribe el país' };

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function renderGeo(root, { phaseId, game, onComplete, reload }) {
  const d = game.data;
  const base = `/geo/${phaseId}/${game.id}`;
  const wasCompleted = game.completed;
  // Primero las ya respondidas (en su orden), después las pendientes barajadas.
  const order = [...d.rounds.filter(r => r.done), ...shuffle(d.rounds.filter(r => !r.done))];
  let index = order.findIndex(r => !r.done);
  if (index < 0) index = order.length;

  const progress = h('div.quiz-progress', { 'aria-hidden': 'true' });
  const stage = h('div', { 'aria-live': 'polite' });
  root.append(h('p.game-intro', game.intro), progress, stage);
  draw();

  function drawProgress() {
    progress.replaceChildren(...order.map((r, i) => h('span', {
      class: r.done ? (r.correct ? 'ok' : 'ko') : (i === index ? 'now' : ''),
    })));
  }

  function draw() {
    drawProgress();
    if (index >= order.length) return drawEnd();
    const r = order[index];
    const src = r.img;
    const photo = img(src, 'Foto que hay que adivinar', 'geo-photo', `No se encuentra esta foto (${src || `media/geo/${r.id}.jpg`}).`);
    photo.addEventListener('click', () => lightbox(src));

    const input = h('input.text-input', { type: 'text', autocomplete: 'off', placeholder: PLACEHOLDERS[r.ask] || 'Tu respuesta', 'aria-label': QUESTIONS[r.ask] || 'Tu respuesta' });
    const send = h('button.btn.primary', { type: 'submit' }, 'Responder');
    const result = h('div.geo-result');
    const form = h('form', { onsubmit: async e => {
      e.preventDefault();
      if (!input.value.trim()) { input.focus(); return; }
      send.disabled = input.disabled = true;
      const res = await api.post(`${base}/guess`, { roundId: r.id, text: input.value });
      Object.assign(r, { done: true, correct: res.correct, guess: input.value.trim(), answer: res.answer, fact: res.fact });
      drawProgress();
      const next = h('button.btn.gold', { type: 'button', onclick: () => { index++; draw(); } },
        index + 1 < order.length ? 'Siguiente foto' : 'Ver resultado');
      result.replaceChildren(
        h('div.feedback', { class: res.correct ? 'ok' : 'ko' },
          h('strong', res.correct ? '¡Correcto! ' : `No era eso: era ${res.answer}. `),
          res.correct && res.answer ? `${res.answer}. ` : '', res.fact || ''),
        h('div.btn-row', next));
      next.focus({ preventScroll: true });
    } }, h('div.fr-form', input, send));

    stage.replaceChildren(
      h('p.muted', `Foto ${index + 1} de ${order.length}`),
      h('div.geo-layout',
        h('div', photo, h('p.muted', 'Toca la foto para verla en grande.')),
        h('div', h('p.quiz-q', QUESTIONS[r.ask] || '¿Dónde es?'), form, result)),
    );
    input.focus({ preventScroll: true });
  }

  function drawEnd() {
    const score = order.filter(r => r.correct).length;
    const passed = wasCompleted || score >= d.pass;
    const list = h('ul', order.map(r => h('li',
      `${r.correct ? '✓' : '✗'} ${QUESTIONS[r.ask] || ''} ${r.answer}`, r.guess && !r.correct ? h('span.muted', ` (dijiste «${r.guess}»)`) : null)));
    const parts = [h('p.muted', 'Resultado'), h('p.score-big', `${score} / ${order.length}`), list];
    if (passed) {
      parts.push(h('div.feedback.ok', h('strong', wasCompleted ? 'Esta prueba ya la tienes superada.' : `¡Superado! Necesitabas ${d.pass}.`)));
      stage.replaceChildren(...parts);
      if (!wasCompleted) onComplete(score === order.length ? '¡Pleno! Te acuerdas de todo.' : '¡Prueba superada!');
    } else {
      parts.push(h('div.feedback.ko', h('strong', `Necesitas ${d.pass} aciertos. `), 'Puedes repetirlo: las fotos saldrán en otro orden.'),
        h('div.btn-row', h('button.btn.primary', { type: 'button', onclick: async () => { await api.post(`${base}/reset`); reload(); } }, 'Volver a intentarlo')));
      stage.replaceChildren(...parts);
    }
  }
}
