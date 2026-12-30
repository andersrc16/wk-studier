// Test mode. Loaded after app.js, so it can use $, all, cat, norm, shuffle, show and selected from there.
const T = { qs: [], i: 0, res: [], o: {}, sel: null, checked: false };
const mode = () => document.querySelector('input[name=mode]:checked').value;
const pool = () => all.filter(q => selected().includes(cat(q)));
const typeLabel = t => t === 'isr' ? 'ISR' : t.charAt(0).toUpperCase() + t.slice(1);
const uniq = (arr, f = x => x) => { const s = new Set(); return arr.filter(x => !s.has(f(x)) && s.add(f(x))); };

/* ---------- grading free-response answers ---------- */
// Capitalization, spaces and punctuation never matter (norm). Titles always count.
const words = t => String(t).toLowerCase().split(/\s+/).map(w => w.replace(/[^a-z0-9]/g, '')).filter(Boolean);
const noInitials = t => { const w = words(t), k = w.filter(x => x.length > 1); return (k.length ? k : w).join(''); };
const oneOff = (a, b) => { // true if a and b differ by at most one wrong, missing or extra letter
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
};
// Typos are only forgiven in answers of 6+ letters, and never in numbers (so F-15 never passes for F-16)
const near = (a, b) => b.length >= 6 && a.replace(/\D/g, '') === b.replace(/\D/g, '') && oneOff(a, b);
function isRight(input, keys, o) {
  const a = norm(input);
  if (!a) return false;
  return keys.some(key => {
    const b = norm(key);
    if (a === b || (o.typo && near(a, b))) return true;
    if (!o.init) return false;
    const x = noInitials(input), y = noInitials(key);
    return x === y || (o.typo && near(x, y));
  });
}

/* ---------- building questions ---------- */
function makeQ(c, kind) {
  const same = all.filter(x => cat(x) === cat(c) && x !== c);
  const txt = s => ({ text: s });
  const base = { kind, tag: cat(c) };
  const pack = (q, right, bad) => {
    if (kind === 'fr') return q;
    if (!bad.length) return null; // multiple choice needs at least one wrong choice
    const choices = shuffle([right, ...shuffle(bad).slice(0, 4)]); // up to 5 choices in total
    return { ...q, choices, correct: choices.indexOf(right) };
  };
  if (!c.asset) { // a normal question from questions.json
    const bad = uniq(same.map(x => x.answers[0]).filter(t => !c.answers.some(k => norm(k) === norm(t))), norm).map(txt);
    return pack({ ...base, prompt: c.question, image: c.image, imageAlt: c.imageAlt, keys: c.answers, show: c.answers[0] }, txt(c.answers[0]), bad);
  }
  const formats = [];
  if (c.image) formats.push('name'); // picture -> name
  if (c.image && kind === 'mc') formats.push('pic'); // name -> picture (multiple choice only)
  if (c.branch === 'AF' && c.type) { if (c.image) formats.push('type-pic'); formats.push('type-name'); } // Air Force only
  const build = f => {
    if (f === 'name') {
      const bad = uniq(same.map(x => x.name).filter(n => norm(n) !== norm(c.name)), norm).map(txt);
      return pack({ ...base, prompt: 'Identify this asset.', image: c.image, imageAlt: c.imageAlt, keys: [c.name, ...c.aliases], show: c.name }, txt(c.name), bad);
    }
    if (f === 'pic') {
      const bad = same.filter(x => x.image && x.image !== c.image).map(x => ({ image: x.image, alt: x.imageAlt }));
      return pack({ ...base, prompt: `Which picture shows the ${c.name}?`, keys: [c.name], show: c.name }, { image: c.image, alt: c.imageAlt }, bad);
    }
    const types = uniq(all.filter(x => x.asset && x.branch === 'AF' && x.type).map(x => x.type));
    const q = { ...base, keys: [c.type], show: typeLabel(c.type) };
    if (f === 'type-pic') Object.assign(q, { prompt: 'What type of asset is this?', image: c.image, imageAlt: c.imageAlt });
    else q.prompt = `What type of asset is the ${c.name}?`;
    return pack(q, txt(typeLabel(c.type)), types.filter(t => t !== c.type).map(t => txt(typeLabel(t))));
  };
  for (const f of shuffle(formats)) { const q = build(f); if (q) return q; }
  return null;
}

function buildTest() {
  const o = { typo: $('typo').checked, init: $('init').checked, fb: document.querySelector('input[name=fb]:checked').value };
  const want = { mc: Math.max(0, parseInt($('nmc').value) || 0), fr: Math.max(0, parseInt($('nfr').value) || 0) };
  const cards = shuffle(pool()), qs = [], used = new Set();
  for (const kind of ['mc', 'fr']) { // each card is used at most once per test
    let n = 0;
    for (const c of cards) {
      if (n >= want[kind]) break;
      if (used.has(c)) continue;
      const q = makeQ(c, kind);
      if (q) { qs.push(q); used.add(c); n++; }
    }
  }
  return { o, qs, want };
}

