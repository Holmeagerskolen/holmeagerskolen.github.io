const grid = document.querySelector('#hundred-grid');
const round = document.querySelector('#hundred-round');
const clock = document.querySelector('#hundred-time');
const next = document.querySelector('#hundred-next');
const feedback = document.querySelector('#hundred-feedback');
const start = document.querySelector('#hundred-start');
const columns = 10;
const total = columns * columns;
const duration = 5 * 60 * 1000;

let target = 1;
let deadline = null;
let interval;
let playing = false;

function shuffledNumbers() {
  const values = Array.from({length: total}, (_, index) => index + 1);
  do {
    for (let index = values.length - 1; index > 0; index--) {
      const other = Math.floor(Math.random() * (index + 1));
      [values[index], values[other]] = [values[other], values[index]];
    }
  } while (hasConsecutiveNeighbors(values));
  return values;
}

function hasConsecutiveNeighbors(values) {
  return values.some((number, index) => {
    const rightIsConsecutive = index % columns < columns - 1 && Math.abs(number - values[index + 1]) === 1;
    const belowIsConsecutive = index + columns < values.length && Math.abs(number - values[index + columns]) === 1;
    return rightIsConsecutive || belowIsConsecutive;
  });
}

function updateClock(now = performance.now()) {
  const remaining = Math.max(0, Math.ceil((deadline - now) / 1000));
  const minutes = Math.floor(remaining / 60);
  const seconds = String(remaining % 60).padStart(2, '0');
  clock.textContent = minutes + ':' + seconds;
  if (remaining === 0) finish(false);
  return remaining;
}

function finish(won, milliseconds) {
  playing = false;
  clearInterval(interval);
  for (const button of grid.children) {
    button.setAttribute('aria-disabled', 'true');
    button.tabIndex = -1;
  }
  next.textContent = 'Fundet ' + (target - 1) + ' af ' + total;
  feedback.textContent = won ? 'Du fandt alle 100 tal!' : 'Tiden er gået.';
  start.textContent = 'Spil igen';
  start.hidden = false;
  start.focus();
  if (won) document.dispatchEvent(new CustomEvent('hundred:finished', {detail: {milliseconds}}));
}

grid.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!playing || !button || button.hasAttribute('data-found')) return;
  const now = performance.now();
  if (deadline !== null && !updateClock(now)) return;
  if (Number(button.textContent) !== target) {
    feedback.textContent = 'Find ' + target + ' først.';
    return;
  }

  if (deadline === null) {
    deadline = now + duration;
    updateClock(now);
    interval = setInterval(updateClock, 100);
  }

  button.setAttribute('data-found', '');
  button.setAttribute('aria-disabled', 'true');
  button.tabIndex = -1;
  target++;
  feedback.textContent = '';
  if (target > total) {
    finish(true, Math.max(1, Math.floor(now - (deadline - duration))));
  } else {
    next.textContent = 'Find ' + target;
  }
});

start.addEventListener('click', () => {
  const buttons = shuffledNumbers().map(number => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = number;
    return button;
  });
  grid.replaceChildren(...buttons);
  target = 1;
  next.textContent = 'Find 1';
  feedback.textContent = '';
  round.hidden = false;
  start.hidden = true;
  deadline = null;
  clock.textContent = '5:00';
  playing = true;
  buttons[0].focus();
});
