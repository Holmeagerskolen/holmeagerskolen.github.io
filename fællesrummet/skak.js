import {chessPiece} from './chess-pieces.js';

const byId = id => document.getElementById(id);
const status = byId('chess-status');
const board = byId('chess-board');
const lobby = byId('chess-lobby');
const match = byId('chess-match');
const promotion = byId('chess-promotion');
const watch = byId('chess-watch');
const watchList = byId('chess-watch-list');
const watchStatus = byId('chess-watch-status');
const watchHeading = byId('chess-watch-heading');
const watchTurn = byId('chess-watch-turn');
const fullscreen = byId('chess-watch-fullscreen');
const pieceNames = {k:'konge', q:'dronning', r:'tårn', b:'løber', n:'springer', p:'bonde'};
const cancelPremove = byId('chess-cancel-premove');
const premoveStatus = byId('chess-premove-status');
const colors = {w:'Hvid', b:'Sort'};
const decode = move => ({from:move.slice(0, 2), to:move.slice(2, 4), promotion:move[4]});
const roomKey = 'faellesrummet-chess-room';

async function connect() {
  const [{createClient}, {url, key}, {Chess}] = await Promise.all([
    import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm'),
    import('./config.js'),
    import('https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm')
  ]);
  const client = createClient(url, key);
  const {data} = await client.auth.getSession();
  if (!data.session) {
    const link = document.createElement('a');
    link.href = 'index.html';
    link.textContent = 'Log ind på forsiden';
    status.replaceChildren(link, ' for at spille skak.');
    return;
  }

  const user = data.session.user.id;
  let room;
  let game;
  let selected;
  let promotionTarget;
  let busy = false;
  let premove;
  let snapshotAt = 0;
  let flagged = false;
  let watching = false;
  let watchListing = false;
  let listedGames;
  const matchup = item => item.white_name + ' vs. ' + item.black_name;

  function ready() {
    return watching ? room.ready : room.black_id;
  }

  async function loadLiveGames() {
    if (room || watchListing || document.hidden) return;
    watchListing = true;
    try {
      const games = await rpc('chess_watch');
      watchStatus.textContent = games.length ? '' : 'Der er ingen igangværende skakpartier.';
      const signature = JSON.stringify(games.map(item => [item.code, matchup(item)]));
      if (listedGames === signature) return;
      listedGames = signature;
      watchList.replaceChildren();
      for (const item of games) {
        const row = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = matchup(item);
        button.addEventListener('click', () => void run(async () => {
          const [current] = await rpc('chess_watch', {watched_code:item.code});
          if (!current) throw new Error('Partiet er ikke længere tilgængeligt.');
          showRoom(current, true);
        }));
        row.append(button);
        watchList.append(row);
      }
    } catch {
      watchStatus.textContent = 'Livepartier kunne ikke hentes.';
    } finally {
      watchListing = false;
    }
  }

  function myColor() {
    return room.white_id === user ? 'w' : 'b';
  }

  function clockRemaining(color) {
    const saved = color === 'w' ? room.white_ms : room.black_ms;
    if (saved == null) return null;
    if (!room.turn_started_at || game.turn() !== color) return saved;
    const elapsed = Number(room.server_ms) - Date.parse(room.turn_started_at) +
      (performance.now() - snapshotAt);
    return Math.max(0, saved - Math.max(0, elapsed));
  }

  function updateClocks() {
    for (const [color, label] of Object.entries(colors)) {
      const remaining = clockRemaining(color);
      const seconds = Math.ceil(remaining / 1000);
      byId('chess-time-' + color).textContent = remaining === null ? '–' :
        Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
      const clock = byId('chess-clock-' + color);
      const active = Boolean(ready() && game.turn() === color && !game.isGameOver() && !flagged);
      if (active) clock.setAttribute('aria-current', 'true');
      else clock.removeAttribute('aria-current');
      clock.firstElementChild.textContent = label + (active ? ' i trækket' : '');
    }
  }

  function updatePremove(message) {
    premoveStatus.textContent = message ?? (premove ? 'Planlagt træk ' + premove.from + ' → ' + premove.to :
      'Du kan planlægge et træk, mens modstanderen tænker.');
    cancelPremove.hidden = !premove;
  }

  async function rpc(name, params) {
    const {data, error} = await client.rpc(name, params);
    if (error) {
      if (error.code === 'PGRST202') {
        throw new Error('Denne skakfunktion er endnu ikke aktiveret i Supabase.', {cause:error});
      }
      throw new Error(error.code === 'P0001' ? error.message : 'Forbindelsen blev afbrudt. Prøv igen.');
    }
    return data;
  }

  function showRoom(next, spectating = watching) {
    const nextGame = new Chess();
    try {
      for (const move of next.moves) nextGame.move(decode(move));
    } catch {
      throw new Error('Partiet indeholder et ugyldigt træk.');
    }
    const sameRoom = room?.code === next.code && watching === spectating;
    const changed = !sameRoom || room.moves.length !== next.moves.length;
    const lastMove = sameRoom && next.moves.length === room.moves.length + 1
      ? nextGame.history({verbose:true}).at(-1) : undefined;
    if (changed) {
      selected = undefined;
      promotionTarget = undefined;
      promotion.hidden = true;
    }
    if (!sameRoom) {
      premove = undefined;
      updatePremove();
    }
    room = next;
    watching = spectating;
    game = nextGame;
    snapshotAt = performance.now();
    flagged = !game.isGameOver() && clockRemaining(game.turn()) === 0;
    if (!watching) sessionStorage.setItem(roomKey, room.code);
    lobby.hidden = true;
    watch.hidden = true;
    watchHeading.hidden = !watching;
    watchTurn.hidden = !watching;
    byId('chess-invite').hidden = watching;
    byId('chess-matchup').textContent = watching ? matchup(room) : '';
    match.hidden = false;
    byId('chess-code').textContent = room.code.toUpperCase();
    render(lastMove);
  }

  function render(lastMove) {
    const white = watching || myColor() === 'w';
    const animationOrigins = new Map();
    if (lastMove && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      animationOrigins.set(lastMove.to, lastMove.from);
      if (lastMove.isKingsideCastle()) {
        animationOrigins.set('f' + lastMove.from[1], 'h' + lastMove.from[1]);
      } else if (lastMove.isQueensideCastle()) {
        animationOrigins.set('d' + lastMove.from[1], 'a' + lastMove.from[1]);
      }
    }
    const myTurn = !watching && ready() && game.turn() === myColor() && !game.isGameOver();
    if (!ready()) status.textContent = 'Del spilkoden med din modstander.';
    else if (game.isCheckmate()) status.textContent = 'Skakmat. ' + (game.turn() === 'w' ? 'Sort' : 'Hvid') + ' vinder.';
    else if (game.isDraw()) status.textContent = 'Remis.';
    else if (flagged) status.textContent = colors[game.turn()] + ' løb tør for tid. ' +
      colors[game.turn() === 'w' ? 'b' : 'w'] + ' vinder på tid.';
    else if (watching) status.textContent = colors[game.turn()] + ' er i trækket' +
      (game.isCheck() ? ' · Skak' : '');
    else status.textContent = (myTurn ? 'Din tur' : 'Modstanderens tur') +
      ' · ' + colors[game.turn()] + ' er i trækket' +
      (game.isCheck() ? ' · Skak' : '') + ' · Du spiller ' + (white ? 'hvid' : 'sort');

    if (watching) watchTurn.textContent = status.textContent;
    document.querySelector('.chess-premove').hidden = watching;
    byId('chess-clock-note').hidden = room.white_ms != null;
    updateClocks();
    const playable = Boolean(!watching && ready() && !game.isGameOver() && !flagged);
    const focusedSquare = document.activeElement?.dataset.square;
    const targets = selected && myTurn && playable ? new Set(game.moves({square:selected, verbose:true}).map(move => move.to)) : new Set();
    board.replaceChildren();
    for (let index = 0; index < 64; index++) {
      const row = Math.floor(index / 8);
      const column = index % 8;
      const square = white ? 'abcdefgh'[column] + (8 - row) : 'hgfedcba'[column] + (row + 1);
      const piece = game.get(square);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'chess-square ' + ((row + column) % 2 ? 'chess-dark' : 'chess-light');
      button.dataset.square = square;
      if (piece) button.append(chessPiece(piece));
      if (premove && (premove.from === square || premove.to === square)) button.classList.add('chess-queued');
      if (targets.has(square)) button.classList.add('chess-target');
      button.setAttribute('aria-label', square + (piece ? ', ' + (piece.color === 'w' ? 'hvid ' : 'sort ') + pieceNames[piece.type] : ''));
      button.setAttribute('aria-pressed', String(square === selected));
      button.setAttribute('aria-disabled', String(!playable));
      button.addEventListener('click', () => {
        if (playable) selectSquare(square);
      });
      board.append(button);
    }
    for (const [to, from] of animationOrigins) {
      const piece = board.querySelector('[data-square="' + to + '"] svg');
      const origin = board.querySelector('[data-square="' + from + '"]');
      if (!piece?.animate || !origin) continue;
      const destination = piece.parentElement.getBoundingClientRect();
      const source = origin.getBoundingClientRect();
      piece.parentElement.style.zIndex = '1';
      const animation = piece.animate([
        {transform:'translate(' + (source.left - destination.left) + 'px, ' +
          (source.top - destination.top) + 'px)'},
        {transform:'translate(0, 0)'}
      ], {duration:180, easing:'ease-out'});
      animation.addEventListener('finish', () => { piece.parentElement.style.zIndex = ''; });
    }
    if (focusedSquare) board.querySelector('[data-square="' + focusedSquare + '"]')?.focus({preventScroll:true});
  }

  function selectSquare(square) {
    const piece = game.get(square);
    if (piece?.color === myColor()) {
      selected = selected === square ? undefined : square;
      promotionTarget = undefined;
      promotion.hidden = true;
      render();
      board.querySelector('[data-square="' + square + '"]').focus({preventScroll:true});
      return;
    }
    if (!selected) return;
    const move = {from:selected, to:square};
    if (game.turn() !== myColor()) {
      const promotes = game.get(selected)?.type === 'p' && square[1] === (myColor() === 'w' ? '8' : '1');
      if (promotes) {
        promotionTarget = move;
        promotion.hidden = false;
        byId('chess-piece').focus();
      } else queuePremove(move);
      return;
    }
    const options = game.moves({square:selected, verbose:true}).filter(option => option.to === square);
    if (!options.length || busy) return;
    if (options.some(option => option.promotion)) {
      promotionTarget = move;
      promotion.hidden = false;
      byId('chess-piece').focus();
      return;
    }
    void submitMove(move);
  }

  function queuePremove(move) {
    premove = move;
    selected = undefined;
    promotionTarget = undefined;
    promotion.hidden = true;
    updatePremove();
    render();
  }

  function playPremoveIfReady() {
    if (watching || !premove || !room?.black_id || game.turn() !== myColor()) return;
    const move = premove;
    premove = undefined;
    const legal = !flagged && !game.isGameOver() &&
      game.moves({square:move.from, verbose:true}).some(option =>
        option.to === move.to && option.promotion === move.promotion);
    updatePremove(legal ? undefined : 'Det planlagte træk var ikke lovligt og blev annulleret.');
    if (legal) void submitMove(move);
    else render();
  }

  async function run(action) {
    if (busy) return;
    busy = true;
    try {
      await action();
    } catch (error) {
      (watching ? watchTurn : status).textContent = error.message;
    } finally {
      busy = false;
      playPremoveIfReady();
    }
  }

  async function submitMove(move) {
    await run(async () => {
      game.move(move);
      const finished = game.isGameOver();
      game.undo();
      const params = {
        room_code:room.code, move_number:room.moves.length,
        move_text:move.from + move.to + (move.promotion ?? '')
      };
      const next = room.white_ms == null ? await rpc('chess_play', params) :
        await rpc('chess_play_timed', {...params, finishes_board:finished});
      showRoom(next);
    });
  }

  byId('chess-promote').addEventListener('click', () => {
    if (!promotionTarget) return;
    const move = {...promotionTarget, promotion:byId('chess-piece').value};
    if (game.turn() === myColor()) void submitMove(move);
    else queuePremove(move);
  });
  cancelPremove.addEventListener('click', () => {
    premove = undefined;
    updatePremove();
    render();
  });
  byId('chess-create').addEventListener('click', () => {
    const [minutes, increment_seconds] = byId('chess-time').value.split('+').map(Number);
    void run(async () => {
      let next;
      try {
        next = await rpc('chess_create_timed', {minutes, increment_seconds});
      } catch (error) {
        const local = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
        if (!local || error.cause?.code !== 'PGRST202') throw error;
        next = await rpc('chess_create');
      }
      showRoom(next);
    });
  });
  byId('chess-join').addEventListener('submit', event => {
    event.preventDefault();
    const room_code = event.currentTarget.elements.code.value.trim().toLowerCase();
    void run(async () => showRoom(await rpc('chess_join', {room_code})));
  });
  byId('chess-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(room.code.toUpperCase());
      status.textContent = 'Spilkoden er kopieret.';
    } catch {
      status.textContent = 'Markér og kopiér spilkoden.';
    }
  });
  fullscreen.hidden = typeof match.requestFullscreen !== 'function';
  fullscreen.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement === match) await document.exitFullscreen();
      else await match.requestFullscreen();
    } catch {
      watchTurn.textContent = 'Fuldskærm kunne ikke åbnes.';
    }
  });
  document.addEventListener('fullscreenchange', () => {
    fullscreen.textContent = document.fullscreenElement === match ? 'Luk fuldskærm' : 'Fuldskærm';
  });
  byId('chess-leave').addEventListener('click', async () => {
    if (busy) return;
    if (document.fullscreenElement === match) await document.exitFullscreen();
    room = undefined;
    watching = false;
    premove = undefined;
    updatePremove();
    sessionStorage.removeItem(roomKey);
    match.hidden = true;
    lobby.hidden = false;
    watch.hidden = false;
    void loadLiveGames();
    status.textContent = 'Opret et parti, eller indtast en spilkode.';
  });

  lobby.hidden = false;
  watch.hidden = false;
  status.textContent = 'Opret et parti, eller indtast en spilkode.';
  const saved = sessionStorage.getItem(roomKey);
  if (saved) await run(async () => showRoom(await rpc('chess_read', {room_code:saved})));
  if (!room) void loadLiveGames();
  window.setInterval(() => {
    if (!room) {
      void loadLiveGames();
      return;
    }
    if (game.isGameOver() || document.hidden) return;
    void run(async () => {
      const next = watching
        ? (await rpc('chess_watch', {watched_code:room.code}))[0]
        : await rpc('chess_read', {room_code:room.code});
      if (!next) throw new Error('Partiet er ikke længere tilgængeligt.');
      if (next.black_id !== room.black_id || next.moves.length !== room.moves.length) showRoom(next);
      else {
        room = next;
        snapshotAt = performance.now();
        if ((watching ? watchTurn : status).textContent.startsWith('Forbindelsen')) render();
      }
    });
  }, 1000);
  window.setInterval(() => {
    if (!room || game.isGameOver() || flagged) return;
    if (clockRemaining(game.turn()) === 0) {
      flagged = true;
      premove = undefined;
      updatePremove();
      render();
    } else updateClocks();
  }, 100);
}
connect().catch(() => { status.textContent = 'Skak kunne ikke indlæses. Prøv at genindlæse siden.'; });
