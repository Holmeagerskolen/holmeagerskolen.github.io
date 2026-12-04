import {bindAccountLogout, renderAccountHeader} from './account-header.js?v=barbara-v4';

const leaderboard = document.getElementById('hundred-leaderboard-list');
const leaderboardStatus = document.getElementById('hundred-leaderboard-status');
const saveStatus = document.getElementById('hundred-save-status');
const retryButton = document.getElementById('hundred-retry-save');
let pendingTime;
let saving = false;
let leaderboardRequest = 0;

function formatTime(milliseconds) {
  const minutes = Math.floor(milliseconds / 60000);
  const seconds = String(Math.floor(milliseconds / 1000) % 60).padStart(2, '0');
  const fraction = String(milliseconds % 1000).padStart(3, '0');
  return minutes + ':' + seconds + ',' + fraction;
}

async function showLeaderboard(client) {
  const request = ++leaderboardRequest;
  const {data, error} = await client.rpc('hundred_top_five');
  if (request !== leaderboardRequest) return;
  if (error) throw error;
  leaderboard.replaceChildren();
  leaderboardStatus.textContent = data.length ? '' : 'Der er endnu ingen gennemførte runder.';
  for (const result of data) {
    const item = document.createElement('li');
    item.textContent = result.username + ' · ' + formatTime(result.milliseconds);
    leaderboard.append(item);
  }
}

async function connect() {
  const [{createClient}, {url, key}] = await Promise.all([
    import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm'),
    import('./config.js')
  ]);
  const client = createClient(url, key);
  const {data, error} = await client.auth.getSession();
  if (error) throw error;
  const user = data.session?.user;
  renderAccountHeader(user);
  bindAccountLogout(client, () => window.location.reload());
  if (!user) {
    const link = document.createElement('a');
    link.href = 'index.html';
    link.textContent = 'Log ind på forsiden';
    leaderboardStatus.replaceChildren(link, ' for at se ranglisten og gemme resultater.');
  } else {
    void showLeaderboard(client).catch(error => {
      leaderboardStatus.textContent = 'Ranglisten kunne ikke hentes. Prøv igen senere.';
      console.error('1–100-ranglisten kunne ikke hentes.', error);
    });
  }
  return {client, user};
}

let connectionFailed = false;
function startConnection() {
  const result = connect();
  result.catch(error => {
    connectionFailed = true;
    leaderboardStatus.textContent = 'Forbindelsen til spillerkonti er ikke tilgængelig lige nu.';
    console.error('1–100-kontoen kunne ikke indlæses.', error);
  });
  return result;
}
let connection = startConnection();

async function savePendingScore() {
  if (saving || pendingTime === undefined) return;
  saving = true;
  retryButton.hidden = true;
  saveStatus.textContent = 'Gemmer resultatet …';
  try {
    const {client, user} = await connection;
    if (!user) {
      saveStatus.textContent = 'Log ind før du spiller for at gemme resultatet og trofæet.';
      pendingTime = undefined;
      return;
    }
    while (pendingTime !== undefined) {
      const milliseconds = pendingTime;
      const {error} = await client.rpc('hundred_submit_score', {p_milliseconds: milliseconds});
      if (error) throw error;
      if (pendingTime === milliseconds) pendingTime = undefined;
    }
    saveStatus.textContent = 'Resultatet er gemt, og dit 1–100-trofæ er i Trofærummet.';
    void showLeaderboard(client).catch(error => {
      leaderboardStatus.textContent = 'Ranglisten kunne ikke hentes. Prøv igen senere.';
      console.error('1–100-ranglisten kunne ikke hentes.', error);
    });
  } catch (error) {
    saveStatus.textContent = 'Resultatet og trofæet kunne ikke gemmes. Prøv igen.';
    retryButton.hidden = false;
    console.error('1–100-resultatet kunne ikke gemmes.', error);
  } finally {
    saving = false;
  }
}

document.addEventListener('hundred:finished', event => {
  pendingTime = pendingTime === undefined
    ? event.detail.milliseconds : Math.min(pendingTime, event.detail.milliseconds);
  void savePendingScore();
});
retryButton.addEventListener('click', () => {
  if (connectionFailed) {
    connectionFailed = false;
    connection = startConnection();
  }
  void savePendingScore();
});
