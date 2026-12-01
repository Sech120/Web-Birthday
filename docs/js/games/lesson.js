import { h } from '../ui.js';
import { api } from '../api.js';

export function renderLesson(root, { phaseId, game, onComplete }) {
  const d = game.data;
  const btn = h('button.btn.primary', { type: 'button', disabled: game.completed, onclick: async () => {
    btn.disabled = true;
    await api.post(`/lesson/${phaseId}/${game.id}/done`);
    onComplete('Instrucción completada. ¡Al examen!');
  } }, game.completed ? 'Instrucción completada' : d.ackText);

  root.append(
    h('p.game-intro', game.intro),
    h('div.lesson', d.sections.map(s => h('section', h('h3', s.title), h('div', { html: s.html })))),
    h('div.btn-row', btn),
  );
}
