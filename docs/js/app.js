import { h, tiles, toast, confetti, img } from './ui.js';
import { api } from './api.js';
import { renderCrossword } from './games/crossword.js';
import { renderQuiz } from './games/quiz.js';
import { renderFramed } from './games/framed.js';
import { renderLogic } from './games/logic.js';
import { renderLesson } from './games/lesson.js';
import { renderGeo } from './games/geo.js';

const main = document.getElementById('main');
const renderers = { crossword: renderCrossword, quiz: renderQuiz, framed: renderFramed, logic: renderLogic, lesson: renderLesson, geo: renderGeo };
const statusText = { locked: 'Bloqueada', available: 'Por jugar', completed: 'Completada' };
let state = null;

window.addEventListener('hashchange', route);
route();

async function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  main.replaceChildren(h('p.loading', 'Cargando…'));
  try {
    state = await api.get('/state');
    drawTestbar();
    if (parts[0] === 'fase') await phasePage(parts[1], parts[2]);
    else if (parts[0] === 'guia') await guidePage(parts[1]);
    else if (parts[0] === 'final') await finalPage();
    else homePage();
  } catch (e) {
    if (e.locked) { location.hash = '#/'; return; }
    main.replaceChildren(h('div.panel', h('h2', 'Algo no ha ido bien'), h('p', e.message), h('a.btn', { href: '#/' }, 'Volver al tablero')));
  }
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

// ============================================================
// Portada y tablero
// ============================================================
function homePage() {
  const hero = h('section.hero',
    h('p.hero-kicker', 'Feliz cumpleaños'),
    h('div.hero-row', tiles('MARINA', { numbered: true }), tiles('27', { cls: 'hero-27', gold: [0, 1] })),
    h('p.hero-intro', 'Te he preparado un cuaderno de pasatiempos muy especial: cuatro fases sobre las cosas que más nos gustan. Cada fase te da un número. Con los cuatro, abrirás el candado final.'),
  );

  const board = h('ol.board');
  state.phases.forEach((p, i) => {
    const locked = p.status === 'locked';
    const content = [
      h('span.icon', { 'aria-hidden': 'true' }, p.icon),
      h('div', h('div.sub', p.subtitle), h('h3', p.title)),
      p.status === 'completed'
        ? h('span.status.completed', tiles(p.fragment, { cls: 'small', gold: [0] }))
        : h('span.status', { class: p.status }, statusText[p.status]),
    ];
    if (i > 0) board.append(h('li.board-path', { 'aria-hidden': 'true' }));
    board.append(h('li', locked
      ? h('div.board-item.locked', { 'aria-label': `${p.title}: bloqueada` }, content)
      : h('a.board-item', { href: `#/fase/${p.id}`, class: p.status }, content)));
  });

  board.append(h('li.board-path', { 'aria-hidden': 'true' }));
  const finalContent = [
    h('span.icon', { 'aria-hidden': 'true' }, '🎁'),
    h('div', h('div.sub', 'Final'), h('h3', 'El candado')),
    h('span.status', { class: state.final.unlocked ? 'completed' : state.final.available ? 'available' : '' },
      state.final.unlocked ? 'Abierto' : state.final.available ? 'Ábrelo' : 'Necesitas los 4 números'),
  ];
  board.append(h('li', state.final.available
    ? h('a.board-item.final', { href: '#/final' }, finalContent)
    : h('div.board-item.locked', finalContent)));

  main.replaceChildren(hero, h('h2.section-title', 'El tablero'), board);
}

