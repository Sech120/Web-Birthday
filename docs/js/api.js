// «Servidor» local: hace en el navegador lo que antes hacía la API de ASP.NET Core.
// - Lee el contenido del juego de data/*.json (relativo a la web, funciona en GitHub Pages).
// - Guarda el progreso en este navegador (localStorage): cada dispositivo lleva su propia partida.
// - Mantiene las mismas rutas (/state, /phase/…, /quiz/…/answer…) para que los minijuegos no cambien.
// No se conecta a ninguna API externa: todas las fotos están en la carpeta media/.

import { normalize, matches, geoHit } from './text.js';

const PREFIX = 'cm:';                // todo lo que guarda la web lleva este prefijo
const PROGRESS_KEY = PREFIX + 'progress';
const VERSION_KEY = 'cm-version';
const MAX_FRAMED = 6;

/** Modo pruebas: abre la web con ?pruebas (p. ej. https://usuario.github.io/repo/?pruebas). */
const TEST_MODE = new URLSearchParams(location.search).has('pruebas');

let C = null;            // contenido: { phases, final, unlockAll }
let loading = null;
let progress = null;

// ============================================================
// Contenido
// ============================================================
async function fetchJson(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`No se pudo leer ${path} (error ${res.status}).`);
  const text = await res.text();
  try { return JSON.parse(text); }
  catch (e) { throw new Error(`${path} tiene un error de formato JSON: ${e.message}`); }
}

function load() {
  if (C) return Promise.resolve(C);
  return loading ??= (async () => {
    const manifest = await fetchJson('data/fases.json');
    const [phases, final] = await Promise.all([
      Promise.all((manifest.fases || []).map(f => fetchJson(`data/${f}`))),
      fetchJson('data/final.json'),
    ]);
    phases.forEach(prepPhase);
    def(final, { lockTitle: '', lockText: '', hint: '', title: '', message: '' });
    resetIfNewVersion(manifest.version);
    progress = loadProgress();
    C = { phases, final, unlockAll: manifest.desbloquearTodo !== false };
    return C;
  })().finally(() => { loading = null; });
}

/** Rellena los campos que falten con sus valores por defecto. */
function def(obj, defaults) {
  for (const [k, v] of Object.entries(defaults)) if (obj[k] === undefined || obj[k] === null) obj[k] = v;
  return obj;
}

function prepPhase(p) {
  def(p, { id: '', title: '', subtitle: '', icon: '', intro: '', fragment: '', completionText: '', completionMessage: '', completionDownload: null, games: [], reward: null });
  p.fragment = String(p.fragment);
  for (const g of p.games) {
    def(g, { id: '', type: '', title: '', intro: '', passScore: null, download: null, rows: 0, cols: 0, words: [], maxHints: 6,
      questions: [], rounds: [], options: [], logic: null, sections: [], ackText: 'Entendido', photos: [] });
    if (g.download) def(g.download, { file: '', title: '', text: '', button: 'Descargar' });
    g.words.forEach(w => def(w, { answer: '', clue: '', row: 0, col: 0, dir: 'A' }));
    g.questions.forEach(q => def(q, { text: '', type: 'choice', options: [], correct: 0, accept: [], explanation: '', image: null }));
    g.rounds.forEach(r => def(r, { id: '', answer: '', accept: [], frames: [], image: null, focus: [0.5, 0.5], fact: '' }));
    g.photos.forEach(r => def(r, { id: '', file: '', ask: 'ciudad', accept: [], answer: '', fact: '' }));
    if (g.logic) def(g.logic, { story: '', rowLabel: '', rows: [], categories: [], clues: [], solution: {} });
    if (g.type === 'crossword') validateCrossword(g).forEach(m => console.warn(`Crucigrama ${g.id}: ${m}`));
  }
  if (p.reward) {
    def(p.reward, { title: '', intro: '', sections: [], species: [], speciesTitle: '', closing: '' });
    p.reward.species.forEach(s => def(s, { id: '', name: '', scientific: '', likelihood: 'probable', note: '', image: null }));
  }
}

