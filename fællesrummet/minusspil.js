const problemForm = document.getElementById('problem-form');
const minuendInput = document.getElementById('minuend');
const subtrahendInput = document.getElementById('subtrahend');
const problemStatus = document.getElementById('problem-status');
const work = document.getElementById('minus-work');
const calculation = document.getElementById('calculation');
const borrowStatus = document.getElementById('borrow-status');
const answerForm = document.getElementById('minus-answer-form');
const answerDigits = document.getElementById('answer-digits');
const answerStatus = document.getElementById('answer-status');
let problem;
let digits;

function renderCalculation(focusIndex) {
  const {minuend, subtrahend} = problem;
  const original = String(minuend).padStart(digits.length, '0');
  const lower = String(subtrahend).padStart(digits.length, ' ');
  work.style.setProperty('--columns', digits.length);
  calculation.setAttribute('aria-label', `${minuend} minus ${subtrahend}`);

  const top = document.createElement('div');
  top.className = 'minus-row minus-top';
  top.append(document.createElement('span'));
  digits.forEach((value, index) => {
    const column = document.createElement('div');
    column.className = 'minus-column';
    const base = value >= 10 ? value - 10 : value;
    if (value >= 10) {
      const bonus = document.createElement('span');
      bonus.className = 'minus-bonus';
      bonus.textContent = '+10';
      bonus.setAttribute('aria-hidden', 'true');
      column.append(bonus);
    }

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'minus-digit';
    button.disabled = index === digits.length - 1;
    button.setAttribute('aria-label', `${value} i ${placeName(index)}, ${button.disabled ? 'ingen kolonne til højre' : 'lån til kolonnen til højre'}`);
    if (base !== Number(original[index])) {
      const old = document.createElement('s');
      old.textContent = original[index];
      old.setAttribute('aria-hidden', 'true');
      button.append(old);
    }
    const current = document.createElement('span');
    current.textContent = base;
    current.setAttribute('aria-hidden', 'true');
    button.append(current);
    button.addEventListener('click', () => borrow(index));
    column.append(button);
    top.append(column);
  });

  const bottom = document.createElement('div');
  bottom.className = 'minus-row minus-bottom';
  const sign = document.createElement('span');
  sign.className = 'minus-sign';
  sign.textContent = '−';
  bottom.append(sign);
  for (const digit of lower) {
    const cell = document.createElement('span');
    cell.className = 'minus-bottom-digit';
    cell.textContent = digit === ' ' ? '\u00a0' : digit;
    bottom.append(cell);
  }
  calculation.replaceChildren(top, bottom);
  if (focusIndex !== undefined) top.querySelectorAll('button')[focusIndex].focus();
}

function placeName(index) {
  return ['enerkolonnen', 'tierkolonnen', 'hundredkolonnen', 'tusindkolonnen'][digits.length - index - 1];
}

function borrow(index) {
  if (digits[index] === 0) {
    borrowStatus.textContent = `Der er ikke noget at låne fra ${placeName(index)}. Lån først fra kolonnen til venstre.`;
    return;
  }
  if (digits[index + 1] >= 10) {
    borrowStatus.textContent = `${placeName(index + 1)} har allerede fået 10.`;
    return;
  }
  digits[index]--;
  digits[index + 1] += 10;
  borrowStatus.textContent = `Du lånte 1 fra ${placeName(index)} og lagde 10 til ${placeName(index + 1)}.`;
  answerStatus.textContent = '';
  renderCalculation(index);
}

function renderAnswerInputs() {
  answerDigits.replaceChildren(document.createElement('span'));
  digits.forEach((_, index) => {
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
      if (input.value && index < digits.length - 1) {
        answerDigits.querySelectorAll('input')[index + 1].focus();
      }
    });
    input.addEventListener('keydown', event => {
      const inputs = answerDigits.querySelectorAll('input');
      if ((event.key === 'ArrowLeft' || (event.key === 'Backspace' && !input.value)) && index > 0) {
        event.preventDefault();
        inputs[index - 1].focus();
      } else if (event.key === 'ArrowRight' && index < inputs.length - 1) {
        event.preventDefault();
        inputs[index + 1].focus();
      }
    });
    input.addEventListener('paste', event => {
      const text = event.clipboardData.getData('text').trim();
      if (!/^[0-9]+$/.test(text) || text.length > digits.length) {
        event.preventDefault();
        answerStatus.textContent = 'Indsæt et svar med højst ét ciffer pr. kolonne.';
        return;
      }
      event.preventDefault();
      const inputs = answerDigits.querySelectorAll('input');
      const padded = text.padStart(inputs.length, ' ');
      inputs.forEach((field, position) => { field.value = padded[position].trim(); });
      inputs[inputs.length - 1].focus();
      answerStatus.textContent = '';
    });
    answerDigits.append(input);
  });
}

function setProblem(minuend, subtrahend) {
  problem = {minuend, subtrahend};
  digits = [...String(minuend)].map(Number);
  minuendInput.value = String(minuend);
  subtrahendInput.value = String(subtrahend);
  problemStatus.textContent = '';
  borrowStatus.textContent = '';
  answerStatus.textContent = '';
  renderCalculation();
  renderAnswerInputs();
}

problemForm.addEventListener('submit', event => {
  event.preventDefault();
  const minuend = Number(minuendInput.value);
  const subtrahend = Number(subtrahendInput.value);
  if (subtrahend > minuend) {
    problemStatus.textContent = 'Det første tal skal være større end eller lig med det tal, du trækker fra.';
    return;
  }
  setProblem(minuend, subtrahend);
});

function newProblem() {
  let minuend = 100 + Math.floor(Math.random() * 900);
  if (minuend % 10 === 9) minuend--;
  const tens = Math.floor(Math.random() * Math.floor(minuend / 10));
  const ones = minuend % 10 + 1 + Math.floor(Math.random() * (9 - minuend % 10));
  const subtrahend = tens * 10 + ones;
  setProblem(minuend, subtrahend);
}

document.getElementById('random-problem').addEventListener('click', newProblem);

document.getElementById('reset-borrows').addEventListener('click', () => {
  digits = [...String(problem.minuend)].map(Number);
  renderCalculation();
  borrowStatus.textContent = 'Lånene er nulstillet.';
});

answerForm.addEventListener('submit', event => {
  event.preventDefault();
  const values = [...answerDigits.querySelectorAll('input')].map(input => input.value);
  const firstDigit = values.findIndex(value => value !== '');
  if (firstDigit < 0 || values.slice(firstDigit).some(value => value === '')) {
    answerStatus.textContent = 'Skriv dit svar, og udfyld alle kolonner til højre.';
    return;
  }
  answerStatus.textContent = Number(values.slice(firstDigit).join('')) === problem.minuend - problem.subtrahend
    ? 'Rigtigt! Godt regnet.'
    : 'Ikke helt. Prøv igen.';
});

newProblem();
