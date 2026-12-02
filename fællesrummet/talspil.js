const size = 4;
const board = document.getElementById('merge-board');
const points = document.getElementById('points');
const message = document.getElementById('merge-status');
const directions = ['ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight'];
let tiles;
let score;

function spawn() {
  const empty = tiles.flatMap((value, index) => value === 0 ? [index] : []);
  if (empty.length) tiles[empty[Math.floor(Math.random() * empty.length)]] = 2;
}

function render(motions = new Map()) {
  board.replaceChildren();
  for (const [index, value] of tiles.entries()) {
    const cell = document.createElement('span');
    if (value) {
      cell.textContent = value;
      cell.style.setProperty('--tile-hue', (260 + Math.log2(value) * 23) % 360);
    }
    board.append(cell);
    const motion = motions.get(index);
    if (!motion || !cell.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) continue;
    const {from, merged} = motion;
    const gap = parseFloat(getComputedStyle(board).gap);
    const dx = (from % size - index % size) * (cell.offsetWidth + gap);
    const dy = (Math.floor(from / size) - Math.floor(index / size)) * (cell.offsetHeight + gap);
    cell.animate([
      {transform: 'translate(' + dx + 'px, ' + dy + 'px)', offset: 0},
      {transform: 'translate(0, 0)', offset: merged ? .55 : 1},
      ...(merged ? [
        {transform: 'scale(1.16, .86)', offset: .72},
        {transform: 'scale(.94, 1.08)', offset: .87},
        {transform: 'scale(1)', offset: 1}
      ] : [])
    ], {duration: merged ? 260 : 130, easing: 'ease-out'});
  }
  points.textContent = score + ' point';
}

function move(direction) {
  const before = tiles.slice();
  const motions = new Map();
  const vertical = direction === 'ArrowUp' || direction === 'ArrowDown';
  const reverse = direction === 'ArrowRight' || direction === 'ArrowDown';
  for (let line = 0; line < size; line++) {
    const indices = Array.from({length: size}, (_, position) => {
      const offset = reverse ? size - position - 1 : position;
      return vertical ? offset * size + line : line * size + offset;
    });
    const sources = indices.filter(index => tiles[index]);
    const merged = [];
    for (let index = 0; index < sources.length; index++) {
      const target = indices[merged.length];
      const source = sources[index];
      let value = tiles[source];
      const joins = value === tiles[sources[index + 1]];
      if (joins) {
        value *= 2;
        score += value;
        index++;
      }
      const from = sources[index];
      if (from !== target || joins) motions.set(target, {from, merged: joins});
      merged.push(value);
    }
    indices.forEach((index, position) => { tiles[index] = merged[position] ?? 0; });
  }
  if (tiles.every((value, index) => value === before[index])) return;
  spawn();
  render(motions);
  const canMove = tiles.some((value, index) =>
    value === 0 || value === tiles[index + size] ||
    (index % size < size - 1 && value === tiles[index + 1]));
  if (tiles.includes(2048) && !before.includes(2048)) {
    message.textContent = canMove ? 'Du nåede 2048!' : 'Du nåede 2048! Spillet er slut.';
    document.dispatchEvent(new CustomEvent('game2048:reached'));
  } else if (!canMove) message.textContent = 'Spillet er slut.';
}

function restart() {
  tiles = Array(size * size).fill(0);
  score = 0;
  message.textContent = '';
  spawn();
  spawn();
  render();
}

document.addEventListener('keydown', event => {
  if (!directions.includes(event.key)) return;
  event.preventDefault();
  move(event.key);
});
for (const button of document.querySelectorAll('[data-direction]')) {
  button.addEventListener('click', () => move(button.dataset.direction));
}
document.getElementById('restart').addEventListener('click', restart);
restart();