function validateCrossword(g) {
  const problems = [];
  const cells = new Map();
  for (const w of g.words) {
    const ans = normalize(w.answer);
    for (let i = 0; i < ans.length; i++) {
      const [r, c] = w.dir === 'A' ? [w.row, w.col + i] : [w.row + i, w.col];
      if (r >= g.rows || c >= g.cols) { problems.push(`${w.answer} se sale de la cuadrícula`); break; }
      const k = `${r},${c}`;
      if (cells.has(k) && cells.get(k) !== ans[i]) problems.push(`${w.answer} choca en (${r},${c}): '${cells.get(k)}' vs '${ans[i]}'`);
      cells.set(k, ans[i]);
    }
  }
  return problems;
}

/** Ruta de un fichero dentro de media/ (vale con espacios y tildes en el nombre). */
const mediaUrl = path => 'media/' + String(path).split('/').map(encodeURIComponent).join('/');
const downloadUrl = file => 'descargas/' + encodeURIComponent(String(file).split(/[\\/]/).pop());

// ============================================================
// Progreso (en este navegador)
// ============================================================
function emptyProgress() {
  return { completedGames: [], quiz: {}, quizAttempts: {}, framed: {}, crosswordHints: {}, geo: {}, logicAttempts: 0, finalUnlocked: false, finalUnlockedAt: null };
}

function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(PROGRESS_KEY));
    if (saved && typeof saved === 'object') return def(saved, emptyProgress());
  } catch { }
  return emptyProgress();
}

function save() {
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress)); } catch { }
}

function update(fn) {
  const result = fn(progress);
  save();
  return result;
}

/** Borra todo lo guardado por la web en este navegador (progreso, letras del crucigrama, notas de la lógica…). */
function clearBrowser() {
  try { Object.keys(localStorage).filter(k => k.startsWith(PREFIX)).forEach(k => localStorage.removeItem(k)); } catch { }
}

/** Si cambia "version" en data/fases.json, todos los navegadores empiezan de cero. */
function resetIfNewVersion(version) {
  if (version === undefined || version === null) return;
  try {
    const v = String(version);
    if (localStorage.getItem(VERSION_KEY) === v) return;
    clearBrowser();
    localStorage.setItem(VERSION_KEY, v);
  } catch { }
}

// ============================================================
// Reglas de desbloqueo
// ============================================================
const key = (p, g) => `${p.id}/${g.id}`;
const gameDone = (p, g) => progress.completedGames.includes(key(p, g));
const phaseDone = p => p.games.every(g => gameDone(p, g));

function phaseStatus(p) {
  const i = C.phases.indexOf(p);
  if (!C.unlockAll && i > 0 && !phaseDone(C.phases[i - 1])) return 'locked';
  return phaseDone(p) ? 'completed' : 'available';
}

function gameStatus(p, g) {
  if (phaseStatus(p) === 'locked') return 'locked';
  if (gameDone(p, g)) return 'completed';
  const i = p.games.indexOf(g);
  if (!C.unlockAll && i > 0 && !gameDone(p, p.games[i - 1])) return 'locked';
  return 'available';
}

const finalAvailable = () => C.unlockAll || C.phases.every(phaseDone);

function complete(p, g) {
  if (!gameDone(p, g)) update(pr => pr.completedGames.push(key(p, g)));
}

const httpError = (status, msg) => Object.assign(new Error(msg || `Error ${status}`), { status, locked: status === 403 });
const getPhase = id => C.phases.find(p => p.id === id) || null;

/** La fase y el juego si existen, son de ese tipo y están desbloqueados. */
function playable({ phaseId, gameId }, type) {
  const p = getPhase(phaseId);
  const g = p?.games.find(x => x.id === gameId && x.type === type);
  if (!p || !g || gameStatus(p, g) === 'locked') throw httpError(403, 'Bloqueado');
  return { p, g };
}

const gamesView = p => p.games.map(g => ({ id: g.id, title: g.title, type: g.type, status: gameStatus(p, g) }));

// ============================================================
// Rutas (las mismas que tenía la API de ASP.NET Core)
// ============================================================
const routes = [];
const on = (method, pattern, handler) => routes.push({ method, parts: pattern.split('/').filter(Boolean), handler });

