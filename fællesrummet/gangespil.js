const problemForm = document.getElementById('problem-form');
const firstInput = document.getElementById('first-number');
const secondInput = document.getElementById('second-number');
const problemStatus = document.getElementById('problem-status');
const expression = document.getElementById('expression');
const firstDigits = document.getElementById('first-digits');
const secondDigits = document.getElementById('second-digits');
const arrow = document.getElementById('step-arrow');
const arrowPath = document.getElementById('arrow-path');
const stepStatus = document.getElementById('step-status');
const table = document.getElementById('multiplication-table');
const additionCarries = document.getElementById('addition-carries');
const additionCarryStatus = document.getElementById('addition-carry-status');
const partialRows = document.getElementById('partial-rows');
const answerForm = document.getElementById('multiplication-answer-form');
const totalDigits = document.getElementById('total-digits');
const checkAnswer = document.getElementById('check-answer');
const answerStatus = document.getElementById('answer-status');
let problem;
let rowIndex;
let digitIndex;
let zerosRemaining;
let carry;
let carries;
let rows;
let rowInputs;
let activeInput;

function renderNumber(container, digits, withCarries) {
  container.replaceChildren();
  for (const digit of digits) {
    const cell = document.createElement('span');
    cell.className = 'multiplication-digit';
    if (withCarries) {
      const mark = document.createElement('span');
      mark.className = 'multiplication-carry';
      cell.append(mark);
    }
    cell.append(document.createTextNode(digit));
    container.append(cell);
  }
}

function drawArrow() {
  if (arrow.hasAttribute('hidden')) return;
  const source = secondDigits.children[problem.second.length - 1 - rowIndex];
  const target = firstDigits.children[digitIndex];
  if (!source || !target) return;
  const box = expression.getBoundingClientRect();
  const from = source.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  const x1 = (from.left + from.right) / 2 - box.left;
  const x2 = (to.left + to.right) / 2 - box.left;
  const y = Math.min(from.top, to.top) - box.top - 20;
  arrow.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
  arrowPath.setAttribute('d', `M ${x1} ${y} Q ${(x1 + x2) / 2} ${y - 30} ${x2} ${y}`);
}

function renderStep(focus = true) {
  [...firstDigits.children].forEach((cell, index) => {
    cell.classList.toggle('active', zerosRemaining === 0 && index === digitIndex);
    cell.querySelector('.multiplication-carry').textContent = carries[index] || '';
  });
  [...secondDigits.children].forEach((cell, index) => {
    cell.classList.toggle('active', zerosRemaining === 0 && index === problem.second.length - 1 - rowIndex);
  });
  arrow.toggleAttribute('hidden', zerosRemaining > 0);
  const column = zerosRemaining > 0
    ? problem.columns - 1 - (rowIndex - zerosRemaining)
    : problem.columns - 1 - rowIndex - (problem.first.length - 1 - digitIndex);
  activeInput = rowInputs[column];
  activeInput.readOnly = false;
  activeInput.tabIndex = 0;
  activeInput.value = '';
  activeInput.placeholder = zerosRemaining > 0 ? '0' : '';
  const factor = problem.second[problem.second.length - 1 - rowIndex];
  if (zerosRemaining > 0) {
    activeInput.maxLength = 1;
    activeInput.setAttribute('aria-label', 'Skriv forskydningsnul');
    stepStatus.textContent = 'Skriv 0 i det lyse felt, før du ganger videre.';
  } else {
    const total = Number(factor) * Number(problem.first[digitIndex]) + carry;
    activeInput.maxLength = digitIndex === 0 && total >= 10 ? 2 : 1;
    activeInput.setAttribute('aria-label', `Svar på ${factor} gange ${problem.first[digitIndex]}${carry ? ` plus mente ${carry}` : ''}`);
    stepStatus.textContent = `Gang ${factor} med ${problem.first[digitIndex]}${carry ? `, og læg mente ${carry} til` : ''}. ${digitIndex === 0 ? 'Skriv hele resultatet.' : 'Skriv ener-cifret.'}`;
  }
  drawArrow();
  if (focus) activeInput.focus();
}

