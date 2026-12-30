const $ = id => document.getElementById(id);
const KEY = 'wk-deselected';
window.addEventListener('error', e => {
  const m = document.getElementById('msg');
  if (m) m.textContent = `Something broke: ${e.message} (app.js line ${e.lineno}). Press F12 and open Console for details.`;
});

let all = [], deck = [], i = 0, missed = [], flipped = false, busy = false;

const cat = q => q.category || 'Uncategorized';
const show = id => ['home', 'study', 'results', 'test', 'tresults'].forEach(s => $(s).hidden = s !== id);
const selected = () => [...document.querySelectorAll('#cats input:checked')].map(c => c.value);
const norm = t => String(t).toLowerCase().replace(/[^a-z0-9]/g, '');
const shuffle = a => {
  a = [...a];
  for (let n = a.length - 1; n > 0; n--) {
    const j = Math.floor(Math.random() * (n + 1));
    [a[n], a[j]] = [a[j], a[n]];
  }
  return a;
};

const BRANCH = { AF: 'Air Force', SF: 'Space Force' };
// Turn an entry from assets.json into the same card shape the questions use
const toCard = a => ({
  category: `${BRANCH[a.branch] || a.branch || 'Other'} Assets`,
  question: '',
  image: a.image,
  imageAlt: a.imageAlt,
  answers: [a.name],
  asset: true, name: a.name, type: a.type, branch: a.branch, aliases: a.aliases || [] // used by test mode
});

async function loadAssets() {
  try {
    const r = await fetch('assets.json');
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.json()).filter(a => a && a.name).map(toCard);
  } catch (e) {
    $('msg').textContent = `Couldn't load assets.json (${e.message}). If you edited the file, check for a missing comma or bracket.`;
    return [];
  }
}

async function init() {
  try {
    const r = await fetch('questions.json');
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    all = (await r.json()).filter(q => q.question && Array.isArray(q.answers) && q.answers.length);
    all = all.concat(await loadAssets());
    if (!all.length) { $('msg').textContent = 'No questions yet. Add some to questions.json.'; return; }
    buildCategories();
  } catch (e) {
    $('msg').textContent = `Couldn't load questions.json (${e.message}). If you opened index.html by double-clicking, run a local server instead (see README). If you edited the file, check for a missing comma or bracket.`;
  }
}

function buildCategories() {
  const counts = new Map();
  all.forEach(q => counts.set(cat(q), (counts.get(cat(q)) || 0) + 1));
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  const rows = [...counts].sort((a, b) => a[0].localeCompare(b[0])).map(([name, n]) => {
    const label = document.createElement('label'); label.className = 'cat';
    const box = document.createElement('input'); box.type = 'checkbox'; box.value = name;
    box.checked = !(saved || []).includes(name);
    const text = document.createElement('span'); text.textContent = name;
    const count = document.createElement('em'); count.textContent = n;
    label.append(box, text, count);
    return label;
  });
  $('cats').replaceChildren(...rows);
  updateStart();
}

function updateStart() {
  const sel = selected();
  const n = all.filter(q => sel.includes(cat(q))).length;
  $('start').disabled = !n;
  $('start').textContent = n ? `Study ${n} card${n === 1 ? '' : 's'}` : 'Select a category';
  const off = [...document.querySelectorAll('#cats input:not(:checked)')].map(c => c.value);
  try { localStorage.setItem(KEY, JSON.stringify(off)); } catch (e) {}
}

function setAll(v) {
  document.querySelectorAll('#cats input').forEach(c => c.checked = v);
  updateStart();
}

function begin(list) {
  deck = list; i = 0; missed = [];
  show('study'); render(true);
}

function render(fresh) {
  const wasFlipped = flipped;
  flipped = false;
  const card = $('card');
  if (fresh) card.classList.add('reset'); // snap back with no flip-back animation; the old card is already gone
  card.classList.remove('flipped', 'out-left', 'out-right', 'in');
  if (fresh) { void card.offsetWidth; card.classList.remove('reset'); card.classList.add('in'); }
  $('actions').hidden = true;
  const q = deck[i];
  const fill = () => {
    $('ctag').textContent = cat(q);
    const img = $('qimg');
    if (q.image) { img.src = q.image; img.alt = q.imageAlt || ''; } else img.removeAttribute('src');
    img.hidden = !q.image;
    $('q').textContent = q.question || (q.image ? '' : 'Identify this asset.');
    $('q').hidden = !$('q').textContent;
    const a = $('a'); a.replaceChildren();
    const shown = q.answers.filter((t, n) => q.answers.findIndex(u => norm(u) === norm(t)) === n);
    if (shown.length === 1) a.textContent = shown[0];
    else {
      const ul = document.createElement('ul');
      shown.forEach(t => { const li = document.createElement('li'); li.textContent = t; ul.append(li); });
      a.append(ul);
    }
  };
  wasFlipped && !fresh ? setTimeout(fill, 250) : fill(); // wait for flip-back so the next answer never shows early
  if (deck[i + 1] && deck[i + 1].image) new Image().src = deck[i + 1].image; // preload next picture
  $('count').textContent = `${i + 1} of ${deck.length}`;
  $('fill').style.width = `${(i / deck.length) * 100}%`;
}

function flip() {
  if (busy) return;
  flipped = !flipped;
  $('card').classList.toggle('flipped', flipped);
  $('actions').hidden = !flipped;
}

// How long the exit transition lasts, read from styles.css so the CSS and JS timings can never drift apart
const exitMs = el => {
  const cs = getComputedStyle(el);
  const secs = v => String(v).split(',').map(parseFloat);
  const dur = secs(cs.transitionDuration), delay = secs(cs.transitionDelay);
  return Math.max(...dur.map((d, n) => d + (delay[n % delay.length] || 0))) * 1000 || 280;
};

function mark(knew) {
  if (!flipped || busy) return;
  if (!knew) missed.push(deck[i]);
  busy = true;
  $('actions').hidden = true;
  const next = () => {
    busy = false;
    if ($('study').hidden) return; // they pressed Exit mid-animation
    i++;
    i < deck.length ? render(true) : finish();
  };
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return next();
  $('card').classList.add(knew ? 'out-right' : 'out-left');
  setTimeout(next, exitMs($('card')));
}

function finish() {
  const n = deck.length;
  $('score').textContent = `${n - missed.length} / ${n}`;
  $('summary').textContent = missed.length
    ? `You missed ${missed.length}. Review them while they're fresh.`
    : 'You knew every card.';
  $('redo').hidden = !missed.length;
  show('results');
}

init();

$('cats').onchange = updateStart;
$('all').onclick = () => setAll(true);
$('none').onclick = () => setAll(false);
$('start').onclick = () => begin(shuffle(all.filter(q => selected().includes(cat(q)))));
$('card').onclick = flip;
$('miss').onclick = () => mark(false);
$('got').onclick = () => mark(true);
$('back').onclick = () => show('home');
$('redo').onclick = () => begin(shuffle(missed));
$('home2').onclick = () => show('home');
document.addEventListener('keydown', e => {
  if ($('study').hidden || e.target.tagName === 'BUTTON') return;
  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); }
  else if (e.key === 'ArrowLeft') mark(false);
  else if (e.key === 'ArrowRight') mark(true);
});