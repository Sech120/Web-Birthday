// Comparación de respuestas escritas: tolera tildes, mayúsculas y una errata.

const MARKS = /\p{Mn}/gu;
const NOT_ALNUM = /[^\p{L}\p{Nd}]/gu;
const ROMAN = /^(?=[XVI])X{0,3}(IX|IV|V?I{0,3})$/; // hasta XXXIX: lo que usan los títulos (II, XVI…)

const blank = s => s === null || s === undefined || String(s).trim() === '';

/** Mayúsculas, sin tildes, solo letras y números. "Cónclave!" -> "CONCLAVE" */
export function normalize(s) {
  if (blank(s)) return '';
  return String(s).normalize('NFD').replace(MARKS, '').replace(NOT_ALNUM, '').toUpperCase();
}

/** Números que aparecen en el texto: cifras (también pegadas, «RDR2») y números romanos sueltos («XVI», «III»). */
export function numbers(s) {
  const set = new Set();
  if (blank(s)) return set;
  const plain = String(s).normalize('NFD').replace(MARKS, '').toUpperCase();
  for (const word of plain.split(/[^A-Z0-9]+/)) {
    if (!word) continue;
    for (const d of word.match(/\d+/g) || []) set.add(parseInt(d, 10));
    if (word.length <= 6 && ROMAN.test(word)) set.add(fromRoman(word));
  }
  return set;
}

function fromRoman(r) {
  const val = c => (c === 'I' ? 1 : c === 'V' ? 5 : 10);
  let total = 0;
  for (let i = 0; i < r.length; i++) total += i + 1 < r.length && val(r[i]) < val(r[i + 1]) ? -val(r[i]) : val(r[i]);
  return total;
}

export function levenshtein(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++)
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

const sameSet = (a, b) => a.size === b.size && [...a].every(x => b.has(x));

/**
 * Acepta la respuesta si coincide (o casi, con una errata) con alguna de las válidas.
 * Los números de entrega tienen que coincidir: «Destiny» no vale por «Destiny 2», ni «Final Fantasy XV» por «XVI».
 */
export function matches(guess, accepted) {
  const g = normalize(guess);
  if (!g) return false;
  const gNums = numbers(guess);
  for (const a of accepted || []) {
    const n = normalize(a);
    if (!n) continue;
    if (!sameSet(gNums, numbers(a))) continue;
    if (g === n) return true;
    if (n.length >= 6 && levenshtein(g, n) <= 1) return true;
    if (n.length >= 10 && levenshtein(g, n) <= 2) return true;
  }
  return false;
}

/**
 * ¿Alguno de los textos escritos coincide con un nombre aceptado? Tolera tildes, mayúsculas
 * y una errata, y también que el nombre vaya dentro de una frase («Torre Eiffel, París»).
 */
export function geoHit(accepted, ...typed) {
  const list = (accepted || []).filter(a => normalize(a).length > 0);
  if (!list.length) return false;
  for (const t of typed) {
    if (blank(t)) continue;
    if (matches(t, list)) return true;
    // Cada trozo separado por comas, «/» o «-» por separado
    for (const part of String(t).split(/[,/\-();]/)) if (matches(part, list)) return true;
    const norm = normalize(t);
    if (list.some(a => { const n = normalize(a); return n.length >= 4 && norm.includes(n); })) return true;
  }
  return false;
}
