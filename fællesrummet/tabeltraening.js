const tables = document.getElementById('practice-tables');
const round = document.getElementById('practice-round');
const progress = document.getElementById('practice-progress');
const equation = document.getElementById('practice-equation');
const number = document.getElementById('practice-number');
const hiddenMessage = document.getElementById('practice-hidden');
const timer = document.getElementById('practice-timer');
const cane = timer.querySelector('.practice-cane');
const canePaths = cane.querySelectorAll('path');

new ResizeObserver(([entry]) => {
  const tip = Math.max(19, entry.contentRect.width - 6);
  for (const path of canePaths) {
    path.setAttribute('d', 'M20 27H16A10 10 0 0 1 16 7H' + tip);
  }
}).observe(cane);
const form = document.getElementById('practice-form');
const answer = document.getElementById('practice-answer');
const feedback = document.getElementById('practice-feedback');
const masteryStatus = document.getElementById('practice-mastery-status');
const retry = document.getElementById('practice-save-retry');
const mastered = new Set();
const saved = new Set();
let practiceClient;
let saving = false;
let hiddenRounds = 0;
let hiddenRound = false;

let table;
let factor;
let completedRounds;
let visibility;
let nextPenaltyAt;
let timerInterval;
let previousRemaining = 0;

function renderMastery() {
  for (const [index, button] of Array.from(tables.children).entries()) {
    const tableNumber = index + 1;
    const complete = mastered.has(tableNumber);
    button.classList.toggle('is-mastered', complete);
    button.setAttribute('aria-label', tableNumber + '-tabellen' + (complete ? ', mestret' : ''));
  }
  masteryStatus.textContent = saved.size === 9
    ? 'Du har optjent Tabelmesteren! Se trofæet i Trofærummet.'
    : mastered.size + ' af 9 tabeller mestret.';
}

export async function connectPractice(client, user) {
  document.getElementById('practice-login').hidden = Boolean(user);
  if (!user) return;
  practiceClient = client;
  await saveMastery();
}

async function saveMastery() {
  if (!practiceClient || saving) return;
  saving = true;
  retry.hidden = true;
  try {
    const {data, error} = await practiceClient.rpc('my_table_practice_mastery');
    if (error) throw error;
    for (const {table_number} of data) {
      mastered.add(table_number);
      saved.add(table_number);
    }
    for (const tableNumber of mastered) {
      if (saved.has(tableNumber)) continue;
      const {error: saveError} = await practiceClient.rpc('complete_table_practice', {p_table_number: tableNumber});
      if (saveError) throw saveError;
      saved.add(tableNumber);
    }
    renderMastery();
  } catch (error) {
    renderMastery();
    masteryStatus.textContent += ' Kunne ikke synkronisere med din spillerkonto.';
    retry.hidden = false;
    console.error('Kunne ikke synkronisere Tabeltræning.', error);
  } finally {
    saving = false;
  }
}

retry.addEventListener('click', saveMastery);

function renderVisibility() {
  number.style.opacity = visibility / 50;
  number.setAttribute('aria-hidden', String(visibility === 0));
  hiddenMessage.hidden = visibility !== 0;
}

function updateTimer(now = performance.now()) {
  if (now >= nextPenaltyAt) {
    const elapsedPeriods = Math.floor((now - nextPenaltyAt) / 5000) + 1;
    visibility = Math.min(50, visibility + 5 * elapsedPeriods);
    hiddenRound = false;
    hiddenRounds = 0;
    renderProgress();
    nextPenaltyAt += elapsedPeriods * 5000;
    renderVisibility();
  }
  const remaining = nextPenaltyAt - now;
  const seconds = Math.ceil(remaining / 1000);
  cane.toggleAttribute('data-draining', remaining < previousRemaining);
  cane.style.setProperty('--practice-cane-length', remaining / 50);
  previousRemaining = remaining;
  timer.setAttribute('aria-valuenow', seconds);
  timer.setAttribute('aria-valuetext', seconds + ' sekunder tilbage');
}

function renderProgress() {
  progress.textContent = table + '-tabellen · Tal ' + factor + ' af 10 · Runde ' + (completedRounds + 1)
    + (mastered.has(table) ? ' · Mestret' : ' · Skjulte omgange ' + hiddenRounds + ' af 3');
}

function renderQuestion() {
  if (factor === 1) hiddenRound = visibility === 0;
  renderProgress();
  equation.textContent = table + ' × ' + factor + ' =';
  number.textContent = table * factor;
  renderVisibility();
  answer.value = '';
  feedback.textContent = '';
  const now = performance.now();
  nextPenaltyAt = now + 5000;
  updateTimer(now);
}

for (let choice = 1; choice <= 9; choice++) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = choice;
  button.setAttribute('aria-label', choice + '-tabellen');
  button.setAttribute('aria-pressed', 'false');
  button.addEventListener('click', () => {
    table = choice;
    factor = 1;
    completedRounds = 0;
    hiddenRounds = 0;
    visibility = 50;
    for (const other of tables.children) other.setAttribute('aria-pressed', String(other === button));
    round.hidden = false;
    clearInterval(timerInterval);
    renderQuestion();
    timerInterval = setInterval(updateTimer, 100);
    answer.focus();
  });
  tables.append(button);
}
renderMastery();

function advance() {
  updateTimer();
  visibility = Math.max(0, visibility - 2);
  factor++;
  if (factor > 10) {
    factor = 1;
    completedRounds++;
    hiddenRounds = hiddenRound ? Math.min(3, hiddenRounds + 1) : 0;
    if (hiddenRounds === 3 && !mastered.has(table)) {
      mastered.add(table);
      renderMastery();
      void saveMastery();
    }
  }
  renderQuestion();
}

answer.addEventListener('input', () => {
  if (/^[0-9]+$/.test(answer.value) && Number(answer.value) === table * factor) advance();
});
form.addEventListener('submit', event => {
  event.preventDefault();
  if (!/^[0-9]+$/.test(answer.value)) return;
  if (Number(answer.value) === table * factor) advance();
  else {
    feedback.textContent = 'Prøv igen.';
    answer.select();
  }
});
