const shapeChoices = document.querySelector('#kakooma-shapes');
const board = document.querySelector('#kakooma-board');
const mode = document.querySelector('#kakooma-mode');
const instructions = document.querySelector('#kakooma-instructions');
const round = document.querySelector('#kakooma-round');
const buttons = [...document.querySelectorAll('#kakooma-board button')];
const start = document.querySelector('#kakooma-start');
const seconds = document.querySelector('#kakooma-seconds');
const time = document.querySelector('#kakooma-time');
const records = document.querySelector('#kakooma-records');
const scoreDisplay = document.querySelector('#kakooma-score');
const errorCount = document.querySelector('#kakooma-errors');
const feedback = document.querySelector('#kakooma-feedback');
const isBarbakooma = document.body.dataset.variant === 'barbakooma';
const roundSeconds = isBarbakooma ? 20 : 10;
const maxErrors = 5;
const bestScoreKey = isBarbakooma ? 'barbakooma-best-score' : 'kakooma-best-score';
const startingScore = 0;
const pointsPerLevel = 100;
const operandRanges = [
  {min: 1, max: 5},
  {min: 4, max: 12},
  {min: 9, max: 24},
  {min: 18, max: 48},
  {min: 35, max: 99}
];
const barbakoomaRanges = {
  plus: [
    {min: 1, max: 5}, {min: 1, max: 8}, {min: 1, max: 12},
    {min: 2, max: 18}, {min: 3, max: 25}, {min: 4, max: 35},
    {min: 5, max: 49}
  ],
  gange: [
    {min: 2, max: 5}, {min: 2, max: 6}, {min: 2, max: 7},
    {min: 2, max: 8}, {min: 2, max: 9}, {min: 2, max: 10},
    {min: 2, max: 12}
  ]
};
const barbakoomaFirstLevelAnswers = 10;
const barbakoomaAnswersPerLevel = 20;
const barbakoomaMaxNumber = 99;

const add = (a, b) => a + b;
const multiply = (a, b) => a * b;
const modes = {
  plus: {
    instructions: 'Find det tal, du får ved at lægge to andre tal på spillefeltet sammen.',
    answersPerLevel: 8,
    combine: add
  },
  gange: {
    instructions: 'Find det tal, du får ved at gange to andre tal på spillefeltet med hinanden.',
    answersPerLevel: 16,
    multiplicative: true,
    combine: multiply
  }
};

const shapes = {
  pentagon: {size: 5, label: 'Femkant med fem tal', productMargin: 2},
  hexagon: {size: 6, label: 'Sekskant med seks tal', productMargin: 4},
  grid: {size: 9, label: 'Tre gange tre-gitter med ni tal', productMargin: 8}
};

const bestScores = new Map();
let operation;

function selectMode() {
  operation = modes[mode.value];
  instructions.textContent = operation.instructions;
  scoreDisplay.textContent = startingScore;
  feedback.textContent = '';
  start.textContent = 'Start spillet';
}

function recordKey(name) {
  return name === 'plus' ? bestScoreKey : bestScoreKey + '-' + name;
}

function displayRecord(name, value) {
  bestScores.set(name, value);
  document.querySelector('#kakooma-best-' + name).textContent = value;
}

for (const name of Object.keys(modes)) {
  let savedScore = 0;
  try {
    const value = Number(localStorage.getItem(recordKey(name)));
    if (Number.isSafeInteger(value) && value > 0) savedScore = value;
  } catch {
    // The game can still keep records for this session.
  }
  displayRecord(name, savedScore);
}

let score = startingScore;
let errors = 0;
let deadline = 0;
let timer;
let puzzle;
let correctAnswers = 0;

function randomInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function shuffle(numbers) {
  for (let index = numbers.length - 1; index > 0; index--) {
    const other = randomInt(0, index);
    [numbers[index], numbers[other]] = [numbers[other], numbers[index]];
  }
  return numbers;
}

function countRelations(numbers, combine) {
  let count = 0;
  for (let left = 0; left < numbers.length; left++) {
    for (let right = left + 1; right < numbers.length; right++) {
      if (numbers.includes(combine(numbers[left], numbers[right]))) count++;
    }
  }
  return count;
}