// ---------- Estado general ----------
on('GET', '/state', () => ({
  testMode: TEST_MODE,
  phases: C.phases.map(p => ({
    id: p.id, title: p.title, subtitle: p.subtitle, icon: p.icon,
    status: phaseStatus(p),
    fragment: phaseDone(p) ? p.fragment : null,
    games: gamesView(p),
  })),
  final: { available: finalAvailable(), unlocked: progress.finalUnlocked },
}));

on('GET', '/phase/:phaseId', ({ phaseId }) => {
  const p = getPhase(phaseId);
  if (!p) throw httpError(404, 'Esa fase no existe');
  const status = phaseStatus(p);
  if (status === 'locked') throw httpError(403);
  const done = status === 'completed';
  const dlGame = p.games.find(g => g.id === p.completionDownload && g.download);
  return {
    id: p.id, title: p.title, subtitle: p.subtitle, icon: p.icon, intro: p.intro,
    status,
    fragment: done ? p.fragment : null,
    completionText: done ? p.completionText : null,
    completionMessage: done && p.completionMessage ? p.completionMessage : null,
    download: done && dlGame ? { title: dlGame.download.title, button: dlGame.download.button, url: downloadUrl(dlGame.download.file) } : null,
    hasReward: !!p.reward,
    games: gamesView(p),
  };
});

// Vista de un minijuego
on('GET', '/game/:phaseId/:gameId', ({ phaseId, gameId }) => {
  const p = getPhase(phaseId);
  const g = p?.games.find(x => x.id === gameId);
  if (!p || !g) throw httpError(404, 'Ese minijuego no existe');
  if (gameStatus(p, g) === 'locked') throw httpError(403);
  const k = key(p, g);
  const completed = gameDone(p, g);

  let data = {};
  if (g.type === 'lesson') data = { sections: g.sections, ackText: g.ackText };
  else if (g.type === 'crossword') data = crosswordView(g, progress.crosswordHints[k] ?? 0, completed);
  else if (g.type === 'quiz') data = quizView(g, progress.quiz[k] ?? {}, progress.quizAttempts[k] ?? 0);
  else if (g.type === 'framed') data = framedView(g, progress.framed[k] ?? {});
  else if (g.type === 'logic') {
    const l = g.logic;
    data = { story: l.story, rowLabel: l.rowLabel, rows: l.rows, clues: l.clues, categories: l.categories, solution: completed ? l.solution : null };
  }
  else if (g.type === 'geo') data = geoView(g, progress.geo[k] ?? {});

  const dl = g.download;
  const download = completed && dl ? { title: dl.title, text: dl.text, button: dl.button, url: downloadUrl(dl.file) } : null;
  return { id: g.id, type: g.type, title: g.title, intro: g.intro, completed, download, data };
});

// ---------- Lección ----------
on('POST', '/lesson/:phaseId/:gameId/done', (prm) => {
  const { p, g } = playable(prm, 'lesson');
  complete(p, g);
  return { completed: true };
});

// ---------- Crucigrama ----------
function numberCrossword(g) {
  const starts = [];
  for (const w of g.words) if (!starts.some(s => s.row === w.row && s.col === w.col)) starts.push({ row: w.row, col: w.col });
  starts.sort((a, b) => a.row - b.row || a.col - b.col);
  return g.words
    .map(w => {
      const number = starts.findIndex(s => s.row === w.row && s.col === w.col) + 1;
      return { number, word: w, id: `${number}${w.dir === 'A' ? 'H' : 'V'}` };
    })
    .sort((a, b) => (a.word.dir < b.word.dir ? -1 : a.word.dir > b.word.dir ? 1 : 0) || a.number - b.number);
}

function crosswordView(g, hintsUsed, completed) {
  return {
    rows: g.rows, cols: g.cols,
    hintsLeft: Math.max(0, g.maxHints - hintsUsed),
    clues: numberCrossword(g).map(w => ({
      id: w.id, number: w.number, dir: w.word.dir, row: w.word.row, col: w.word.col,
      length: normalize(w.word.answer).length, clue: w.word.clue,
      answer: completed ? normalize(w.word.answer) : null,
    })),
  };
}

