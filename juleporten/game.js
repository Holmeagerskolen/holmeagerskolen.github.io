const puzzles = [
  ['Hint: A', 'b'], ['Hint: 2', '3'], ['Hint: Three', 'Four'],
  ['firkant', 'femkant'], ['So', 'La'], ['Lørdag', 'Søndag'],
  ['Uranus', 'Neptun'], ['Holland', 'Danmark'], ['Skytte', 'Stenbuk'],
  ['100', '121'], ['Knægt', 'Dame'], ['Mu', 'Nu'], ['s', 'd'],
  ['Kakuna', 'Beedrill'], ['Sudan', 'Libyen'], ['Abraham Lincoln', 'Andrew Johnson'],
  ['Siebzehn', 'Achtzehn'], ['Octadecan', 'Nonadecan'], ['Junglebogen', 'Aristocats'],
  ['210', '231'], ['10101', '10110'], ['Titan', 'Vanadium'],
  ['Lille Juleaften', 'Juleaften'], ['Opal', 'Sølv']
];

function start() {
  let player = 'guest';
  try {
    player = sessionStorage.getItem('juleporten-player') || player;
  } catch {
    // Embedded visitors can still play when browser storage is blocked.
  }

  const get = id => document.getElementById(id);
  const welcome = get('easy-welcome');
  const puzzle = get('easy-one').querySelector('.easy-puzzle');
  const input = get('easy-answer');
  const music = get('easy-music');
  const musicToggle = get('easy-music-toggle');
  const musicKey = 'juleporten-music';
  music.volume = 0.35;
  let musicEnabled = true;
  try {
    musicEnabled = localStorage.getItem(musicKey) !== 'off';
  } catch {
    // The sound control remains available without browser storage.
  }
  const feedback = get('easy-feedback');
  const review = get('easy-review');
  const steps = get('easy-steps');
  const finished = get('easy-finished');
  const key = 'faellesrummet-easy-one-progress:' + player;
  const lights = puzzles.map(() => document.createElement('span'));
  get('easy-lights').append(...lights);
  let progress = 0;
  try {
    const saved = Number(localStorage.getItem(key));
    if (Number.isInteger(saved) && saved >= 0 && saved <= puzzles.length) progress = saved;
  } catch {
    // The game remains available without browser storage.
  }
  let index;
  let replayProgress = null;

  function updateMusic() {
    musicToggle.textContent = musicEnabled ? 'Musik til' : 'Musik fra';
    musicToggle.setAttribute('aria-pressed', String(musicEnabled));
    if (musicEnabled && !puzzle.hidden && index < puzzles.length) {
      // A returning player may need to interact with the page before playback is allowed.
      if (music.paused) music.play().catch(() => {});
    } else {
      music.pause();
    }
  }

  musicToggle.addEventListener('click', () => {
    musicEnabled = !musicEnabled;
    try {
      localStorage.setItem(musicKey, musicEnabled ? 'on' : 'off');
    } catch {
      // Keep the choice for this visit.
    }
    updateMusic();
  });
  input.addEventListener('click', updateMusic);

  function show(next, focus = false) {
    index = next;
    const complete = index === puzzles.length;
    get('easy-round').hidden = complete;
    updateMusic();
    finished.hidden = !complete;
    const visibleProgress = replayProgress ?? progress;
    const gateIsOpen = visibleProgress === puzzles.length;
    get('easy-gate').hidden = gateIsOpen;
    get('easy-village').hidden = !gateIsOpen;
    get('easy-progress').textContent = complete ? '' : 'Gåde ' + (index + 1) + ' af ' + puzzles.length;
    lights.forEach((light, i) => light.classList.toggle('is-lit', i < visibleProgress));
    review.hidden = visibleProgress === 0 && progress === 0;
    review.open = false;
    steps.replaceChildren(...puzzles.slice(0, visibleProgress).map((_, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = i + 1;
      button.setAttribute('aria-label', 'Gåde ' + (i + 1));
      button.addEventListener('click', () => show(i, true));
      return button;
    }));
    if (complete) {
      if (focus) finished.querySelector('h2').focus();
    } else {
      get('easy-question').textContent = puzzles[index][0];
      input.value = '';
      feedback.textContent = '';
      if (focus) input.focus();
    }
  }

  const normalize = value => value.trim().normalize('NFC').toLocaleLowerCase('da-DK');
  function advance() {
    if (index >= puzzles.length || normalize(input.value) !== normalize(puzzles[index][1])) return false;
    if (replayProgress !== null) replayProgress = Math.max(replayProgress, index + 1);
    if (index === progress) {
      progress++;
      try {
        localStorage.setItem(key, String(progress));
      } catch {
        // Keep playing if browser storage is unavailable.
      }
    }
    show(index + 1, true);
    return true;
  }

  input.addEventListener('input', event => {
    feedback.textContent = '';
    updateMusic();
    if (!event.isComposing) advance();
  });
  input.addEventListener('compositionend', advance);
  get('easy-form').addEventListener('submit', event => {
    event.preventDefault();
    if (input.value.trim() && !advance()) feedback.textContent = 'Prøv igen.';
  });
  function showWelcome() {
    puzzle.hidden = true;
    show(0);
    welcome.showModal();
  }
  welcome.addEventListener('close', () => {
    puzzle.hidden = false;
    updateMusic();
    input.focus();
  });
  get('easy-restart').addEventListener('click', () => {
    replayProgress = 0;
    showWelcome();
  });
  get('easy-resume').addEventListener('click', () => {
    replayProgress = null;
    show(progress, true);
  });
  get('easy-one').hidden = false;
  if (progress === 0) showWelcome();
  else show(progress);
}

start();
