import {questions} from './expedition-questions.js';

const entryKey = 'faellesrummet-expedition-entry';
const progressKey = 'faellesrummet-expedition-progress';
if (sessionStorage.getItem(entryKey) === 'open') {
  start();
} else {
  location.replace('index.html');
}

function start() {
  const page = document.querySelector('#expedition');
  const round = document.querySelector('#expedition-round');
  const progress = document.querySelector('#expedition-progress');
  const hint = document.querySelector('#expedition-hint');
  const question = document.querySelector('#expedition-question');
  const form = document.querySelector('#expedition-form');
  const answer = document.querySelector('#expedition-answer');
  const feedback = document.querySelector('#expedition-feedback');
  const finished = document.querySelector('#expedition-finished');
  const review = document.querySelector('#expedition-review');
  const steps = document.querySelector('#expedition-steps');

  let unlocked = 0;
  try {
    const saved = Number(localStorage.getItem(progressKey));
    if (Number.isInteger(saved) && saved >= 0 && saved <= questions.length) unlocked = saved;
  } catch {
    // Progress is still available for the current page.
  }
  let index = unlocked;

  function show(next, focus = false) {
    index = next;
    const complete = index === questions.length;
    round.hidden = complete;
    finished.hidden = !complete;
    review.hidden = unlocked === 0;
    review.open = false;
    steps.replaceChildren();
    for (let previous = 0; previous < unlocked; previous++) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = previous + 1;
      button.setAttribute('aria-label', 'Gåde ' + (previous + 1));
      button.addEventListener('click', () => show(previous, true));
      steps.append(button);
    }
    if (!complete) {
      const task = questions[index];
      progress.textContent = 'Gåde ' + (index + 1) + ' af ' + questions.length;
      hint.textContent = task.message ?? '';
      hint.hidden = !task.message;
      question.textContent = task.question;
      answer.value = '';
      feedback.textContent = '';
      if (focus) answer.focus();
    } else if (focus) {
      finished.querySelector('h2').focus();
    }
  }

  function advanceIfCorrect() {
    if (index >= questions.length ||
        answer.value.trim().toLowerCase() !== questions[index].answer.trim().toLowerCase()) return false;
    unlocked = Math.max(unlocked, index + 1);
    try {
      localStorage.setItem(progressKey, String(unlocked));
    } catch {
      // Continue even if the browser blocks storage.
    }
    show(index + 1, true);
    return true;
  }

  answer.addEventListener('input', event => {
    feedback.textContent = '';
    if (!event.isComposing) advanceIfCorrect();
  });
  answer.addEventListener('compositionend', advanceIfCorrect);
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (answer.value.trim() && !advanceIfCorrect()) {
      feedback.textContent = 'Prøv igen.';
      answer.select();
    }
  });
  document.querySelector('#expedition-resume').addEventListener('click', () => show(unlocked, true));
  page.hidden = false;
  show(unlocked);
}
