const byId = id => document.getElementById(id);
const tableNumbers = Array.from({length: 9}, (_, index) => index + 1);
const divisionMode = document.body.dataset.variant === 'division';
const isGangebara = document.body.dataset.variant === 'gangebara';
const selected = new Set(isGangebara ? [1] : tableNumbers);
const storageKey = isGangebara ? 'holmeagerskolen-gangebara-v1' : divisionMode ? 'holmeagerskolen-divisionsdyst-v1' : 'holmeagerskolen-gangeklar-v1';
const form = byId('answer-form');
const answer = byId('answer');
const roundStatus = byId('round-status');
const problem = byId('problem');
const feedback = byId('feedback');
const resultLink = byId('result-link');
let stats = {bestStreak: 0, tables: {}};
let round;

function expression(table, factor) {
  return divisionMode ? table * factor + ' ÷ ' + table : table + ' × ' + factor;
}

function correctAnswer(table, factor) {
  return divisionMode ? factor : table * factor;
}

function elapsed() {
  const seconds = Math.floor(((round.ended ?? performance.now()) - round.started) / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function renderRoundStatus() {
  if (round) roundStatus.textContent = elapsed();
}

window.setInterval(renderRoundStatus, 250);

try {
  const saved = JSON.parse(localStorage.getItem(storageKey));
  if (saved?.tables && Number.isInteger(saved.bestStreak)) stats = saved;
} catch {
  byId('storage-notice').hidden = false;
}

const cells = new Map();
for (const table of tableNumbers) {
  for (const factor of tableNumbers) {
    const cell = document.createElement('span');
    cell.textContent = expression(table, factor);
    cells.set(table + '-' + factor, cell);
    byId('board').append(cell);
  }
}

function renderSelection() {
  for (const button of byId('tables').children) {
    button.setAttribute('aria-pressed', selected.has(Number(button.dataset.table)));
  }
  const highlightedTables = round && !round.ended ? round.tables : selected;
  for (const [key, cell] of cells) {
    const [table, factor] = key.split('-').map(Number);
    const highlighted = highlightedTables.has(table) || (!isGangebara && !divisionMode && highlightedTables.has(factor));
    cell.classList.toggle('inactive', !highlighted);
  }
  byId('start').disabled = selected.size === 0;
}

for (const table of tableNumbers) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = table;
  button.dataset.table = table;
  button.setAttribute('aria-label', isGangebara ? 'Tabellerne 1 til ' + table : table + '-tabellen');
  button.addEventListener('click', () => {
    if (isGangebara) {
      selected.clear();
      for (let number = 1; number <= table; number++) selected.add(number);
    } else if (selected.has(table)) selected.delete(table);
    else selected.add(table);
    renderSelection();
  });
  byId('tables').append(button);
}

function startRound() {
  const questions = Array.from(selected).flatMap(table => tableNumbers.map(factor => ({table, factor})));
  for (let index = questions.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [questions[index], questions[other]] = [questions[other], questions[index]];
  }
  round = {questions, tables: new Set(selected), index: 0, started: performance.now()};
  for (const cell of cells.values()) {
    cell.classList.remove('solved');
    cell.removeAttribute('aria-current');
  }
  renderSelection();
  byId('progress').max = questions.length;
  renderRoundStatus();
  byId('progress').value = 0;
  renderQuestion();
}

function renderQuestion() {
  const {table, factor} = round.questions[round.index];
  byId('counter').textContent = (round.index + 1) + ' af ' + round.questions.length;
  cells.get(table + '-' + factor).setAttribute('aria-current', 'true');
  problem.textContent = expression(table, factor) + ' = ?';
  answer.value = '';
  feedback.textContent = '';
  form.hidden = false;
  resultLink.hidden = true;
  answer.focus();
}

form.addEventListener('submit', event => {
  event.preventDefault();
  checkAnswer();
});

answer.addEventListener('input', () => {
  if (form.hidden) return;
  const {table, factor} = round.questions[round.index];
  if (Number(answer.value) === correctAnswer(table, factor)) checkAnswer();
});

function checkAnswer() {
  if (form.hidden || !/^[0-9]+$/.test(answer.value)) return;
  const {table, factor} = round.questions[round.index];
  const expected = correctAnswer(table, factor);
  if (Number(answer.value) !== expected) {
    feedback.textContent = 'Prøv igen.';
    answer.select();
    return;
  }

  const cell = cells.get(table + '-' + factor);
  cell.classList.add('solved');
  cell.removeAttribute('aria-current');
  byId('progress').value = ++round.index;
  if (round.index < round.questions.length) {
    renderQuestion();
    return;
  }

  round.ended = performance.now();
  const key = [...round.tables].sort((a, b) => a - b).join(',');
  (stats.times ??= {})[key] ??= [];
  const milliseconds = Math.round(round.ended - round.started);
  stats.times[key].push(milliseconds / 1000);
  if (!isGangebara && round.tables.size === tableNumbers.length) {
    document.dispatchEvent(new CustomEvent('gangeklar:finished', {
      detail: {milliseconds: Math.max(1, milliseconds)}
    }));
  }
  saveStats();
  renderRoundStatus();
  form.hidden = true;
  feedback.textContent = '';
  byId('counter').textContent = round.questions.length + ' løst';
  problem.textContent = 'Færdig!';
  resultLink.hidden = false;
  resultLink.focus();
}

byId('start').addEventListener('click', () => startRound());
byId('stop-round').addEventListener('click', () => {
  round = undefined;
  form.hidden = true;
  answer.value = '';
  feedback.textContent = '';
  problem.textContent = 'Klar?';
  roundStatus.textContent = '';
  byId('counter').textContent = '';
  byId('progress').value = 0;
  for (const cell of cells.values()) {
    cell.classList.remove('solved');
    cell.removeAttribute('aria-current');
  }
  renderSelection();
  byId('start').focus();
});

function saveStats() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(stats));
  } catch {
    byId('storage-notice').hidden = false;
  }
}