on('POST', '/crossword/:phaseId/:gameId/check', (prm, body) => {
  const { p, g } = playable(prm, 'crossword');
  const entries = body.entries || {};
  const results = Object.fromEntries(numberCrossword(g).map(w =>
    [w.id, w.id in entries && normalize(entries[w.id]) === normalize(w.word.answer)]));
  const done = Object.values(results).every(Boolean);
  if (done) complete(p, g);
  return { results, complete: done };
});

on('POST', '/crossword/:phaseId/:gameId/hint', (prm, body) => {
  const { p, g } = playable(prm, 'crossword');
  const k = key(p, g);
  const used = progress.crosswordHints[k] ?? 0;
  if (used >= g.maxHints) return { hintsLeft: 0, index: -1, letter: '' };
  const w = numberCrossword(g).find(x => x.id === body.wordId);
  if (!w) throw httpError(404);
  const answer = normalize(w.word.answer);
  const current = String(body.current ?? '').toUpperCase().padEnd(answer.length);
  let idx = -1;
  for (let i = 0; i < answer.length; i++) if (current[i] !== answer[i]) { idx = i; break; }
  if (idx < 0) return { hintsLeft: g.maxHints - used, index: -1, letter: '' };
  update(pr => { pr.crosswordHints[k] = used + 1; });
  return { hintsLeft: g.maxHints - used - 1, index: idx, letter: answer[idx] };
});

// ---------- Quiz (opción múltiple o respuesta escrita) ----------
const quizPass = g => g.passScore ?? Math.ceil(g.questions.length * 0.7);
const quizImage = q => { const f = typeof q.image === 'string' ? q.image : q.image?.file; return f ? mediaUrl(f) : null; };

function quizView(g, answers, attempts) {
  return {
    pass: quizPass(g),
    attempts,
    questions: g.questions.map((q, i) => {
      const answered = i in answers;
      return {
        text: q.text, type: q.type,
        options: q.type === 'choice' ? q.options : null,
        image: quizImage(q),
        answered,
        correct: answered ? answers[i] : null,
        correctOption: answered && q.type === 'choice' ? q.correct : null,
        correctText: answered && q.type === 'text' ? (q.accept[0] ?? null) : null,
        explanation: answered ? q.explanation : null,
      };
    }),
  };
}

on('POST', '/quiz/:phaseId/:gameId/answer', (prm, body) => {
  const { p, g } = playable(prm, 'quiz');
  const index = body.index;
  if (!Number.isInteger(index) || index < 0 || index >= g.questions.length) throw httpError(400);
  const k = key(p, g);
  const q = g.questions[index];
  const correctNow = q.type === 'text' ? matches(body.text, q.accept) : body.option === q.correct;

  const answers = update(pr => {
    const a = pr.quiz[k] ??= {};
    if (!(index in a)) a[index] = correctNow;
    return a;
  });
  const correct = answers[index];
  const pass = quizPass(g);
  const score = g.questions.filter((_, i) => answers[i] === true).length;
  const finished = g.questions.every((_, i) => i in answers);
  const passed = finished && score >= pass;
  if (passed) complete(p, g);

  return {
    correct,
    correctOption: q.type === 'text' ? null : q.correct,
    correctText: q.type === 'text' ? (q.accept[0] ?? null) : null,
    explanation: q.explanation,
    score, pass, finished, passed,
  };
});

on('POST', '/quiz/:phaseId/:gameId/reset', (prm) => {
  const { p, g } = playable(prm, 'quiz');
  if (gameDone(p, g)) return { reset: false };
  const k = key(p, g);
  update(pr => { delete pr.quiz[k]; pr.quizAttempts[k] = (pr.quizAttempts[k] ?? 0) + 1; });
  return { reset: true };
});

