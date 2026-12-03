import {chessPiece} from './chess-pieces.js';
import {bindAccountLogout, renderAccountHeader} from './account-header.js?v=barbara-v4';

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
const ratingPanel = byId('chess-rating');
const ratingStatus = byId('chess-rating-status');
const ratingList = byId('chess-rating-list');
const resultPending = byId('chess-result-pending');
const confirmResult = byId('chess-confirm-result');
const rejectResult = byId('chess-reject-result');
const resign = byId('chess-resign');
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
  const sessionUser = data.session?.user;
  renderAccountHeader(sessionUser);
  bindAccountLogout(client, () => window.location.reload());
  if (!sessionUser) {
    const link = document.createElement('a');
    link.href = 'index.html';
    link.textContent = 'Log ind på forsiden';
    status.replaceChildren(link, ' for at spille skak.');
    return;
  }

  const user = sessionUser.id;
  ratingPanel.hidden = false;
  void refreshRating();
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
  let timeoutClaiming = false;
  let timeoutRetryAt = 0;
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
      const active = Boolean(ready() && game.turn() === color && !game.isGameOver() &&
        !flagged && !room.result && !room.board_finished);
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

  async function refreshRating() {
    try {
      const {data, error} = await client.rpc('game_rating_board', {p_game:'chess'});
      if (error) throw error;
      const mine = data.find(player => player.is_me);
      ratingStatus.textContent = mine
        ? 'Din rating: ' + mine.rating + ' · ' + mine.games + ' ratede partier'
        : 'Din rating starter på 1000.';
      ratingList.replaceChildren();
      for (const player of data) {
        const item = document.createElement('li');
        item.textContent = player.username + ' · ' + player.rating;
        if (player.is_me) item.setAttribute('aria-current', 'true');
        ratingList.append(item);
      }
    } catch {
      ratingStatus.textContent = 'Skak-rating kunne ikke hentes.';
    }
  }

  function getResultClaim(chess) {
    if (!chess.isGameOver()) return undefined;
    return chess.isCheckmate()
      ? {declared_result:chess.turn() === 'w' ? 'black' : 'white', finish_reason:'checkmate'}
      : {declared_result:'draw', finish_reason:'draw'};
  }

  async function claimFinished(next) {
    if (watching || next.result || next.pending_result || next.result_rejected) return next;
    const finishedGame = new Chess();
    try {
      for (const move of next.moves) finishedGame.move(decode(move));
    } catch {
      throw new Error('Partiet indeholder et ugyldigt træk.');
    }
    const claim = getResultClaim(finishedGame);
    if (!claim) return next;
    return rpc('chess_claim_result', {room_code:next.code, ...claim});
  }

  function showRoom(next, spectating = watching) {
    const nextGame = new Chess();
    try {
      for (const move of next.moves) nextGame.move(decode(move));
    } catch {
      throw new Error('Partiet indeholder et ugyldigt træk.');
    }
    const sameRoom = room?.code === next.code && watching === spectating;
    const changed = !sameRoom || room.moves.length !== next.moves.length ||
      room.pending_result !== next.pending_result || room.result !== next.result ||
      room.result_rejected !== next.result_rejected;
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
    const myTurn = !watching && ready() && game.turn() === myColor() && !game.isGameOver() &&
      !room.board_finished && !room.result;
    if (room.result) status.textContent = (room.result === 'draw'
      ? 'Partiet blev remis.' : colors[room.result === 'white' ? 'w' : 'b'] + ' vandt.') +
      ' Elo-ratingen er opdateret.';
    else if (room.result_rejected) status.textContent = 'Resultatet blev afvist. Partiet tæller ikke med i ratingen.';
    else if (room.pending_result) {
      const pendingText = room.pending_result === 'draw' ? 'remis' :
        colors[room.pending_result === 'white' ? 'w' : 'b'] + ' vinder';
      const isClaimant = !watching &&
        room.pending_by === (myColor() === 'w' ? 'white' : 'black');
      status.textContent = isClaimant
        ? 'Afventer modstanderens bekræftelse af resultatet (' + pendingText + ').'
        : 'Modstanderen foreslår resultatet: ' + pendingText + '.';
    }
    else if (!ready()) status.textContent = 'Del spilkoden med din modstander.';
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
    resultPending.hidden = watching || !room.pending_result;
    const claimant = !watching &&
      room.pending_by === (myColor() === 'w' ? 'white' : 'black');
    const localClaim = room.pending_result ? getResultClaim(game) : undefined;
    const resultMatchesBoard = localClaim?.declared_result === room.pending_result &&
      localClaim?.finish_reason === room.pending_reason;
    resultPending.textContent = room.pending_result
      ? (claimant ? 'Du foreslår: ' : 'Modstanderen foreslår: ') + (room.pending_result === 'draw'
        ? 'remis' : colors[room.pending_result === 'white' ? 'w' : 'b'] + ' vinder.')
      : '';
    confirmResult.hidden = watching || !room.pending_result || claimant || !resultMatchesBoard;
    rejectResult.hidden = watching || !room.pending_result || claimant;
    resign.hidden = watching || !ready() || room.result != null || room.board_finished ||
      room.pending_result != null || game.isGameOver() || flagged;
    document.querySelector('.chess-premove').hidden = watching;
    byId('chess-clock-note').hidden = room.white_ms != null;
    updateClocks();
    const playable = Boolean(!watching && ready() && !game.isGameOver() && !flagged &&
      !room.board_finished && !room.result && !room.result_rejected);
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
    if (watching || !premove || !room?.black_id || room.board_finished ||
        room.result || room.pending_result || game.turn() !== myColor()) return;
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
      const claim = getResultClaim(game);
      game.undo();
      const params = {
        room_code:room.code, move_number:room.moves.length,
        move_text:move.from + move.to + (move.promotion ?? '')
      };
      let next = room.white_ms == null ? await rpc('chess_play', params) :
        await rpc('chess_play_timed', {...params, finishes_board:false});
      if (claim && next.moves.length === params.move_number + 1 &&
          next.moves.at(-1) === params.move_text) {
        next = await rpc('chess_claim_result', {room_code:room.code, ...claim});
      }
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
  confirmResult.addEventListener('click', () => void run(async () => {
    const next = await rpc('chess_confirm_result', {room_code:room.code, accepted:true});
    showRoom(next);
    if (next.result) void refreshRating();
  }));
  rejectResult.addEventListener('click', () => void run(async () => {
    showRoom(await rpc('chess_confirm_result', {room_code:room.code, accepted:false}));
  }));
  resign.addEventListener('click', () => void run(async () => {
    const next = await rpc('chess_resign', {room_code:room.code});
    showRoom(next);
    void refreshRating();
  }));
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
  if (saved) await run(async () => {
    const next = await rpc('chess_read', {room_code:saved});
    showRoom(await claimFinished(next));
  });
  if (!room) void loadLiveGames();
  window.setInterval(() => {
    if (!room) {
      void loadLiveGames();
      return;
    }
    if (room.result || room.result_rejected || document.hidden) return;
    void run(async () => {
      let next = watching
        ? (await rpc('chess_watch', {watched_code:room.code}))[0]
        : await rpc('chess_read', {room_code:room.code});
      if (!next) throw new Error('Partiet er ikke længere tilgængeligt.');
      if (!watching) next = await claimFinished(next);
      if (next.black_id !== room.black_id || next.moves.length !== room.moves.length ||
          next.pending_result !== room.pending_result || next.result !== room.result ||
          next.result_rejected !== room.result_rejected) {
        const hadResult = Boolean(room.result);
        showRoom(next);
        if (!hadResult && next.result) void refreshRating();
      }
      else {
        room = next;
        snapshotAt = performance.now();
        if ((watching ? watchTurn : status).textContent.startsWith('Forbindelsen')) render();
      }
    });
  }, 1000);
  window.setInterval(() => {
    if (!room || room.result || room.result_rejected || room.board_finished) return;
    if (clockRemaining(game.turn()) === 0) {
      flagged = true;
      premove = undefined;
      updatePremove();
      render();
      if (!timeoutClaiming && performance.now() >= timeoutRetryAt) {
        timeoutClaiming = true;
        void run(async () => {
          const next = await rpc('chess_claim_timeout', {room_code:room.code});
          showRoom(next);
          if (next.result) void refreshRating();
        }).finally(() => {
          timeoutClaiming = false;
          timeoutRetryAt = performance.now() + 1000;
        });
      }
    } else updateClocks();
  }, 100);
}
connect().catch(() => { status.textContent = 'Skak kunne ikke indlæses. Prøv at genindlæse siden.'; });