function renderRows() {
  partialRows.replaceChildren();
  rows = Array.from({length: problem.second.length}, (_, rowNumber) => {
    const row = document.createElement('div');
    row.className = 'multiplication-row';
    const inputs = Array.from({length: problem.columns}, (_, column) => {
      const input = document.createElement('input');
      input.type = 'text';
      input.inputMode = 'numeric';
      input.autocomplete = 'off';
      input.className = 'multiplication-cell';
      input.readOnly = true;
      input.tabIndex = -1;
      input.setAttribute('aria-label', `Delresultat ${rowNumber + 1}, kolonne ${column + 1} fra venstre`);
      input.addEventListener('input', () => handleStep(input));
      row.append(input);
      return input;
    });
    partialRows.append(row);
    return inputs;
  });
}

function startRow(focus) {
  rowInputs = rows[rowIndex];
  digitIndex = problem.first.length - 1;
  zerosRemaining = rowIndex;
  carry = 0;
  carries = Array(problem.first.length).fill(0);
  renderStep(focus);
}

function handleStep(input) {
  if (input !== activeInput || input.readOnly) return;
  const factor = Number(problem.second[problem.second.length - 1 - rowIndex]);
  const total = factor * Number(problem.first[digitIndex]) + carry;
  const expected = zerosRemaining > 0 ? '0' : String(digitIndex === 0 ? total : total % 10);
  if (!input.value) {
    input.removeAttribute('aria-invalid');
    renderStep(false);
    return;
  }
  if (!expected.startsWith(input.value)) {
    input.setAttribute('aria-invalid', 'true');
    stepStatus.textContent = 'Det passer ikke helt. Ret tallet og prøv igen.';
    return;
  }
  input.removeAttribute('aria-invalid');
  if (input.value !== expected) {
    stepStatus.textContent = 'Fortsæt med at skrive hele resultatet.';
    return;
  }
  input.readOnly = true;
  input.tabIndex = -1;
  input.placeholder = '';
  input.classList.add('completed');
  if (zerosRemaining > 0) {
    zerosRemaining--;
    renderStep();
    return;
  }
  if (digitIndex === 0) {
    if (expected.length === 2) {
      const column = rowInputs.indexOf(input);
      rowInputs[column - 1].value = expected[0];
      rowInputs[column - 1].classList.add('completed');
      input.value = expected[1];
    }
    rowIndex++;
    if (rowIndex < problem.second.length) startRow(true);
    else showTotal();
    return;
  }
  carry = Math.floor(total / 10);
  carries[digitIndex - 1] = carry;
  digitIndex--;
  renderStep();
}

function showTotal() {
  activeInput = null;
  arrow.setAttribute('hidden', '');
  [...firstDigits.children, ...secondDigits.children].forEach(cell => cell.classList.remove('active'));
  firstDigits.querySelectorAll('.multiplication-carry').forEach(mark => { mark.textContent = ''; });
  additionCarries.querySelectorAll('button').forEach(button => { button.disabled = false; });
  totalDigits.querySelectorAll('input').forEach(input => {
    input.readOnly = false;
    input.tabIndex = 0;
  });
  checkAnswer.disabled = false;
  stepStatus.textContent = 'Læg delrækkerne sammen, og skriv svaret under stregen. Klik over delrækkerne for at sætte menter.';
  const firstColumn = problem.columns - String(Number(problem.first) * Number(problem.second)).length;
  totalDigits.querySelectorAll('input')[firstColumn].focus();
}