/* ---------- setup screen ---------- */
function refreshTest() {
  const on = mode() === 'test';
  $('topts').hidden = !on;
  if (!on) return;
  const { qs, want } = buildTest();
  const got = k => qs.filter(q => q.kind === k).length;
  $('tcap').textContent = got('mc') < want.mc || got('fr') < want.fr
    ? `These categories only have ${got('mc')} of ${want.mc} multiple choice and ${got('fr')} of ${want.fr} free response available.` : '';
  $('start').disabled = !qs.length;
  $('start').textContent = qs.length ? `Start test (${qs.length} question${qs.length === 1 ? '' : 's'})` : 'Select a category';
}
['cats'].forEach(id => $(id).addEventListener('change', refreshTest));
['all', 'none'].forEach(id => $(id).addEventListener('click', refreshTest));
document.querySelectorAll('input[name=mode]').forEach(r => r.addEventListener('change', () => { refreshTest(); if (mode() !== 'test') updateStart(); }));
['nmc', 'nfr'].forEach(id => $(id).addEventListener('input', refreshTest));
const baseStart = $('start').onclick;
$('start').onclick = () => mode() === 'test' ? startTest() : baseStart();

/* ---------- taking the test ---------- */
function startTest() {
  const { o, qs } = buildTest();
  if (!qs.length) return;
  Object.assign(T, { qs, o, i: 0, res: [] });
  show('test'); renderQ();
}

function renderQ() {
  const q = T.qs[T.i];
  T.sel = null; T.checked = false;
  $('tcount').textContent = `${T.i + 1} of ${T.qs.length}`;
  $('tfill').style.width = `${((T.i + 1) / T.qs.length) * 100}%`;
  $('ttag').textContent = `${q.tag} · ${q.kind === 'mc' ? 'Multiple choice' : 'Free response'}`;
  const img = $('timg');
  if (q.image) { img.src = q.image; img.alt = q.imageAlt || ''; } else img.removeAttribute('src');
  img.hidden = !q.image;
  $('tprompt').textContent = q.prompt;
  $('tfeed').textContent = ''; $('tfeed').className = '';
  const box = $('tchoices'); box.replaceChildren(); box.hidden = q.kind !== 'mc';
  const inp = $('tinput'); inp.value = ''; inp.hidden = q.kind !== 'fr'; inp.disabled = false;
  if (q.kind === 'mc') {
    box.className = q.choices[0].image ? 'choices pics' : 'choices';
    q.choices.forEach((ch, n) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'choice';
      if (ch.image) { const im = document.createElement('img'); im.src = ch.image; im.alt = ch.alt || ''; b.append(im); } else b.textContent = ch.text;
      b.onclick = () => { T.sel = n; [...box.children].forEach((x, m) => x.classList.toggle('sel', m === n)); syncBtn(); };
      box.append(b);
    });
  } else inp.focus();
  syncBtn();
}

function syncBtn() {
  const q = T.qs[T.i], b = $('tnext');
  const answered = q.kind === 'mc' ? T.sel !== null : $('tinput').value.trim() !== '';
  b.disabled = !T.checked && !answered;
  b.textContent = T.o.fb === 'each' && !T.checked ? 'Check answer' : T.i === T.qs.length - 1 ? 'Finish' : 'Next';
}

function grade() {
  const q = T.qs[T.i];
  const given = q.kind === 'mc' ? q.choices[T.sel] : { text: $('tinput').value.trim() };
  const ok = q.kind === 'mc' ? T.sel === q.correct : isRight(given.text, q.keys, T.o);
  T.res.push({ q, given, ok });
  return ok;
}

$('tinput').addEventListener('input', e => { // only letters, numbers, spaces, hyphens and periods can be typed or pasted
  e.target.value = e.target.value.replace(/[^A-Za-z0-9 .\-]/g, '');
  syncBtn();
});
$('tinput').addEventListener('keydown', e => { if (e.key === 'Enter' && !$('tnext').disabled) $('tnext').click(); });

$('tnext').onclick = () => {
  const q = T.qs[T.i];
  if (T.o.fb === 'each' && !T.checked) { // show the result for this question first
    const ok = grade(); T.checked = true;
    $('tinput').disabled = true;
    [...$('tchoices').children].forEach((b, n) => { b.disabled = true; b.classList.toggle('ok', n === q.correct); b.classList.toggle('miss', n === T.sel && !ok); });
    $('tfeed').className = ok ? 'ok' : 'miss';
    $('tfeed').textContent = ok ? 'Correct.' : `Incorrect. Answer: ${q.show}`;
    return syncBtn();
  }
  if (T.o.fb !== 'each') grade();
  ++T.i < T.qs.length ? renderQ() : finishTest();
};
$('tquit').onclick = () => show('home');

/* ---------- results ---------- */
function finishTest() {
  const n = T.res.length, k = T.res.filter(r => r.ok).length;
  $('tscore').textContent = `${k} / ${n}`;
  $('tpct').textContent = `${Math.round((k / n) * 100)}%`;
  const line = (label, c) => {
    const p = document.createElement('p'); p.textContent = `${label}: `;
    if (c.image) { const im = document.createElement('img'); im.src = c.image; im.alt = c.alt || ''; p.append(im); } else p.append(c.text || '(blank)');
    return p;
  };
  $('treview').replaceChildren(...T.res.map((r, n) => {
    const li = document.createElement('li'); li.className = r.ok ? 'ok' : 'miss';
    const head = document.createElement('p'); head.textContent = `${n + 1}. ${r.q.prompt}`; li.append(head);
    if (r.q.image) { const im = document.createElement('img'); im.src = r.q.image; im.alt = r.q.imageAlt || ''; li.append(im); }
    li.append(line('Your answer', r.given));
    if (!r.ok) li.append(line('Correct answer', r.q.kind === 'mc' ? r.q.choices[r.q.correct] : { text: r.q.show }));
    return li;
  }));
  show('tresults');
}
$('tagain').onclick = startTest;
$('thome').onclick = () => show('home');
