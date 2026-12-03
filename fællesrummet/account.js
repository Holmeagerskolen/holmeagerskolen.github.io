import {bindAccountLogout, renderAccountHeader} from './account-header.js';

const form = document.getElementById('account-form');
const accountPanel = document.getElementById('account-panel');
const accountStatus = document.getElementById('account-status');
const leaderboardStatus = document.getElementById('leaderboard-status');
const leaderboard = document.getElementById('leaderboard-list');
const trophyAwardStatus = document.getElementById('trophy-award-status');
const giftButton = document.getElementById('gift-button');
const giftDecoration = document.getElementById('gift-decoration');
const giftField = document.getElementById('gift-field');
const giftText = document.getElementById('gift-text');
const barbaraCorner = document.getElementById('barbara-corner');
const barbaraUnicorn = document.getElementById('barbara-unicorn');
let client;
let user;
let reached2048 = false;
let trophyAwarding = false;

giftButton?.addEventListener('click', () => {
  giftField.hidden = !giftField.hidden;
  giftButton.setAttribute('aria-expanded', String(!giftField.hidden));
  if (!giftField.hidden) giftText.focus();
});

giftText?.addEventListener('input', () => {
  if (user && giftText.value.trim().toLowerCase() === 'barbara') {
    document.body.classList.add('barbara-theme');
    barbaraCorner.hidden = false;
    barbaraUnicorn.hidden = false;
  }
});

async function save2048Trophy() {
  if (!reached2048 || !client || trophyAwarding) return;
  if (!user) {
    if (trophyAwardStatus) trophyAwardStatus.textContent = 'Log ind for at gemme trofæet på din konto.';
    return;
  }

  trophyAwarding = true;
  try {
    const {data, error} = await client.rpc('unlock_2048_trophy', {p_tile: 2048});
    if (error) {
      if (trophyAwardStatus) trophyAwardStatus.textContent = 'Trofæet kunne ikke gemmes lige nu.';
      else console.error('2048-trofæet kunne ikke gemmes.', error);
      return;
    }
    if (trophyAwardStatus) {
      trophyAwardStatus.textContent = data
        ? 'Trofæ optjent: Du nåede 2048!'
        : 'Du har allerede dette trofæ.';
    }
  } finally {
    trophyAwarding = false;
  }
}

document.addEventListener('game2048:reached', () => {
  reached2048 = true;
  void save2048Trophy().catch(error => {
    if (trophyAwardStatus) trophyAwardStatus.textContent = 'Trofæet kunne ikke gemmes lige nu.';
    else console.error('2048-trofæet kunne ikke gemmes.', error);
  });
});

async function connect() {
  const [{createClient}, {url, key}] = await Promise.all([
    import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm'),
    import('./config.js')
  ]);
  client = createClient(url, key);

  function showAccount() {
    if (accountPanel) accountPanel.hidden = Boolean(user);
    if (giftButton) {
      giftButton.hidden = !user;
      giftDecoration.hidden = Boolean(user);
      if (!user) {
        giftField.hidden = true;
        giftText.value = '';
        giftButton.setAttribute('aria-expanded', 'false');
        document.body.classList.remove('barbara-theme');
        barbaraCorner.hidden = true;
        barbaraUnicorn.hidden = true;
      }
    }
    renderAccountHeader(user);
    const logoutStatus = document.getElementById('logout-status');
    if (logoutStatus) logoutStatus.textContent = '';
    if (accountStatus) accountStatus.textContent = '';
  }

  async function showLeaderboard() {
    leaderboard.replaceChildren();
    if (!user) {
      const link = document.createElement('a');
      link.href = 'index.html';
      link.textContent = 'Log ind på forsiden';
      leaderboardStatus.replaceChildren(link, ' for at se ranglisten.');
      return;
    }
    const {data, error} = await client.rpc('gangeklar_top_five');
    if (error) {
      leaderboardStatus.textContent = 'Ranglisten er ikke tilgængelig lige nu.';
      return;
    }
    leaderboardStatus.textContent = data.length ? '' : 'Der er endnu ingen gennemførte runder.';
    for (const result of data) {
      const item = document.createElement('li');
      const seconds = Math.floor(result.milliseconds / 1000);
      const time = Math.floor(seconds / 60) + ' min ' + (seconds % 60) + ' sek';
      item.textContent = result.username + ' · ' + time;
      leaderboard.append(item);
    }
  }

  const {data} = await client.auth.getSession();
  user = data.session?.user;
  showAccount();
  await save2048Trophy();
  bindAccountLogout(client, () => {
    user = undefined;
    showAccount();
    if (!form) window.location.reload();
  });

  if (form) {
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const username = form.elements.username.value.toLowerCase();
      const password = form.elements.password.value;
      const buttons = [...form.querySelectorAll('button')];
      if (new TextEncoder().encode(password).length > 72) {
        accountStatus.textContent = 'Adgangskoden er for lang.';
        return;
      }
      buttons.forEach(button => { button.disabled = true; });
      try {
        if (event.submitter?.value === 'register') {
          const {error} = await client.functions.invoke('register-player', {body: {username, password}});
          if (error) {
            accountStatus.textContent = error.context?.status === 409
              ? 'Brugernavnet er allerede i brug. Vælg et andet, eller log ind.'
              : 'Kontoen kunne ikke oprettes. Prøv igen senere.';
            return;
          }
        }
        const {data, error} = await client.auth.signInWithPassword({
          email: username + '@julemysteriet.invalid', password
        });
        if (error) {
          accountStatus.textContent = 'Kunne ikke logge ind. Tjek brugernavn og adgangskode.';
          return;
        }
        user = data.user;
        form.reset();
        showAccount();
      } catch {
        accountStatus.textContent = 'Forbindelsen blev afbrudt. Prøv igen.';
      } finally {
        buttons.forEach(button => { button.disabled = false; });
      }
    });
  }

  if (leaderboard) {
    document.addEventListener('gangeklar:finished', async event => {
      if (!user) return;
      const {error} = await client.rpc('gangeklar_submit_score', {
        p_milliseconds: event.detail.milliseconds, p_errors: 0
      });
      if (error) leaderboardStatus.textContent = 'Resultatet kunne ikke gemmes på ranglisten.';
      else await showLeaderboard();
    });
    await showLeaderboard();
  }
}

form?.addEventListener('submit', event => event.preventDefault());
connect().catch(() => {
  const target = accountStatus ?? leaderboardStatus ?? trophyAwardStatus ?? document.getElementById('logout-status');
  if (target) target.textContent = 'Forbindelsen til spillerkonti er ikke tilgængelig lige nu.';
  else console.error('Forbindelsen til spillerkonti er ikke tilgængelig lige nu.');
});