function renderAdditionCarries() {
  additionCarries.replaceChildren();
  for (let index = 0; index < problem.columns; index++) {
    if (index === problem.columns - 1) {
      additionCarries.append(document.createElement('span'));
      continue;
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'addition-carry';
    button.textContent = '+';
    button.disabled = true;
    button.setAttribute('aria-label', `Mente i kolonne ${index + 1} fra venstre`);
    button.setAttribute('aria-pressed', 'false');
    let value = 0;
    button.addEventListener('click', () => {
      value = (value + 1) % (Math.max(1, problem.second.length - 1) + 1);
      button.setAttribute('aria-pressed', String(value > 0));
      button.textContent = value || '+';
      additionCarryStatus.textContent = value
        ? `Mente ${value} i kolonne ${index + 1} fra venstre.`
        : `Mente fjernet fra kolonne ${index + 1} fra venstre.`;
    });
    additionCarries.append(button);
  }
}

function renderTotalInputs() {
  totalDigits.replaceChildren();
  for (let index = 0; index < problem.columns; index++) {
    const input = document.createElement('input');
    input.type = 'text';
    input.inputMode = 'numeric';
    input.autocomplete = 'off';
    input.maxLength = 1;
    input.className = 'multiplication-cell';
    input.readOnly = true;
    input.tabIndex = -1;
    input.setAttribute('aria-label', `Svar, kolonne ${index + 1} fra venstre`);
    input.addEventListener('input', () => {
      input.value = input.value.replace(/[^0-9]/g, '');
      answerStatus.textContent = '';
      if (input.value && index < problem.columns - 1) totalDigits.querySelectorAll('input')[index + 1].focus();
    });
    input.addEventListener('keydown', event => {
      const inputs = totalDigits.querySelectorAll('input');
      if ((event.key === 'ArrowLeft' || (event.key === 'Backspace' && !input.value)) && index > 0) {
        event.preventDefault();
        inputs[index - 1].focus();
      } else if (event.key === 'ArrowRight' && index < inputs.length - 1) {
        event.preventDefault();
        inputs[index + 1].focus();
      }
    });
    totalDigits.append(input);
  }
}

function setProblem(first, second, focus = true) {
  const larger = Math.max(first, second);
  const smaller = Math.min(first, second);
  problem = {first: String(larger), second: String(smaller), columns: String(larger).length + String(smaller).length};
  firstInput.value = problem.first;
  secondInput.value = problem.second;
  expression.setAttribute('aria-label', `${problem.first} gange ${problem.second}`);
  renderNumber(firstDigits, problem.first, true);
  renderNumber(secondDigits, problem.second, false);
  table.style.setProperty('--columns', problem.columns);
  table.style.setProperty('--table-width', `${problem.columns * 3.25}rem`);
  checkAnswer.disabled = true;
  problemStatus.textContent = '';
  answerStatus.textContent = '';
  additionCarryStatus.textContent = '';
  rowIndex = 0;
  renderAdditionCarries();
  renderRows();
  renderTotalInputs();
  startRow(focus);
}

problemForm.addEventListener('submit', event => {
  event.preventDefault();
  const first = firstInput.value.trim();
  const second = secondInput.value.trim();
  if (!/^[0-9]{1,4}$/.test(first) || !/^[0-9]{1,4}$/.test(second)) {
    problemStatus.textContent = 'Skriv hele tal fra 0 til 9999. Opgaven blev ikke ændret.';
    return;
  }
  setProblem(Number(first), Number(second));
});

function newProblem(focus = true) {
  setProblem(100 + Math.floor(Math.random() * 900), 10 + Math.floor(Math.random() * 90), focus);
}

document.getElementById('random-problem').addEventListener('click', () => newProblem());
document.getElementById('reset-problem').addEventListener('click', () => setProblem(Number(problem.first), Number(problem.second)));

answerForm.addEventListener('submit', event => {
  event.preventDefault();
  if (checkAnswer.disabled) {
    answerStatus.textContent = 'Udfyld først alle delrækkerne.';
    return;
  }
  const values = [...totalDigits.querySelectorAll('input')].map(input => input.value);
  const firstDigit = values.findIndex(value => value !== '');
  if (firstDigit < 0 || values.slice(firstDigit).some(value => value === '')) {
    answerStatus.textContent = 'Skriv svaret, og udfyld alle kolonner til højre.';
    return;
  }
  answerStatus.textContent = Number(values.slice(firstDigit).join('')) === Number(problem.first) * Number(problem.second)
    ? 'Rigtigt! Godt regnet.'
    : 'Ikke helt. Prøv igen.';
});

window.addEventListener('resize', drawArrow);
newProblem(false);
new ResizeObserver(drawArrow).observe(expression);