// ============================================================
// Página de fase
// ============================================================
async function phasePage(phaseId, gameId) {
  const phase = await api.get(`/phase/${phaseId}`);
  const games = phase.games;
  let current = games.find(g => g.id === gameId && g.status !== 'locked')
    ?? games.find(g => g.status === 'available')
    ?? games[games.length - 1];

  const head = h('header.phase-head',
    h('a.back', { href: '#/' }, '← Tablero'),
    h('div.sub', `${phase.subtitle} · ${phase.icon}`),
    tiles(phase.id.toUpperCase(), { cls: 'small', numbered: true }),
    h('h2', phase.title),
    h('p.phase-intro', phase.intro),
  );

  const steps = h('ol.steps', { 'aria-label': 'Pruebas de esta fase' }, games.map(g => h('li', h('button', {
    type: 'button', disabled: g.status === 'locked', class: g.status === 'completed' ? 'done' : '',
    'aria-current': g.id === current.id ? 'step' : 'false',
    onclick: () => { location.hash = `#/fase/${phase.id}/${g.id}`; },
  }, g.title))));

  const gameBox = h('div.panel');
  const after = h('div');
  main.replaceChildren(head, steps, gameBox, after);

  if (phase.status === 'completed') after.append(rewardPanel(phase));
  await drawGame();

  async function drawGame() {
    const game = await api.get(`/game/${phase.id}/${current.id}`);
    gameBox.replaceChildren(h('h3', game.title));
    const render = renderers[game.type];
    if (!render) { gameBox.append(h('p', `Tipo de juego desconocido: ${game.type}`)); return; }
    render(gameBox, {
      phaseId: phase.id,
      game,
      reload: () => route(),
      onComplete: msg => completed(msg),
    });
    if (game.download) gameBox.append(downloadPanel(game.download));
  }

  async function completed(msg) {
    confetti();
    if (msg) toast(msg);
    const finished = await api.get(`/game/${phase.id}/${current.id}`);
    if (finished.download && !gameBox.querySelector('.download')) gameBox.append(downloadPanel(finished.download));
    const updated = await api.get(`/phase/${phase.id}`);
    // refresca los pasos
    updated.games.forEach((g, i) => {
      const b = steps.children[i].firstChild;
      b.disabled = g.status === 'locked';
      b.classList.toggle('done', g.status === 'completed');
    });
    if (updated.status === 'completed') {
      after.replaceChildren(rewardPanel(updated));
      if (updated.completionMessage) setTimeout(() => announce(updated), 700);
      else setTimeout(() => after.scrollIntoView({ behavior: 'smooth', block: 'start' }), 900);
    } else {
      const next = updated.games.find(g => g.status === 'available');
      if (next) after.replaceChildren(h('div.panel', h('p', h('strong', 'Siguiente prueba: '), next.title),
        h('a.btn.gold', { href: `#/fase/${phase.id}/${next.id}` }, 'Continuar')));
    }
  }
}

function downloadPanel(dl) {
  return h('section.panel.download',
    h('h3', '📄 ' + dl.title),
    dl.text ? h('p', dl.text) : null,
    h('div.btn-row', h('a.btn.primary', { href: dl.url, download: '' }, dl.button)),
  );
}

/** Mensaje destacado de la fase (regalo o descarga), con su botón de descarga si lo hay. */
function phaseMessage(phase) {
  if (!phase.completionMessage) return null;
  return h('div.phase-message',
    h('p', (phase.download ? '📄 ' : '🎁 ') + phase.completionMessage),
    phase.download ? h('a.btn.primary', { href: phase.download.url, download: '' }, phase.download.button) : null);
}