// ---------- Framed (adivina el videojuego por fotogramas) ----------
const framedPass = g => g.passScore ?? Math.ceil(g.rounds.length / 2);
const newFramedState = () => ({ attempts: 0, solved: false, done: false, guesses: [] });
const byName = (a, b) => { const x = a.toUpperCase(), y = b.toUpperCase(); return x < y ? -1 : x > y ? 1 : 0; };

function framedView(g, states) {
  return {
    pass: framedPass(g),
    maxAttempts: MAX_FRAMED,
    options: [...new Set([...g.options, ...g.rounds.map(r => r.answer)])].sort(byName),
    rounds: g.rounds.map(r => {
      const s = states[r.id] ?? newFramedState();
      const frames = r.frames.map(f => mediaUrl(`framed/${f}`));
      const image = r.image ? mediaUrl(`framed/${r.image}`) : null;
      return {
        id: r.id, mode: frames.length ? 'frames' : image ? 'zoom' : 'missing', focus: r.focus, frames, image,
        attempts: s.attempts, solved: s.solved, done: s.done, guesses: s.guesses,
        answer: s.done ? r.answer : null,
        fact: s.done ? r.fact : null,
      };
    }),
  };
}

on('POST', '/framed/:phaseId/:gameId/guess', (prm, body) => {
  const { p, g } = playable(prm, 'framed');
  const round = g.rounds.find(x => x.id === body.roundId);
  if (!round) throw httpError(404);
  const k = key(p, g);

  const state = update(pr => {
    const rounds = pr.framed[k] ??= {};
    const s = rounds[round.id] ??= newFramedState();
    if (s.done) return s;
    s.attempts++;
    const guess = String(body.guess ?? '').trim();
    s.guesses.push(guess.length === 0 ? '(saltado)' : guess);
    if (matches(guess, [...round.accept, round.answer])) { s.solved = true; s.done = true; }
    else if (s.attempts >= MAX_FRAMED) s.done = true;
    return s;
  });

  const states = progress.framed[k];
  const pass = framedPass(g);
  const finished = g.rounds.every(r => states[r.id]?.done);
  const solvedCount = g.rounds.filter(r => states[r.id]?.solved).length;
  const passed = finished && solvedCount >= pass;
  if (passed) complete(p, g);

  return {
    attempts: state.attempts, solved: state.solved, done: state.done, guesses: state.guesses,
    answer: state.done ? round.answer : null,
    fact: state.done ? round.fact : null,
    finished, passed, solvedCount, pass,
  };
});

on('POST', '/framed/:phaseId/:gameId/reset', (prm) => {
  const { p, g } = playable(prm, 'framed');
  if (gameDone(p, g)) return { reset: false };
  update(pr => { delete pr.framed[key(p, g)]; });
  return { reset: true };
});

// ---------- Juego de lógica ----------
on('POST', '/logic/:phaseId/:gameId/check', (prm, body) => {
  const { p, g } = playable(prm, 'logic');
  const answer = body.answer || {};
  let total = 0, ok = 0;
  for (const [row, values] of Object.entries(g.logic.solution)) {
    values.forEach((v, i) => {
      total++;
      const given = answer[row];
      if (Array.isArray(given) && i < given.length && given[i] === v) ok++;
    });
  }
  update(pr => { pr.logicAttempts++; });
  const done = ok === total;
  if (done) complete(p, g);
  return { correctCount: ok, total, complete: done };
});

// ---------- Adivina la foto (ciudad, festival o país) ----------
const geoPass = g => g.passScore ?? Math.ceil(g.photos.length * 0.6);

function geoView(g, guesses) {
  return {
    pass: geoPass(g),
    rounds: g.photos.map(r => {
      const gs = guesses[r.id];
      return {
        id: r.id, ask: r.ask,
        img: r.file ? mediaUrl(`geo/${r.file}`) : null,
        done: !!gs,
        correct: gs ? gs.correct : null,
        guess: gs ? gs.guess : null,
        answer: gs ? r.answer : null,
        fact: gs ? r.fact : null,
      };
    }),
  };
}

