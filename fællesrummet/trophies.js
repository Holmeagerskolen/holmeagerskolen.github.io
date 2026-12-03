import {bindAccountLogout, renderAccountHeader} from './account-header.js';

const status = document.getElementById('trophy-status');
const loginPrompt = document.getElementById('trophy-login');
const content = document.getElementById('trophy-content');
const grid = document.getElementById('trophy-grid');
const gameNames = {gangeklar: 'Gangeklar', chess: 'Skak', '2048': '2048'};

function renderTrophies(trophies) {
  const earnedCount = trophies.filter(trophy => trophy.earned).length;
  status.textContent = `Du har optjent ${earnedCount} af ${trophies.length} trofæer.`;

  grid.replaceChildren();
  for (const trophy of trophies) {
    const card = document.createElement('article');
    card.className = 'trophy-card ' + (trophy.earned ? 'is-earned' : 'is-locked');

    const icon = document.createElement('span');
    icon.className = 'trophy-icon';
    icon.setAttribute('aria-hidden', 'true');
    const images = {'2048-tile': '2048.png', 'gangeklar_under_5_min': 'gangetabel-under-5-min.png'};
    if (images[trophy.code]) {
      const image = document.createElement('img');
      image.src = 'assets/trophies/' + images[trophy.code];
      image.alt = '';
      image.width = 120;
      image.height = 120;
      icon.append(image);
    } else {
      icon.textContent = '🏆';
    }
    const badge = document.createElement('span');
    badge.className = 'trophy-state';
    badge.textContent = trophy.earned ? 'Optjent' : 'Ikke optjent';

    const title = document.createElement('h2');
    title.textContent = trophy.earned ? trophy.title : 'Hemmelig trofæ';

    if (trophy.earned) {
      const game = document.createElement('small');
      game.textContent = gameNames[trophy.game] ?? trophy.game;

      const description = document.createElement('p');
      description.textContent = trophy.description;

      const progress = document.createElement('small');
      progress.textContent = trophy.unlocked_at
        ? 'Optjent ' + new Intl.DateTimeFormat('da-DK', {dateStyle: 'medium'}).format(new Date(trophy.unlocked_at))
        : 'Optjent';

      card.append(icon, badge, title, game, description, progress);
    } else {
      const hint = document.createElement('p');
      hint.textContent = 'Optjen trofæet for at afsløre detaljerne.';
      card.append(icon, badge, title, hint);
    }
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
