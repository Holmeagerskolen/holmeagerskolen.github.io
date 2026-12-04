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
const ratingStatus = byId('gangeklar-rating-status');
const ratingList = byId('gangeklar-rating-list');
const divisionMode = document.body.dataset.variant === 'division';
const gameName = divisionMode ? 'divisionsdyst' : 'gangeklar';
const matchRpc = gameName + '_match';
const listRpc = gameName + '_match_list';
const storageKey = gameName + '-match-room';

function expression(table, factor) {
  return divisionMode ? table * factor + ' ÷ ' + table : table + ' × ' + factor;
}

function prepareBoard(board) {
  for (let index = 0; index < 81; index++) {
    const cell = document.createElement('span');
    cell.textContent = expression(Math.floor(index / 9) + 1, index % 9 + 1);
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
    ratingStatus.textContent = 'Log ind for at se ratingen.';
    return;
  }
  let accessToken = data.session.access_token;
  client.auth.onAuthStateChange((_event, session) => { accessToken = session?.access_token; });

  async function refreshRating() {
    const {data, error} = await client.rpc('game_rating_board', {p_game:gameName});
    if (error) {
      ratingStatus.textContent = 'Gangeklar-rating kunne ikke hentes.';
      return;
    }
    const mine = data.find(player => player.is_me);
    ratingStatus.textContent = mine
      ? 'Din rating: ' + mine.rating + ' · ' + mine.games + ' ratede dueller'
      : 'Din rating starter på 1000.';
    ratingList.replaceChildren();
    for (const player of data) {
      const item = document.createElement('li');
      item.textContent = player.username + ' · ' + player.rating;
      if (player.is_me) item.setAttribute('aria-current', 'true');
      ratingList.append(item);
    }
  }

  void refreshRating();

  let room;
  let roomGeneration = 0;
  let busy = false;
  let controlPending = false;
  let pendingAnswer = false;
  let watchBusy = false;
  let challengesBusy = false;
  let challengeCodes;
  let watchedCode;
  let listedCodes = '';
  let liveRooms = [];
  const drawPlayer = prepareBoard(byId('duel-board'));
  const spectatorBoards = byId('duel-watch-boards');
  const opponentScores = byId('duel-opponents');
  let spectatorPanels = [];
  let opponentPanels = [];
  const matchup = item => item.players.map(player => player.name).join(' vs. ');

  function renderScores(container, panels, players, withBoards) {
    while (panels.length > players.length) panels.pop().element.remove();
    players.forEach((player, index) => {
      if (!panels[index]) {
        const element = document.createElement('section');
        const label = document.createElement('p');
        element.append(label);
        let draw;
        if (withBoards) {
          const board = document.createElement('div');
          board.className = 'board';
          element.append(board);
          draw = prepareBoard(board);
        }
        container.append(element);
        panels[index] = {element, label, draw};
      }
      panels[index].label.textContent = player.name + ' · ' + player.score + '/81';
      panels[index].draw?.(player.solved);
    });
  }

  function renderWatched() {
    const selected = liveRooms.find(item => item.code === watchedCode);
    watchMatch.hidden = !selected;
    for (const button of watchList.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.code === watchedCode));
    }
    if (!selected) return;
    byId('duel-watch-name').textContent = matchup(selected);
    byId('duel-watch-result').textContent = selected.winner ? selected.winner + ' vandt sidste runde' : '';
    renderScores(spectatorBoards, spectatorPanels, selected.players, true);
  }

  async function refreshSpectators() {
    if (room || watchBusy || location.hash !== '#duel') return;
    watchBusy = true;
    try {
      const {data, error} = await client.rpc(listRpc, {list_type:'watch', watched_code:watchedCode ?? null});
      if (error) throw error;
      liveRooms = data;
      if (watchedCode && !data.some(item => item.code === watchedCode)) {
        watchedCode = undefined;
        watchStatus.textContent = 'Duellen er afsluttet eller ikke længere aktiv.';
      } else {
        watchStatus.textContent = data.length ? 'Vælg en duel for at følge spillerne.' : 'Der er ingen igangværende dueller.';
      }
      const activeRooms = data;
      const codes = activeRooms.map(item => item.code + ':' + matchup(item)).join(',');
      if (!activeRooms.length && !watchedCode) watchStatus.textContent = 'Der er ingen igangværende dueller.';
      if (listedCodes !== codes) {
        listedCodes = codes;
        watchList.replaceChildren();
        for (const item of activeRooms) {
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.code = item.code;
          button.textContent = matchup(item);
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
      const {data, error} = await client.rpc(listRpc, {list_type:'open'});
      if (error) throw error;
      challengeStatus.textContent = data.length ? '' : 'Der er ingen åbne udfordringer lige nu.';
      const codes = data.map(item => item.code + ':' + matchup(item)).join(',');
      if (challengeCodes === codes) return;
      challengeCodes = codes;
      challengeList.replaceChildren();
      for (const item of data) {
        const row = document.createElement('li');
        const name = document.createElement('span');
        name.textContent = matchup(item) + ' · ' + item.players.length + '/4' + (item.players.length > 1 ? ' · I gang' : '');
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Deltag';
        button.setAttribute('aria-label', 'Deltag i ' + matchup(item));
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
    const changed = !room || next.code !== room.code || next.mine !== room.mine || next.round !== room.round;
    const roundCompleted = room && next.round !== room.round;
    room = next;
    lobby.hidden = true;
    watch.hidden = true;
    challenges.hidden = true;
    panel.hidden = false;
    sessionStorage.setItem(storageKey, room.code);
    byId('duel-code').textContent = room.code;
    byId('duel-mine').value = room.mine;
    renderScores(opponentScores, opponentPanels, room.players.filter(player => !player.mine), false);
    const canAnswer = room.table !== null;
    const focus = canAnswer && (form.hidden || changed);
    form.hidden = !canAnswer;
    drawPlayer(room.solved ?? [], canAnswer ? (room.table - 1) * 9 + room.factor - 1 : undefined);
    byId('duel-question').textContent = canAnswer ? expression(room.table, room.factor) + ' = ?' : '';
    if (room.waiting) status.textContent = room.open
      ? 'Din udfordring er åben. Du kan også dele holdkoden.' : 'Del holdkoden med din modstander.';
    else if (room.awaiting_ready) status.textContent = (room.winner ? room.winner + ' vandt! ' : '')
      + (room.ready ? 'Du er klar. Venter på de andre spillere.' : 'Vil du spille videre eller forlade spillet?');
    else if (!canAnswer) status.textContent = (room.winner ? room.winner + ' vandt! ' : '') + 'Runde ' + room.round + ' starter om ' + room.countdown + ' sek.';
    else status.textContent = 'Runde ' + room.round + ' · Dig ' + room.mine + '/' + room.total;
    byId('duel-ready').hidden = !room.awaiting_ready;
    byId('duel-ready').disabled = !!room.ready || controlPending;
    byId('duel-ready').textContent = room.ready ? 'Du er klar' : 'Bliv i spillet';
    byId('duel-leave').textContent = room.awaiting_ready ? 'Forlad spillet' : 'Tilbage til duellobbyen';
    if (roundCompleted) void refreshRating();
    if (focus) {
      input.value = '';
      if (location.hash === '#duel') input.focus();
    }
  }

  async function request(action, params = {}) {
    if (busy || (controlPending && action === 'read')) return;
    busy = true;
    const generation = roomGeneration;
    try {
      const {data, error} = await client.rpc(matchRpc, {action, ...params});
      if (generation !== roomGeneration) return;
      if (error) {
        if (action === 'read' && error.code === 'P0001'
            && (error.message === 'Du deltager ikke i dette spil.'
              || error.message === 'Spillet blev ikke fundet, eller koden er udløbet.')) {
          showLobby();
        }
        status.textContent = error.code === 'PGRST202' ? 'Dueller er endnu ikke aktiveret i Supabase.' :
          error.code === 'P0001' ? error.message : 'Forbindelsen blev afbrudt. Prøv igen.';
        return;
      }
      if (action !== 'leave') render(data);
      if (action === 'answer' && !data.accepted && !form.hidden) {
        status.textContent = 'Prøv igen.';
        input.select();
      }
      return true;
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
    void request('answer', {room_code:room.code, question_index:room.mine, round_index:room.round, answer:Number(input.value)});
  }

  form.addEventListener('submit', event => { event.preventDefault(); sendAnswer(); });
  input.addEventListener('input', () => {
    if (room && Number(input.value) === (divisionMode ? room.factor : room.table * room.factor)) sendAnswer();
  });
  byId('duel-create').addEventListener('click', () => {
    void request(byId('duel-open').checked ? 'create_open' : 'create');
  });
  byId('duel-join').addEventListener('submit', event => {
    event.preventDefault();
    void request('join', {room_code:event.currentTarget.elements.code.value.trim().toUpperCase()});
  });
  function showLobby() {
    roomGeneration++;
    room = undefined;
    sessionStorage.removeItem(storageKey);
    lobby.hidden = false;
    panel.hidden = true;
    watch.hidden = false;
    challenges.hidden = false;
  }

  async function roomAction(action) {
    if (controlPending || !room) return;
    controlPending = true;
    const generation = roomGeneration;
    const code = room.code;
    const round = room.round;
    byId('duel-ready').disabled = true;
    byId('duel-leave').disabled = true;
    try {
      while (busy && generation === roomGeneration) {
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      if (generation !== roomGeneration || !room || room.code !== code) return;
      if (!await request(action, {room_code:code, ...(action === 'ready' ? {round_index:round} : {})})) return;
      if (action === 'leave') {
        showLobby();
        void refreshSpectators();
        void refreshChallenges();
        void refreshRating();
        status.textContent = 'Opret en duel, eller deltag med en holdkode.';
      }
    } finally {
      controlPending = false;
      byId('duel-ready').disabled = !!room?.ready;
      byId('duel-leave').disabled = false;
    }
  }
  byId('duel-ready').addEventListener('click', () => void roomAction('ready'));
  byId('duel-leave').addEventListener('click', () => void roomAction('leave'));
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
    if (location.hash !== '#duel') {
      const code = room?.code;
      showLobby();
      if (code) {
        const reportLeaveError = error => {
          if (!room) status.textContent = 'Duellen kunne ikke forlades med det samme. Du fjernes efter cirka 20 sekunder uden forbindelse.';
          console.error('Duellen kunne ikke forlades.', error);
        };
        void client.rpc(matchRpc, {action:'leave', room_code:code}).then(({error}) => {
          if (error) reportLeaveError(error);
          else void refreshRating();
        }).catch(reportLeaveError);
      }
      return;
    }
    const saved = sessionStorage.getItem(storageKey);
    if (!room && saved) void request('read', {room_code:saved});
    else if (!room) {
      void refreshSpectators();
      void refreshChallenges();
    }
    else if (!form.hidden) input.focus();
  }
  window.addEventListener('hashchange', resume);
  window.addEventListener('pagehide', () => {
    if (!room || !accessToken) return;
    void fetch(url + '/rest/v1/rpc/' + matchRpc, {
      method:'POST', keepalive:true,
      headers:{apikey:key, Authorization:'Bearer ' + accessToken, 'Content-Type':'application/json'},
      body:JSON.stringify({action:'leave', room_code:room.code})
    }).then(response => {
      if (!response.ok) console.error('Duellen kunne ikke forlades.', response.status);
    }).catch(error => console.error('Duellen kunne ikke forlades.', error));
  });
  resume();
  window.setInterval(refreshChallenges, 2500);
  window.setInterval(() => {
    void refreshSpectators();
    if (location.hash === '#duel' && room) {
      void request('read', {room_code:room.code});
    }
  }, 750);
}

connect().catch(() => { status.textContent = 'Duellen kunne ikke indlæses. Prøv igen.'; });