on('POST', '/geo/:phaseId/:gameId/guess', (prm, body) => {
  const { p, g } = playable(prm, 'geo');
  const round = g.photos.find(x => x.id === body.roundId);
  if (!round) throw httpError(404);
  const text = String(body.text ?? '').trim();
  if (!text) throw httpError(400);
  const k = key(p, g);

  const guesses = update(pr => {
    const gs = pr.geo[k] ??= {};
    if (!(round.id in gs)) gs[round.id] = { guess: text, correct: geoHit(round.accept, text) };
    return gs;
  });

  const pass = geoPass(g);
  const score = g.photos.filter(x => guesses[x.id]?.correct).length;
  const finished = g.photos.every(x => x.id in guesses);
  const passed = finished && score >= pass;
  if (passed) complete(p, g);

  return { correct: guesses[round.id].correct, answer: round.answer, fact: round.fact, score, pass, finished, passed };
});

on('POST', '/geo/:phaseId/:gameId/reset', (prm) => {
  const { p, g } = playable(prm, 'geo');
  if (gameDone(p, g)) return { reset: false };
  update(pr => { delete pr.geo[key(p, g)]; });
  return { reset: true };
});

// ---------- Recompensa (guía de campo, opcional: "reward" en la fase) ----------
on('GET', '/reward/:phaseId', ({ phaseId }) => {
  const p = getPhase(phaseId);
  if (!p?.reward) throw httpError(404, 'Esta fase no tiene guía');
  if (!phaseDone(p)) throw httpError(403);
  const gd = p.reward;
  return {
    title: gd.title, intro: gd.intro, sections: gd.sections, speciesTitle: gd.speciesTitle, closing: gd.closing,
    species: gd.species.map(s => ({
      id: s.id, name: s.name, scientific: s.scientific, likelihood: s.likelihood, note: s.note,
      img: mediaUrl(`guia/${s.image || s.id + '.jpg'}`),
    })),
  };
});

// ---------- Candado final ----------
on('GET', '/final', () => {
  if (!finalAvailable()) throw httpError(403);
  const f = C.final;
  const unlocked = progress.finalUnlocked;
  return {
    lockTitle: f.lockTitle, lockText: f.lockText, hint: f.hint,
    slots: C.phases.map(p => ({ icon: p.icon, title: p.title, length: p.fragment.length })),
    unlocked,
    gift: unlocked ? { title: f.title, message: f.message } : null,
  };
});

on('POST', '/final/unlock', (_, body) => {
  if (!finalAvailable()) throw httpError(403);
  const code = C.phases.map(p => p.fragment).join('');
  const ok = normalize(body.code) === normalize(code);
  if (ok) update(pr => { pr.finalUnlocked = true; pr.finalUnlockedAt ??= new Date().toISOString(); });
  return { ok };
});

// ---------- Modo pruebas (?pruebas en la dirección) ----------
on('POST', '/test/reset', () => {
  if (!TEST_MODE) throw httpError(403);
  clearBrowser();
  progress = emptyProgress();
  save();
  return {};
});

on('POST', '/test/skip', () => {
  if (!TEST_MODE) throw httpError(403);
  for (const p of C.phases)
    for (const g of p.games)
      if (gameStatus(p, g) === 'available') { complete(p, g); return { skipped: `${p.title} › ${g.title}` }; }
  return { skipped: null };
});

// ============================================================
// Punto de entrada (misma interfaz que antes: api.get / api.post)
// ============================================================
async function request(method, url, body) {
  await load();
  const parts = url.split('?')[0].split('/').filter(Boolean).map(decodeURIComponent);
  for (const r of routes) {
    if (r.method !== method || r.parts.length !== parts.length) continue;
    const params = {};
    const hit = r.parts.every((part, i) => {
      if (part.startsWith(':')) { params[part.slice(1)] = parts[i]; return true; }
      return part === parts[i];
    });
    // Copia: quien llama puede modificar el resultado sin tocar el progreso guardado
    if (hit) return structuredCopy(r.handler(params, body || {}));
  }
  throw httpError(404, `No existe ${url}`);
}

const structuredCopy = v => (v === undefined ? null : JSON.parse(JSON.stringify(v)));

export const api = {
  get: url => request('GET', url),
  post: (url, body = {}) => request('POST', url, body),
};
