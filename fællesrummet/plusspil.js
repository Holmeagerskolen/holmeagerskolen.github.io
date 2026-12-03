const problemForm = document.getElementById('problem-form');
const firstInput = document.getElementById('first-number');
const secondInput = document.getElementById('second-number');
const problemStatus = document.getElementById('problem-status');
const work = document.getElementById('plus-work');
const calculation = document.getElementById('calculation');
const carryStatus = document.getElementById('carry-status');
const answerForm = document.getElementById('plus-answer-form');
const answerDigits = document.getElementById('answer-digits');
const answerStatus = document.getElementById('answer-status');
let problem;
let carries;

function parseNumber(text) {
  const match = text.trim().match(/^([0-9]{1,4})(?:[,.]([0-9]{1,2}))?$/);
  if (!match) return null;
  return {integer: String(Number(match[1])), fraction: match[2] || ''};
}

function scaledValue(number, decimals) {
  return Number(number.integer) * 10 ** decimals +
    Number(number.fraction.padEnd(decimals, '0') || 0);
}

function placeName(index) {
  const power = problem.integerColumns - index - 1;
  return {
    4: 'titusindkolonnen',
    3: 'tusindkolonnen',
    2: 'hundredkolonnen',
    1: 'tierkolonnen',
    0: 'enerkolonnen',
    '-1': 'tiendedelskolonnen',
    '-2': 'hundrededelskolonnen'
  }[power];
}

function makeRow(className) {
  const row = document.createElement('div');
  row.className = `minus-row plus-row ${className}`;
  if (problem.decimals) row.classList.add('has-decimals');
  return row;
}

function appendComma(row, index) {
  if (problem.decimals && index === problem.integerColumns) {
    const comma = document.createElement('span');
    comma.className = 'plus-comma';
    comma.textContent = ',';
    comma.setAttribute('aria-hidden', 'true');
    row.append(comma);
  }
}

function displayDigits(number) {
  return number.integer.padStart(problem.integerColumns, ' ') +
    number.fraction.padEnd(problem.decimals, ' ');
}

