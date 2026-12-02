import {bindAccountLogout, renderAccountHeader} from './account-header.js';

const status = document.getElementById('trophy-status');
const loginPrompt = document.getElementById('trophy-login');
const content = document.getElementById('trophy-content');
const grid = document.getElementById('trophy-grid');
const gameNames = {gangeklar: 'Gangeklar', chess: 'Skak', '2048': '2048'};

function renderTrophies(trophies) {
  const earnedCount = trophies.filter(trophy => trophy.earned).length;
  status.textContent = `Du har optjent ${earnedCount} af ${trophies.length} trofæer.`;

  for (const trophy of trophies) {
    const card = document.createElement('article');
    card.className = 'trophy-card ' + (trophy.earned ? 'is-earned' : 'is-locked');

    const icon = document.createElement('span');
    icon.className = 'trophy-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = trophy.earned ? '🏆' : '🔒';

    const title = document.createElement('h2');
    title.textContent = trophy.title;

    const game = document.createElement('small');
    game.textContent = gameNames[trophy.game] ?? trophy.game;

    const description = document.createElement('p');
    description.textContent = trophy.description;

    const progress = document.createElement('small');
    progress.textContent = trophy.earned
      ? 'Optjent ' + new Intl.DateTimeFormat('da-DK', {dateStyle: 'medium'}).format(new Date(trophy.unlocked_at))
      : `Fremskridt: ${trophy.current_value} / ${trophy.target_value}`;

    card.append(icon, title, game, description, progress);
    grid.append(card);
  }
}

async function connect() {
  const [{createClient}, {url, key}] = await Promise.all([
    import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm'),
    import('./config.js')
  ]);
  const client = createClient(url, key);
  const {data, error: sessionError} = await client.auth.getSession();
  if (sessionError) throw sessionError;

  const user = data.session?.user;
  renderAccountHeader(user);
  bindAccountLogout(client, () => window.location.reload());
  if (!user) {
    status.textContent = '';
    loginPrompt.hidden = false;
    return;
  }

  const {data: trophies, error} = await client.rpc('my_trophies');
  if (error) throw error;

  content.hidden = false;
  renderTrophies(trophies);
}

connect().catch(error => {
  status.textContent = 'Trofæerne kunne ikke hentes lige nu. Prøv igen senere.';
  console.error('Trofærummet kunne ikke indlæses.', error);
});
