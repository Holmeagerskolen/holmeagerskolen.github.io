const byId = id => document.getElementById(id);
const status = byId('duel-status');
const lobby = byId('duel-lobby');
const panel = byId('duel-room');
const form = byId('duel-answer-form');
const input = byId('duel-answer');
const storageKey = 'gangeklar-duel-room';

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

  function render(next) {
    const changed = !room || next.code !== room.code || next.mine !== room.mine;
    room = next;
    lobby.hidden = true;
    panel.hidden = false;
    sessionStorage.setItem(storageKey, room.code);
    byId('duel-code').textContent = room.code;
    byId('duel-mine').value = room.mine;
    byId('duel-theirs').value = room.theirs;
    const canAnswer = room.table !== null && !room.finished;
    const focus = canAnswer && (form.hidden || changed);
    form.hidden = !canAnswer;
    byId('duel-question').textContent = canAnswer ? room.table + ' × ' + room.factor + ' = ?' : '';
    if (room.finished) status.textContent = room.won ? 'Du vandt duellen!' : 'Din modstander vandt duellen.';
    else if (room.waiting) status.textContent = 'Del holdkoden med din modstander.';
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
  byId('duel-create').addEventListener('click', () => void request('create'));
  byId('duel-join').addEventListener('submit', event => {
    event.preventDefault();
    void request('join', {room_code:event.currentTarget.elements.code.value.trim().toUpperCase()});
  });
  byId('duel-leave').addEventListener('click', () => {
    if (busy) return;
    room = undefined;
    sessionStorage.removeItem(storageKey);
    lobby.hidden = false;
    panel.hidden = true;
    status.textContent = 'Opret en duel, eller deltag med en holdkode.';
  });
  lobby.hidden = false;
  status.textContent = 'Opret en duel, eller deltag med en holdkode.';
  function resume() {
    if (location.hash !== '#duel') return;
    const saved = sessionStorage.getItem(storageKey);
    if (!room && saved) void request('read', {room_code:saved});
    else if (!form.hidden) input.focus();
  }
  window.addEventListener('hashchange', resume);
  resume();
  window.setInterval(() => {
    if (location.hash === '#duel' && room && !room.finished) {
      void request('read', {room_code:room.code});
    }
  }, 750);
}

connect().catch(() => { status.textContent = 'Duellen kunne ikke indlæses. Prøv igen.'; });