function renderCalculation(focusIndex) {
  const top = makeRow('minus-top');
  top.append(document.createElement('span'));
  const upper = displayDigits(problem.first);
  const lower = displayDigits(problem.second);
  calculation.setAttribute('aria-label', `${formatNumber(problem.first)} plus ${formatNumber(problem.second)}`);

  [...upper].forEach((digit, index) => {
    appendComma(top, index);
    const column = document.createElement('div');
    column.className = 'minus-column plus-column';
    if (carries[index]) {
      const carry = document.createElement('span');
      carry.className = 'plus-carry';
      carry.textContent = '1';
      carry.setAttribute('aria-hidden', 'true');
      column.append(carry);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'minus-digit';
    button.disabled = index === carries.length - 1;
    button.textContent = digit === ' ' ? '\u00a0' : digit;
    button.setAttribute('aria-label', `${placeName(index)}, ${button.disabled ? 'ingen mente her' : carries[index] ? 'fjern mente' : 'tilføj mente'}`);
    if (!button.disabled) button.setAttribute('aria-pressed', String(carries[index]));
    button.addEventListener('click', () => {
      carries[index] = !carries[index];
      carryStatus.textContent = `Mente ${carries[index] ? 'tilføjet i' : 'fjernet fra'} ${placeName(index)}.`;
      renderCalculation(index);
    });
    column.append(button);
    top.append(column);
  });

  const bottom = makeRow('minus-bottom');
  const sign = document.createElement('span');
  sign.className = 'minus-sign';
  sign.textContent = '+';
  bottom.append(sign);
  [...lower].forEach((digit, index) => {
    appendComma(bottom, index);
    const cell = document.createElement('span');
    cell.className = 'minus-bottom-digit';
    cell.textContent = digit === ' ' ? '\u00a0' : digit;
    bottom.append(cell);
  });
  calculation.replaceChildren(top, bottom);
  if (focusIndex !== undefined) top.querySelectorAll('button')[focusIndex].focus();
}

function formatNumber(number) {
  return number.integer + (number.fraction ? `,${number.fraction}` : '');
}

function renderAnswerInputs() {
  answerDigits.classList.toggle('has-decimals', problem.decimals > 0);
  answerDigits.replaceChildren(document.createElement('span'));
  carries.forEach((_, index) => {
    appendComma(answerDigits, index);
    const input = document.createElement('input');
    input.type = 'text';
    input.inputMode = 'numeric';
    input.autocomplete = 'off';
    input.maxLength = 1;
    input.className = 'minus-answer-digit';
    input.setAttribute('aria-label', `Svar i ${placeName(index)}`);
    input.addEventListener('input', () => {
      input.value = input.value.replace(/[^0-9]/g, '');
      answerStatus.textContent = '';
      if (input.value && index > 0) {
        answerDigits.querySelectorAll('input')[index - 1].focus();
      }
    });
    input.addEventListener('keydown', event => {
      const inputs = answerDigits.querySelectorAll('input');
      if (event.key === 'ArrowLeft' && index > 0) {
        event.preventDefault();
        inputs[index - 1].focus();
      } else if ((event.key === 'ArrowRight' || (event.key === 'Backspace' && !input.value)) && index < inputs.length - 1) {
        event.preventDefault();
        inputs[index + 1].focus();
      }
    });
    input.addEventListener('paste', event => {
      event.preventDefault();
      const text = event.clipboardData.getData('text').trim();
      const match = text.match(/^([0-9]+)(?:[,.]([0-9]+))?$/);
      if (!match || match[1].length > problem.integerColumns || (match[2] || '').length > problem.decimals) {
        answerStatus.textContent = 'Indsæt et svar med højst ét ciffer pr. kolonne.';
        return;
      }
      const values = match[1].padStart(problem.integerColumns, ' ') +
        (match[2] || '').padEnd(problem.decimals, '0');
      const inputs = answerDigits.querySelectorAll('input');
      inputs.forEach((field, position) => { field.value = values[position].trim(); });
      inputs[inputs.length - 1].focus();
      answerStatus.textContent = '';
    });
    answerDigits.append(input);
  });
}

function setProblem(first, second) {
  const decimals = Math.max(first.fraction.length, second.fraction.length);
  const sum = scaledValue(first, decimals) + scaledValue(second, decimals);
  const integerColumns = Math.max(first.integer.length, second.integer.length, String(Math.floor(sum / 10 ** decimals)).length);
  problem = {first, second, decimals, integerColumns, sum};
  carries = Array(integerColumns + decimals).fill(false);
  firstInput.value = formatNumber(first);
  secondInput.value = formatNumber(second);
  work.style.setProperty('--integer-columns', integerColumns);
  work.style.setProperty('--fraction-columns', decimals);
  problemStatus.textContent = '';
  carryStatus.textContent = '';
  answerStatus.textContent = '';
  renderCalculation();
  renderAnswerInputs();
  answerDigits.querySelector('input:last-child').focus({preventScroll: true});
}

problemForm.addEventListener('submit', event => {
  event.preventDefault();
  const first = parseNumber(firstInput.value);
  const second = parseNumber(secondInput.value);
  if (!first || !second) {
    problemStatus.textContent = 'Skriv positive tal eller nul med højst fire cifre før kommaet og to decimaler.';
    return;
  }
  setProblem(first, second);
});

function newProblem() {
  const first = String(100 + Math.floor(Math.random() * 900));
  const second = String(100 + Math.floor(Math.random() * 900));
  setProblem(parseNumber(first), parseNumber(second));
}

document.getElementById('random-problem').addEventListener('click', newProblem);

document.getElementById('reset-carries').addEventListener('click', () => {
  carries.fill(false);
  renderCalculation();
  carryStatus.textContent = 'Menterne er nulstillet.';
});

answerForm.addEventListener('submit', event => {
  event.preventDefault();
  const values = [...answerDigits.querySelectorAll('input')].map(input => input.value);
  const firstDigit = values.findIndex(value => value !== '');
  if (firstDigit < 0 || firstDigit >= problem.integerColumns || values.slice(firstDigit).some(value => value === '')) {
    answerStatus.textContent = 'Skriv dit svar, og udfyld alle kolonner til højre, også efter kommaet.';
    return;
  }
  answerStatus.textContent = Number(values.slice(firstDigit).join('')) === problem.sum
    ? 'Rigtigt! Godt regnet.'
    : 'Ikke helt. Prøv igen.';
});

newProblem();
