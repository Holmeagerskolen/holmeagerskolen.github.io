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

let table;
let factor;
let completedRounds;
let visibility;
let nextPenaltyAt;
let timerInterval;
let previousRemaining = 0;

function renderVisibility() {
  number.style.opacity = visibility / 50;
  number.setAttribute('aria-hidden', String(visibility === 0));
  hiddenMessage.hidden = visibility !== 0;
}

function updateTimer(now = performance.now()) {
  if (now >= nextPenaltyAt) {
    const elapsedPeriods = Math.floor((now - nextPenaltyAt) / 5000) + 1;
    visibility = Math.min(50, visibility + 5 * elapsedPeriods);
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

function renderQuestion() {
  progress.textContent = table + '-tabellen · Tal ' + factor + ' af 10 · Runde ' + (completedRounds + 1);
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

function advance() {
  updateTimer();
  visibility = Math.max(0, visibility - 2);
  factor++;
  if (factor > 10) {
    factor = 1;
    completedRounds++;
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
