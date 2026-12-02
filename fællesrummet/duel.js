const byId = id => document.getElementById(id);
const status = byId('duel-status');
const lobby = byId('duel-lobby');
const panel = byId('duel-room');
const form = byId('duel-answer-form');
const input = byId('duel-answer');
const challenges = byId('duel-challenges');
const challengeList = byId('duel-challenges-list');
const challengeStatus = byId('duel-challenges-status');
const watch = byId('duel-watch');
const watchList = byId('duel-watch-list');
const watchMatch = byId('duel-watch-match');
const watchStatus = byId('duel-watch-status');
const storageKey = 'gangeklar-duel-room';

function prepareBoard(id) {
  const board = byId(id);
  for (let index = 0; index < 81; index++) {
    const cell = document.createElement('span');
    cell.textContent = (Math.floor(index / 9) + 1) + ' × ' + (index % 9 + 1);
    board.append(cell);
  }
  return (solved, active) => {
    const completed = new Set(solved);
    for (const [index, cell] of Array.from(board.children).entries()) {
      cell.classList.toggle('solved', completed.has(index));
      if (index === active) cell.setAttribute('aria-current', 'true');
      else cell.removeAttribute('aria-current');
    }
  };
}

async function connect() {
  const [{createClient}, {url, key}] = await Promise.all([
    import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm'),
    import('./config.js')
  ]);
  const client = createClient(url, key);
  const {data} = await client.auth.getSession();
  if (!data.session) {
    const link = document.createElement('a');
    link.href = 'index.html';
    link.textContent = 'Log ind på forsiden';
    status.replaceChildren(link, ' for at spille duel.');
    return;
  }

  let room;
  let busy = false;
  let pendingAnswer = false;
  let watchBusy = false;
  let challengesBusy = false;
  let challengeCodes;
  let watchedCode;
  let listedCodes = '';
  let liveRooms = [];
  const drawPlayer = prepareBoard('duel-board');
  const drawHost = prepareBoard('duel-watch-host');
  const drawGuest = prepareBoard('duel-watch-guest');

  function renderWatched() {
    const selected = liveRooms.find(item => item.code === watchedCode);
    watchMatch.hidden = !selected;
    for (const button of watchList.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.code === watchedCode));
    }
    if (!selected) return;
    const names = [selected.host_name, selected.guest_name];
    byId('duel-watch-name').textContent = names.join(' vs. ');
    byId('duel-watch-result').textContent = selected.winner ? names[selected.winner - 1] + ' vandt' : '';
    byId('duel-watch-host-count').textContent = names[0] + ' · ' + selected.host_solved.length + '/81';
    byId('duel-watch-guest-count').textContent = names[1] + ' · ' + selected.guest_solved.length + '/81';
    drawHost(selected.host_solved);
    drawGuest(selected.guest_solved);
  }

  async function refreshSpectators() {
    if (room || watchBusy || location.hash !== '#duel') return;
    watchBusy = true;
    try {
      const {data, error} = await client.rpc('gangeklar_watch_duels', {watched_code:watchedCode ?? null});
      if (error) throw error;
      liveRooms = data;
      if (watchedCode && !data.some(item => item.code === watchedCode)) {
        watchedCode = undefined;
        watchStatus.textContent = 'Duellen er afsluttet eller ikke længere aktiv.';
      } else {
        watchStatus.textContent = data.length ? 'Vælg en duel for at følge begge spillere.' : 'Der er ingen igangværende dueller.';
      }
      const activeRooms = data.filter(item => !item.winner);
      const codes = activeRooms.map(item => item.code).join(',');
      if (!activeRooms.length && !watchedCode) watchStatus.textContent = 'Der er ingen igangværende dueller.';
      if (listedCodes !== codes) {
        listedCodes = codes;
        watchList.replaceChildren();
        for (const item of activeRooms) {
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.code = item.code;
          button.textContent = item.host_name + ' vs. ' + item.guest_name;
          button.addEventListener('click', () => {
            watchedCode = item.code;
            renderWatched();
          });
          watchList.append(button);
        }
      }
      renderWatched();
    } catch {
      watchStatus.textContent = 'Liveoversigten er ikke tilgængelig lige nu.';
    } finally {
      watchBusy = false;
    }
  }

  async function refreshChallenges() {
    if (room || challengesBusy || document.hidden || location.hash !== '#duel') return;
    challengesBusy = true;
    try {
      const {data, error} = await client.rpc('gangeklar_open_duels');
      if (error) throw error;
      challengeStatus.textContent = data.length ? '' : 'Der er ingen åbne udfordringer lige nu.';
      const codes = data.map(item => item.code).join(',');
      if (challengeCodes === codes) return;
      challengeCodes = codes;
      challengeList.replaceChildren();
      for (const item of data) {
        const row = document.createElement('li');
        const name = document.createElement('span');
        name.textContent = item.host_name;
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Deltag';
        button.setAttribute('aria-label', 'Deltag i udfordring fra ' + item.host_name);
        button.addEventListener('click', () => void request('join_open', {room_code:item.code}));
        row.append(name, button);
        challengeList.append(row);
      }
    } catch {
      challengeStatus.textContent = 'Åbne udfordringer kunne ikke hentes.';
    } finally {
      challengesBusy = false;
    }
  }

  function render(next) {
    const changed = !room || next.code !== room.code || next.mine !== room.mine;
    room = next;
    lobby.hidden = true;
    watch.hidden = true;
    challenges.hidden = true;
    panel.hidden = false;
    sessionStorage.setItem(storageKey, room.code);
    byId('duel-code').textContent = room.code;
    byId('duel-mine').value = room.mine;
    byId('duel-theirs').value = room.theirs;
    const canAnswer = room.table !== null && !room.finished;
    const focus = canAnswer && (form.hidden || changed);
    form.hidden = !canAnswer;
    drawPlayer(room.solved ?? [], canAnswer ? (room.table - 1) * 9 + room.factor - 1 : undefined);
    byId('duel-question').textContent = canAnswer ? room.table + ' × ' + room.factor + ' = ?' : '';
    if (room.finished) status.textContent = room.won ? 'Du vandt duellen!' : 'Din modstander vandt duellen.';
    else if (room.waiting) status.textContent = room.open
      ? 'Din udfordring er åben. Du kan også dele holdkoden.' : 'Del holdkoden med din modstander.';
    else if (!canAnswer) status.textContent = 'Starter om ' + room.countdown + ' sek.';
    else status.textContent = 'Dig ' + room.mine + '/' + room.total + ' · Modstander ' + room.theirs + '/' + room.total;
    if (focus) {
      input.value = '';
      if (location.hash === '#duel') input.focus();
    }
  }

  async function request(action, params = {}) {
    if (busy) return;
    busy = true;
    try {
      const {data, error} = await client.rpc('gangeklar_duel', {action, ...params});
      if (error) {
        status.textContent = error.code === 'PGRST202' ? 'Dueller er endnu ikke aktiveret i Supabase.' :
          error.code === 'P0001' ? error.message : 'Forbindelsen blev afbrudt. Prøv igen.';
        return;
      }
      render(data);
      if (action === 'answer' && !data.accepted && !form.hidden) {
        status.textContent = 'Prøv igen.';
        input.select();
      }
    } catch {
      status.textContent = 'Forbindelsen blev afbrudt. Prøv igen.';
    } finally {
      busy = false;
      if (pendingAnswer) {
        pendingAnswer = false;
        sendAnswer();
      }
    }
  }

  function sendAnswer() {
    if (!room || form.hidden || !/^[0-9]{1,2}$/.test(input.value)) return;
    if (busy) {
      pendingAnswer = true;
      return;
    }
    void request('answer', {room_code:room.code, question_index:room.mine, answer:Number(input.value)});
  }

  form.addEventListener('submit', event => { event.preventDefault(); sendAnswer(); });
  input.addEventListener('input', () => {
    if (room && Number(input.value) === room.table * room.factor) sendAnswer();
  });
  byId('duel-create').addEventListener('click', () => {
    void request(byId('duel-open').checked ? 'create_open' : 'create');
  });
  byId('duel-join').addEventListener('submit', event => {
    event.preventDefault();
    void request('join', {room_code:event.currentTarget.elements.code.value.trim().toUpperCase()});
  });
  byId('duel-leave').addEventListener('click', async () => {
    if (busy) return;
    if (room?.open) await request('close_open', {room_code:room.code});
    room = undefined;
    sessionStorage.removeItem(storageKey);
    lobby.hidden = false;
    panel.hidden = true;
    watch.hidden = false;
    challenges.hidden = false;
    void refreshSpectators();
    void refreshChallenges();
    status.textContent = 'Opret en duel, eller deltag med en holdkode.';
  });
  const fullscreen = byId('duel-fullscreen');
  fullscreen.hidden = typeof watchMatch.requestFullscreen !== 'function';
  fullscreen.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement === watchMatch) await document.exitFullscreen();
      else await watchMatch.requestFullscreen();
    } catch {
      byId('duel-fullscreen-status').textContent = 'Fuldskærm kunne ikke åbnes i denne browser.';
    }
  });
  document.addEventListener('fullscreenchange', () => {
    fullscreen.textContent = document.fullscreenElement === watchMatch ? 'Luk fuldskærm' : 'Fuldskærm';
    byId('duel-fullscreen-status').textContent = '';
  });

  lobby.hidden = false;
  watch.hidden = false;
  challenges.hidden = false;
  status.textContent = 'Opret en duel, eller deltag med en holdkode.';
  function resume() {
    if (location.hash !== '#duel') return;
    const saved = sessionStorage.getItem(storageKey);
    if (!room && saved) void request('read', {room_code:saved});
    else if (!room) {
      void refreshSpectators();
      void refreshChallenges();
    }
    else if (!form.hidden) input.focus();
  }
  window.addEventListener('hashchange', resume);
  resume();
  window.setInterval(refreshChallenges, 2500);
  window.setInterval(() => {
    void refreshSpectators();
    if (location.hash === '#duel' && room && !room.finished) {
      void request('read', {room_code:room.code});
    }
  }, 750);
}

connect().catch(() => { status.textContent = 'Duellen kunne ikke indlæses. Prøv igen.'; });
