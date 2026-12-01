import { h, img } from '../ui.js';
import { api } from '../api.js';

export function renderQuiz(root, { phaseId, game, onComplete, reload }) {
  const d = game.data;
  const wasCompleted = game.completed;
  const qs = d.questions;
  const base = `/quiz/${phaseId}/${game.id}`;
  const progress = h('div.quiz-progress', { 'aria-hidden': 'true' });
  const stage = h('div', { 'aria-live': 'polite' });
  root.append(h('p.game-intro', game.intro), progress, stage);

  let index = game.completed ? qs.length : qs.findIndex(q => !q.answered);
  if (index < 0) index = qs.length;
  draw();

  function drawProgress() {
    progress.replaceChildren(...qs.map((q, i) => h('span', {
      class: q.answered ? (q.correct ? 'ok' : 'ko') : (i === index ? 'now' : ''),
    })));
  }

  function draw() {
    drawProgress();
    if (index >= qs.length) return drawEnd();
    const q = qs[index];
    const head = [
      h('p.muted', `Pregunta ${index + 1} de ${qs.length}`),
      h('p.quiz-q', q.text),
      q.image ? img(q.image, 'Foto de la pregunta', 'quiz-img', `No se ha podido cargar la foto (${q.image}). Lee bien la descripción del enunciado.`) : null,
    ];
    if (q.type === 'text') {
      const input = h('input.text-input', { type: 'text', placeholder: 'Tu respuesta', 'aria-label': 'Tu respuesta' });
      const send = h('button.btn.primary', { type: 'submit' }, 'Responder');
      const form = h('form', { onsubmit: async e => {
        e.preventDefault();
        if (!input.value.trim()) return;
        send.disabled = input.disabled = true;
        const res = await api.post(`${base}/answer`, { index, text: input.value });
        afterAnswer(q, res, form);
      } }, h('div.fr-form', input, send));
      stage.replaceChildren(...head.filter(Boolean), form);
      input.focus();
    } else {
      const buttons = q.options.map((o, i) => h('button.option', { type: 'button', onclick: async () => {
        buttons.forEach(b => b.disabled = true);
        const res = await api.post(`${base}/answer`, { index, option: i });
        buttons[res.correctOption]?.classList.add('correct');
        if (!res.correct) buttons[i].classList.add('wrong');
        afterAnswer(q, res, null);
      } }, o));
      stage.replaceChildren(...head.filter(Boolean), h('div.options', buttons));
      buttons[0]?.focus({ preventScroll: true });
    }
  }

  function afterAnswer(q, res, form) {
    q.answered = true; q.correct = res.correct;
    drawProgress();
    const fb = h('div.feedback', { class: res.correct ? 'ok' : 'ko' },
      h('strong', res.correct ? '¡Correcto! ' : (res.correctText ? `No era eso: «${res.correctText}». ` : 'Nope. ')),
      res.explanation || '');
    const next = h('button.btn.gold', { type: 'button', onclick: () => { index++; draw(); } },
      index + 1 < qs.length ? 'Siguiente pregunta' : 'Ver resultado');
    stage.append(fb, h('div.btn-row', next));
    next.focus({ preventScroll: true });
  }

  function drawEnd() {
    const score = qs.filter(q => q.correct).length;
    const passed = game.completed || score >= d.pass;
    const children = [
      h('p.muted', 'Resultado'),
      wasCompleted ? null : h('p.score-big', `${score} / ${qs.length}`),
    ];
    if (passed) {
      children.push(h('p', wasCompleted ? 'Esta prueba ya la tienes superada.' : `¡Superado! Necesitabas ${d.pass}.`));
      stage.replaceChildren(...children.filter(Boolean));
      if (!wasCompleted) onComplete(score === qs.length ? '¡Pleno! Ni un fallo.' : '¡Prueba superada!');
    } else {
      children.push(
        h('p', `Necesitas ${d.pass} aciertos. Te has quedado a ${d.pass - score}. Sin presión: puedes repetirlo.`),
        h('div.btn-row', h('button.btn.primary', { type: 'button', onclick: async () => { await api.post(`${base}/reset`); reload(); } }, 'Volver a intentarlo')),
      );
      stage.replaceChildren(...children.filter(Boolean));
    }
  }
}