function makePuzzle({size, productMargin}) {
  let level = 1;
  let threshold = startingScore;
  while (!isBarbakooma && score >= threshold + level * pointsPerLevel * operation.answersPerLevel) {
    threshold += level * pointsPerLevel * operation.answersPerLevel;
    level++;
  }

  const extraLevels = Math.max(0, level - operandRanges.length);
  const ranges = isBarbakooma ? barbakoomaRanges[mode.value] : operandRanges;
  const rangeIndex = isBarbakooma
    ? Math.min(
      correctAnswers < barbakoomaFirstLevelAnswers ? 0
        : 1 + Math.floor((correctAnswers - barbakoomaFirstLevelAnswers) / barbakoomaAnswersPerLevel),
      ranges.length - 1
    )
    : Math.min(level, ranges.length) - 1;
  const range = ranges[rangeIndex];
  const min = Math.max(operation.multiplicative ? 2 : 1, range.min + extraLevels * 25);
  const max = range.max + extraLevels * 50;

  while (true) {
    const first = randomInt(min, max);
    const second = randomInt(min, max);
    if (first === second) continue;
    const answer = operation.combine(first, second);
    if (isBarbakooma && answer > barbakoomaMaxNumber) continue;
    const numbers = [first, second, answer];
    const margin = Math.max(productMargin, Math.round(answer / 10));
    const candidateMin = operation.multiplicative ? Math.max(min, answer - margin) : min;
    const sumMax = size === 5 ? max * 2 : Math.max(max * 2, size * 3);
    const candidateMax = Math.min(
      isBarbakooma ? barbakoomaMaxNumber : Infinity,
      operation.multiplicative ? answer + margin : sumMax
    );
    for (let attempt = 0; attempt < size * 8 && numbers.length < size; attempt++) {
      const candidate = randomInt(candidateMin, candidateMax);
      if (numbers.includes(candidate)) continue;
      if (countRelations([...numbers, candidate], operation.combine) === 1) numbers.push(candidate);
    }
    const key = numbers.slice().sort((a, b) => a - b).join(',');
    if (numbers.length === size && key !== puzzle?.key) {
      return {numbers: shuffle(numbers), answer, key, reward: level * pointsPerLevel};
    }
  }
}

function showPuzzle() {
  puzzle = makePuzzle(shapes[board.dataset.shape]);
  buttons.forEach((button, index) => {
    button.hidden = index >= puzzle.numbers.length;
    button.firstElementChild.textContent = puzzle.numbers[index] ?? '';
  });
  errorCount.textContent = 'Fejl ' + errors + ' af ' + maxErrors;
  deadline = performance.now() + roundSeconds * 1000;
  updateTime();
}

function updateTime() {
  const remaining = (deadline - performance.now()) / 1000;
  if (remaining <= 0) {
    finishAttempt('Tiden gik.');
    return;
  }
  time.value = remaining;
  seconds.textContent = Math.ceil(remaining) + ' sek.';
}

function finishAttempt(message, correct = false) {
  if (!correct) errors++;
  scoreDisplay.textContent = score;
  if (errors === maxErrors) {
    clearInterval(timer);
    const name = mode.value;
    if (score > bestScores.get(name)) {
      displayRecord(name, score);
      try {
        localStorage.setItem(recordKey(name), String(score));
      } catch {
        // Keep the record visible if browser storage is unavailable.
      }
    }
    records.hidden = false;
    round.hidden = true;
    mode.disabled = false;
    shapeChoices.disabled = false;
    start.hidden = false;
    start.textContent = 'Spil igen';
    feedback.textContent = message + ' Spillet er slut efter fem fejl.';
    start.focus();
    return;
  }
  feedback.textContent = message;
  showPuzzle();
}

buttons.forEach((button, index) => {
  button.addEventListener('click', () => {
    if (round.hidden || button.hidden) return;
    if (performance.now() >= deadline) {
      finishAttempt('Tiden gik.');
      return;
    }
    if (puzzle.numbers[index] === puzzle.answer) {
      score += puzzle.reward;
      if (isBarbakooma) correctAnswers++;
      finishAttempt('Rigtigt!', true);
    } else {
      score = Math.max(0, score - 1);
      finishAttempt('Forkert. Her er en ny opgave.');
    }
  });
});

mode.addEventListener('change', selectMode);
selectMode();

start.addEventListener('click', () => {
  mode.disabled = true;
  const shape = shapeChoices.querySelector('input:checked').value;
  shapeChoices.disabled = true;
  board.dataset.shape = shape;
  board.setAttribute('aria-label', shapes[shape].label);
  records.hidden = true;
  score = startingScore;
  correctAnswers = 0;
  scoreDisplay.textContent = score;
  errors = 0;
  feedback.textContent = '';
  start.hidden = true;
  round.hidden = false;
  showPuzzle();
  buttons[0].focus();
  timer = setInterval(updateTime, 50);
});
