import {fetchExpeditionTrophy} from './expedition-progress.js';
import {bindAccountLogout, renderAccountHeader} from './account-header.js?v=barbara-v4';

const status = document.getElementById('trophy-status');
const loginPrompt = document.getElementById('trophy-login');
const content = document.getElementById('trophy-content');
const grid = document.getElementById('trophy-grid');

function renderTrophies(trophies) {
  const earnedCount = trophies.filter(trophy => trophy.earned).length;
  status.textContent = `Du har optjent ${earnedCount} af ${trophies.length} trofæer.`;

  grid.replaceChildren();
  for (const trophy of trophies) {
    const card = document.createElement('article');
    card.className = 'trophy-card ' + (trophy.earned ? 'is-earned' : 'is-locked');
    if (trophy.code === 'barbara_unicorn') card.classList.add('is-unicorn');

    const icon = document.createElement('span');
    icon.className = 'trophy-icon';
    icon.setAttribute('aria-hidden', 'true');
    const images = {
      'gangeklar_under_5_min': 'gangetabel-under-5-min.png',
      'hundred_under_5_min': 'hundred.png',
      'expedition_completed': 'theexpedition.png',
      'table_practice_master': 'tabelmesteren.svg',
      'barbara_unicorn': 'enhjoerning.svg'
    };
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
      game.textContent = trophy.code === 'barbara_unicorn' ? 'Fællesrummet'
        : trophy.game === 'hundred' ? '1–100'
        : trophy.game === 'expedition' ? 'The Expedition'
        : trophy.game === 'table_practice' ? 'Tabeltræning' : 'Gangeklar';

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

  const [{data: trophies, error}, {data: barbaraTrophies, error: barbaraError},
    {data: hundredTrophies, error: hundredError},
    {data: practiceTrophies, error: practiceError},
    {data: expeditionTrophies, error: expeditionError}] = await Promise.all([
    client.rpc('my_trophies'),
    client.rpc('my_barbara_trophy'),
    client.rpc('my_hundred_trophy'),
    client.rpc('my_table_practice_trophy'),
    fetchExpeditionTrophy(client, user.id)
  ]);
  if (error) throw error;
  if (barbaraError) throw barbaraError;
  if (hundredError) throw hundredError;
  if (practiceError && practiceError.code !== 'PGRST202') throw practiceError;
  if (expeditionError && expeditionError.code !== 'PGRST202') throw expeditionError;

  content.hidden = false;
  renderTrophies([...trophies.filter(trophy => trophy.game === 'gangeklar'),
    ...hundredTrophies, ...(practiceTrophies ?? []), ...(expeditionTrophies ?? []), ...barbaraTrophies]);
}

connect().catch(error => {
  status.textContent = 'Trofæerne kunne ikke hentes lige nu. Prøv igen senere.';
  console.error('Trofærummet kunne ikke indlæses.', error);
});
