const byId = id => document.getElementById(id);
const status = byId('chess-status');
const board = byId('chess-board');
const lobby = byId('chess-lobby');
const match = byId('chess-match');
const promotion = byId('chess-promotion');
const pieceNames = {k:'konge', q:'dronning', r:'tårn', b:'løber', n:'springer', p:'bonde'};
const symbols = {k:'♚', q:'♛', r:'♜', b:'♝', n:'♞', p:'♟'};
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

  async function rpc(name, params) {
    const {data, error} = await client.rpc(name, params);
    if (error) {
      if (error.code === 'PGRST202') throw new Error('Skak er endnu ikke aktiveret i Supabase.');
      throw new Error(error.code === 'P0001' ? error.message : 'Forbindelsen blev afbrudt. Prøv igen.');
    }
    return data;
  }

  function showRoom(next) {
    const nextGame = new Chess();
    try {
      for (const move of next.moves) {
        nextGame.move({from:move.slice(0, 2), to:move.slice(2, 4), promotion:move[4]});
      }
    } catch {
      throw new Error('Partiet indeholder et ugyldigt træk.');
    }
    const changed = !room || room.code !== next.code || room.moves.length !== next.moves.length;
    if (changed) {
      selected = undefined;
      promotionTarget = undefined;
      promotion.hidden = true;
    }
    room = next;
    game = nextGame;
    sessionStorage.setItem(roomKey, room.code);
    lobby.hidden = true;
    match.hidden = false;
    byId('chess-code').textContent = room.code.toUpperCase();
    render();
  }

  function render() {
    const white = room.white_id === user;
    const myTurn = room.black_id && game.turn() === (white ? 'w' : 'b') && !game.isGameOver();
    if (!room.black_id) status.textContent = 'Del spilkoden med din modstander.';
    else if (game.isCheckmate()) status.textContent = 'Skakmat. ' + (game.turn() === 'w' ? 'Sort' : 'Hvid') + ' vinder.';
    else if (game.isDraw()) status.textContent = 'Remis.';
    else status.textContent = (myTurn ? 'Din tur' : 'Modstanderens tur') +
      (game.isCheck() ? ' · Skak' : '') + ' · Du spiller ' + (white ? 'hvid' : 'sort');

    const targets = selected ? new Set(game.moves({square:selected, verbose:true}).map(move => move.to)) : new Set();
    board.replaceChildren();
    for (let index = 0; index < 64; index++) {
      const row = Math.floor(index / 8);
      const column = index % 8;
      const square = white ? 'abcdefgh'[column] + (8 - row) : 'hgfedcba'[column] + (row + 1);
      const piece = game.get(square);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'chess-square ' + ((row + column) % 2 ? 'chess-dark' : 'chess-light');
      if (piece) button.dataset.pieceColor = piece.color;
      if (targets.has(square)) button.classList.add('chess-target');
      button.textContent = piece ? symbols[piece.type] : '';
      button.setAttribute('aria-label', square + (piece ? ', ' + (piece.color === 'w' ? 'hvid ' : 'sort ') + pieceNames[piece.type] : ''));
      button.setAttribute('aria-pressed', String(square === selected));
      button.setAttribute('aria-disabled', String(!myTurn));
      button.addEventListener('click', () => {
        if (myTurn && !busy) selectSquare(square);
      });
      board.append(button);
    }
  }

  function selectSquare(square) {
    const piece = game.get(square);
    if (piece?.color === game.turn()) {
      selected = selected === square ? undefined : square;
      promotionTarget = undefined;
      promotion.hidden = true;
      render();
      board.querySelector('[aria-label^="' + square + '"]').focus();
      return;
    }
    if (!selected) return;
    const options = game.moves({square:selected, verbose:true}).filter(move => move.to === square);
    if (!options.length) return;
    if (options.some(move => move.promotion)) {
      promotionTarget = square;
      promotion.hidden = false;
      byId('chess-piece').focus();
      return;
    }
    void submitMove(square);
  }

  async function run(action) {
    if (busy) return;
    busy = true;
    try {
      await action();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
    }
  }

  async function submitMove(to, promote) {
    await run(async () => {
      showRoom(await rpc('chess_play', {
        room_code: room.code, move_number: room.moves.length,
        move_text: selected + to + (promote ?? '')
      }));
    });
  }

  byId('chess-promote').addEventListener('click', () => {
    if (promotionTarget) void submitMove(promotionTarget, byId('chess-piece').value);
  });
  byId('chess-create').addEventListener('click', () => {
    void run(async () => showRoom(await rpc('chess_create')));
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
  byId('chess-leave').addEventListener('click', () => {
    if (busy) return;
    room = undefined;
    sessionStorage.removeItem(roomKey);
    match.hidden = true;
    lobby.hidden = false;
    status.textContent = 'Opret et parti, eller indtast en spilkode.';
  });

  lobby.hidden = false;
  status.textContent = 'Opret et parti, eller indtast en spilkode.';
  const saved = sessionStorage.getItem(roomKey);
  if (saved) await run(async () => showRoom(await rpc('chess_read', {room_code:saved})));
  window.setInterval(() => {
    if (!room || game.isGameOver() || document.hidden) return;
    void run(async () => {
      const next = await rpc('chess_read', {room_code:room.code});
      if (next.black_id !== room.black_id || next.moves.length !== room.moves.length) showRoom(next);
      else if (status.textContent.startsWith('Forbindelsen')) render();
    });
  }, 1000);
}
connect().catch(() => { status.textContent = 'Skak kunne ikke indlæses. Prøv at genindlæse siden.'; });
