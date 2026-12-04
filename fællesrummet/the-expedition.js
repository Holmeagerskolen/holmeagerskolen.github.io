import {questions} from './expedition-questions.js';

const entryKey = 'faellesrummet-expedition-entry';
const progressKey = 'faellesrummet-expedition-progress';
export function connectExpedition(client, user) {
  if (!user || sessionStorage.getItem(entryKey) !== 'open') {
    location.replace('index.html');
    return;
  }
  start(client, user.id);
}

function start(client, playerId) {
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
  const trophyStatus = document.querySelector('#expedition-trophy-status');
  const retry = document.querySelector('#expedition-trophy-retry');
  const playerProgress = progressKey + ':' + playerId;
  let trophySaved = false;
  let savingTrophy = false;

  async function saveTrophy() {
    if (trophySaved || savingTrophy || unlocked !== questions.length) return;
    savingTrophy = true;
    retry.hidden = true;
    trophyStatus.textContent = 'Gemmer trofæet …';
    try {
      const {error} = await client.rpc('complete_expedition');
      if (error) throw error;
      trophySaved = true;
      trophyStatus.textContent = 'Trofæet er gemt på din spillerkonto.';
    } catch (error) {
      trophyStatus.textContent = 'Trofæet kunne ikke gemmes lige nu.';
      retry.hidden = false;
      console.error('Kunne ikke gemme The Expedition-trofæet.', error);
    } finally {
      savingTrophy = false;
    }
  }

  retry.addEventListener('click', saveTrophy);

  let unlocked = 0;
  try {
    const current = localStorage.getItem(playerProgress);
    const legacy = current === null ? localStorage.getItem(progressKey) : null;
    const saved = Number(current ?? legacy);
    if (Number.isInteger(saved) && saved >= 0 && saved <= questions.length) unlocked = saved;
    if (legacy !== null) {
      localStorage.setItem(playerProgress, String(unlocked));
      localStorage.removeItem(progressKey);
    }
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
    } else {
      if (focus) finished.querySelector('h2').focus();
      void saveTrophy();
    }
  }

  function advanceIfCorrect() {
    if (index >= questions.length ||
        answer.value.trim().toLowerCase() !== questions[index].answer.trim().toLowerCase()) return false;
    unlocked = Math.max(unlocked, index + 1);
    try {
      localStorage.setItem(playerProgress, String(unlocked));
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