/** Ventana que aparece justo al completar la fase. */
function announce(phase) {
  const close = () => { box.remove(); document.getElementById('main')?.querySelector('.reward')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const ok = h('button.btn.gold', { type: 'button', onclick: close }, '¡Genial!');
  const box = h('div.announce', { role: 'dialog', 'aria-modal': 'true', 'aria-label': phase.completionMessage, onclick: e => { if (e.target === box) close(); } },
    h('div.announce-card',
      h('p.announce-kicker', phase.completionText),
      phaseMessage(phase),
      h('div.btn-row', { style: { justifyContent: 'center' } }, ok)));
  document.body.append(box);
  confetti(3000);
  ok.focus();
}

function rewardPanel(phase) {
  const idx = state.phases.findIndex(p => p.id === phase.id);
  const next = state.phases[idx + 1];
  return h('section.panel.reward',
    h('h2', phase.completionText),
    phaseMessage(phase),
    tiles(phase.fragment, { gold: [...phase.fragment].map((_, i) => i) }),
    h('p.muted', `Número de la fase ${idx + 1}. Lo verás también en el tablero.`),
    h('div.btn-row', { style: { justifyContent: 'center' } },
      phase.hasReward ? h('a.btn.primary', { href: `#/guia/${phase.id}` }, 'Abrir la guía de campo') : null,
      next ? h('a.btn.gold', { href: `#/fase/${next.id}` }, `Ir a ${next.title}`) : h('a.btn.gold', { href: '#/final' }, 'Ir al candado final'),
      h('a.btn', { href: '#/' }, 'Volver al tablero'),
    ),
  );
}

// ============================================================
// Guía de buceo (recompensa de la fase 3)
// ============================================================
async function guidePage(phaseId) {
  const g = await api.get(`/reward/${phaseId}`);
  const labels = { 'muy-probable': 'Muy probable', probable: 'Probable', 'con-suerte': 'Con suerte' };
  main.replaceChildren(
    h('a.back', { href: `#/fase/${phaseId}` }, '← Volver a la fase'),
    h('h2', g.title),
    h('p.phase-intro', g.intro),
    h('div.lesson.panel', g.sections.map(s => h('section', h('h3', s.title), h('div', { html: s.html })))),
    h('h2.section-title', g.speciesTitle),
    h('div.species', g.species.map(s => {
      const pic = img(s.img, s.name);
      pic.addEventListener('error', () => pic.replaceWith(h('div.noimg', '🐟')), { once: true });
      return h('article.sp-card', pic, h('div.body', h('h4', s.name), h('div.sci', s.scientific), h('span.badge', { class: s.likelihood }, labels[s.likelihood] || s.likelihood), h('p', s.note)));
    })),
    h('p.ending', g.closing),
    h('p.muted', { style: { textAlign: 'center' } }, 'Fotos: carpeta media/guia.'),
  );
}

// ============================================================
// Candado final y regalo
// ============================================================
async function finalPage() {
  const f = await api.get('/final');
  if (f.unlocked) return drawGift(f);

  const inputs = [];
  const lock = h('section.panel.lock',
    h('a.back', { href: '#/' }, '← Tablero'),
    h('h2', f.lockTitle),
    h('p', f.lockText),
  );
  const row = h('div.lock-inputs');
  f.slots.forEach((s, i) => {
    const inp = h('input', { inputmode: 'numeric', maxlength: Math.max(1, s.length), 'aria-label': `Número de ${s.title}`, autocomplete: 'off' });
    inp.addEventListener('input', () => { if (inp.value.length >= Math.max(1, s.length)) inputs[i + 1]?.focus(); });
    inp.addEventListener('keydown', e => { if (e.key === 'Backspace' && !inp.value) inputs[i - 1]?.focus(); });
    inputs.push(inp);
    row.append(h('label', h('span', { 'aria-hidden': 'true' }, s.icon), inp));
  });
  const btn = h('button.btn.primary', { type: 'submit' }, 'Abrir el candado');
  const form = h('form', { onsubmit: async e => {
    e.preventDefault();
    const res = await api.post('/final/unlock', { code: inputs.map(i => i.value).join('') });
    if (res.ok) { confetti(4000); setTimeout(() => route(), 600); }
    else { lock.classList.remove('shake'); void lock.offsetWidth; lock.classList.add('shake'); toast('Esa combinación no abre el candado'); }
  } }, row, btn);
  lock.append(form, h('p.muted', f.hint));
  main.replaceChildren(lock);
  inputs[0]?.focus();
}

function drawGift(f) {
  const g = f.gift;
  confetti(3500);
  main.replaceChildren(h('section',
    h('a.back', { href: '#/' }, '← Tablero'),
    h('div', { style: { display: 'flex', justifyContent: 'center', margin: '20px 0 30px' } }, tiles('FELIZ 27', { gold: [6, 7] })),
    h('h2', { style: { textAlign: 'center' } }, g.title),
    h('div.gift-box', h('p', { style: { whiteSpace: 'pre-line', fontSize: '1.3rem', textAlign: 'center', margin: 0 } }, g.message)),
  ));
}

// ============================================================
// Barra del modo pruebas
// ============================================================
function drawTestbar() {
  const bar = document.getElementById('testbar');
  if (!state.testMode) { bar.hidden = true; return; }
  bar.hidden = false;
  bar.replaceChildren(
    h('strong', '🧪 Modo pruebas'),
    h('button', { type: 'button', onclick: async () => {
      const r = await api.post('/test/skip');
      toast(r.skipped ? `Completado: ${r.skipped}` : 'No queda nada por saltar');
      route();
    } }, 'Completar minijuego actual'),
    h('button', { type: 'button', onclick: async () => {
      if (!confirm('¿Borrar todo el progreso?')) return;
      await api.post('/test/reset');
      location.hash = '#/'; route();
    } }, 'Reiniciar progreso'),
  );
}
