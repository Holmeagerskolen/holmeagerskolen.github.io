const problemForm = document.getElementById('problem-form');
const dividendInput = document.getElementById('dividend');
const divisorInput = document.getElementById('divisor');
const problemStatus = document.getElementById('problem-status');
const divisionDigits = document.getElementById('division-digits');
const divisionDivisor = document.getElementById('division-divisor');
const answerInput = document.getElementById('division-answer');
const answerStatus = document.getElementById('answer-status');
let problem;

function renderAnswer(inputError = '') {
  const cells = divisionDigits.querySelectorAll('.division-remainder');
  cells.forEach(cell => { cell.textContent = ''; });
  let remainder = 0;
  let lastRemainder = 0;
  for (let index = 0; index < answerInput.value.length; index++) {
    const partial = remainder * 10 + Number(problem.digits[index]);
    const digit = Number(answerInput.value[index]);
    if (digit !== Math.floor(partial / problem.divisor)) {
      answerInput.setAttribute('aria-invalid', 'true');
      answerStatus.textContent = `Ciffer ${index + 1} passer ikke. Ret det, før du fortsætter.`;
      return;
    }
    remainder = partial % problem.divisor;
    lastRemainder = remainder;
    if (remainder && index + 1 < problem.digits.length) {
      cells[index + 1].textContent = remainder;
    }
  }
  if (inputError) {
    answerInput.setAttribute('aria-invalid', 'true');
    answerStatus.textContent = inputError;
  } else {
    answerInput.removeAttribute('aria-invalid');
    if (answerInput.value.length === problem.digits.length) {
      answerStatus.textContent = `Rigtigt! Svaret er ${problem.dividend / problem.divisor}.`;
    } else if (answerInput.value.length) {
      answerStatus.textContent = lastRemainder
        ? `Rigtigt indtil nu. Rest ${lastRemainder} over næste ciffer.`
        : 'Rigtigt indtil nu. Ingen rest.';
    } else {
      answerStatus.textContent = '';
    }
  }
}

function setProblem(dividend, divisor) {
  problem = {dividend, divisor, digits: String(dividend)};
  dividendInput.value = String(dividend);
  divisorInput.value = String(divisor);
  divisionDigits.setAttribute('aria-label', `Tal der skal deles: ${dividend}`);
  divisionDigits.replaceChildren();
  for (const digit of problem.digits) {
    const cell = document.createElement('span');
    cell.className = 'division-digit';
    const remainder = document.createElement('span');
    remainder.className = 'division-remainder';
    remainder.setAttribute('aria-hidden', 'true');
    cell.append(remainder, document.createTextNode(digit));
    divisionDigits.append(cell);
  }
  divisionDivisor.textContent = divisor;
  answerInput.value = '';
  answerInput.maxLength = problem.digits.length;
  answerInput.style.setProperty('--answer-digits', `${problem.digits.length}ch`);
  answerInput.setAttribute('aria-label', `Svar på ${dividend} divideret med ${divisor}, ét ciffer ad gangen`);
  problemStatus.textContent = '';
  renderAnswer();
}

problemForm.addEventListener('submit', event => {
  event.preventDefault();
  const dividendText = dividendInput.value.trim();
  const divisorText = divisorInput.value.trim();
  if (!/^[0-9]{1,4}$/.test(dividendText) || !/^[0-9]{1,2}$/.test(divisorText) || Number(divisorText) === 0) {
    problemStatus.textContent = 'Skriv et tal fra 0 til 9999 og en divisor fra 1 til 99. Opgaven blev ikke ændret.';
    return;
  }
  const dividend = Number(dividendText);
  const divisor = Number(divisorText);
  if (dividend % divisor !== 0) {
    problemStatus.textContent = 'Opgaven skal gå op uden rest. Vælg andre tal. Opgaven blev ikke ændret.';
    return;
  }
  setProblem(dividend, divisor);
});

function newProblem() {
  const divisor = 2 + Math.floor(Math.random() * 8);
  const quotient = 100 + Math.floor(Math.random() * 900);
  setProblem(divisor * quotient, divisor);
}

document.getElementById('random-problem').addEventListener('click', newProblem);

answerInput.addEventListener('input', () => {
  const digits = answerInput.value.replace(/[^0-9]/g, '');
  const invalid = digits !== answerInput.value;
  if (invalid) answerInput.value = digits;
  renderAnswer(invalid ? 'Brug kun cifre fra 0 til 9.' : '');
});

document.getElementById('reset-answer').addEventListener('click', () => {
  answerInput.value = '';
  renderAnswer();
  answerInput.focus();
});

newProblem();