function renderStats() {
  const choices = byId('stats-choice');
  const previous = choices.value;
  choices.replaceChildren();
  for (const key of Object.keys(stats.times ?? {})) {
    const tables = key.split(',');
    const label = tables.length === 9 ? 'Alle tabeller' :
      tables.length === 1 ? tables[0] + '-tabellen' : 'Tabellerne ' + tables.join(', ');
    const option = document.createElement('option');
    option.value = key;
    option.textContent = label;
    choices.append(option);
  }
  if ([...choices.options].some(option => option.value === previous)) choices.value = previous;
  const empty = !choices.options.length;
  byId('stats-filter').hidden = empty;
  byId('stats-empty').hidden = !empty;
  byId('stats-chart').toggleAttribute('hidden', empty);
  if (!empty) drawChart();
}

function drawChart() {
  const chart = byId('stats-chart');
  const times = stats.times[byId('stats-choice').value];
  const step = Math.max(1, Math.ceil(Math.max(...times) / 4));
  const gameCount = Math.max(2, times.length);
  const x = index => 72 + 540 * index / (gameCount - 1);
  const y = seconds => 300 - 250 * seconds / (4 * step);
  chart.replaceChildren();

  function add(tag, attributes, content = '', parent = chart) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    node.textContent = content;
    parent.append(node);
    return node;
  }

  for (let tick = 0; tick <= 4; tick++) {
    const height = y(tick * step);
    add('line', {x1:72, y1:height, x2:612, y2:height, stroke:'#d8d1c5'});
    add('text', {x:62, y:height + 5, 'text-anchor':'end'}, tick * step);
  }
  const stride = Math.max(1, Math.ceil((times.length - 1) / 8));
  for (let index = 0; index < times.length; index += stride) {
    add('text', {x:x(index), y:322, 'text-anchor':'middle'}, index + 1);
  }
  add('text', {x:72, y:25}, 'Tid (sekunder)');
  add('text', {x:342, y:350, 'text-anchor':'middle'}, 'Antal spil');
  add('polyline', {
    points:times.map((time, index) => x(index) + ',' + y(time)).join(' '),
    fill:'none', stroke:'#56388c', 'stroke-width':3
  });
  times.forEach((time, index) => {
    const point = add('circle', {cx:x(index), cy:y(time), r:4, fill:'#56388c'});
    add('title', {}, 'Spil ' + (index + 1) + ' · ' + time.toFixed(1) + ' sek.', point);
  });
}

byId('stats-choice').addEventListener('change', drawChart);

function showPage() {
  const showingStats = location.hash === '#statistik';
  const showingDuel = !isGangebara && location.hash === '#duel';
  const showingHome = !isGangebara && location.hash !== '#spil' && !showingStats && !showingDuel;
  const home = byId('gangeklar-home');
  if (home) home.hidden = !showingHome;
  byId('spil').hidden = showingHome || showingStats || showingDuel;
  const duel = byId('duel');
  if (duel) duel.hidden = !showingDuel;
  byId('statistik').hidden = !showingStats;
  for (const link of document.querySelectorAll('.top nav a[href^="#"]')) {
    if (!showingStats && !showingDuel) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (showingStats) renderStats();
}

window.addEventListener('hashchange', showPage);
renderSelection();
showPage();


// Safari can keep the layout viewport unchanged when its keyboard opens.
if (window.visualViewport) {
  const viewport = window.visualViewport;
  function updateVisibleViewport() {
    const style = document.documentElement.style;
    style.setProperty('--visible-height', viewport.height + 'px');
    style.setProperty('--visible-top', viewport.offsetTop + 'px');
  }
  viewport.addEventListener('resize', updateVisibleViewport);
  viewport.addEventListener('scroll', updateVisibleViewport);
  updateVisibleViewport();
}
