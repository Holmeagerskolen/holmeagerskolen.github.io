import {barbaraThemeKey, bindAccountLogout, renderAccountHeader} from './account-header.js?v=barbara-v4';

const form = document.getElementById('account-form');
const accountPanel = document.getElementById('account-panel');
const accountStatus = document.getElementById('account-status');
const scoreGame = document.body.dataset.variant === 'division' ? 'divisionsdyst' : 'gangeklar';
const leaderboardStatus = document.getElementById('leaderboard-status');
const leaderboard = document.getElementById('leaderboard-list');
const trophyAwardStatus = document.getElementById('trophy-award-status');
const giftButton = document.getElementById('gift-button');
const giftDecoration = document.getElementById('gift-decoration');
const giftField = document.getElementById('gift-field');
const giftText = document.getElementById('gift-text');
const barbaraCorner = document.getElementById('barbara-corner');
const barbaraUnicorn = document.getElementById('barbara-unicorn');
const giftStatus = document.getElementById('gift-status');
let client;
let user;
let reached2048 = false;
let trophyAwarding = false;
const barbaraTrophyAwards = new Set();

giftButton?.addEventListener('click', () => {
  if (document.body.classList.contains('barbara-theme')) {
    setBarbaraTheme(false);
    giftField.hidden = true;
    giftText.value = '';
    giftButton.setAttribute('aria-expanded', 'false');
    return;
  }
  giftField.hidden = !giftField.hidden;
  giftButton.setAttribute('aria-expanded', String(!giftField.hidden));
  if (!giftField.hidden) giftText.focus();
});

giftText?.addEventListener('input', () => {
  if (!user) return;
  const word = giftText.value.trim().toLocaleLowerCase('da-DK');
  if (word === 'gåde') {
    sessionStorage.setItem('faellesrummet-expedition-entry', 'open');
    giftText.value = '';
    window.location.assign('the-expedition.html');
    return;
  }
  if (word === 'julegåde') {
    sessionStorage.setItem('faellesrummet-easy-one-entry', 'open');
    giftText.value = '';
    window.location.assign('the-easy-one.html');
    return;
  }
  if (word === 'barbara') {
    setBarbaraTheme(true);
    const unlockingUser = user;
    void unlockBarbaraTrophy(giftText.value, unlockingUser).catch(error => {
      if (user === unlockingUser) giftStatus.textContent = 'Trofæet kunne ikke gemmes. Prøv igen.';
      console.error('Enhjørningetrofæet kunne ikke gemmes.', error);
    });
  }
});

function showBarbaraTheme(active) {
  document.body.classList.toggle('barbara-theme', active);
  barbaraCorner.hidden = !active;
  barbaraUnicorn.hidden = !active;
}

function setBarbaraTheme(active) {
  showBarbaraTheme(active);
  try {
    if (active) localStorage.setItem(barbaraThemeKey, user.id);
    else localStorage.removeItem(barbaraThemeKey);
    giftStatus.textContent = '';
  } catch (error) {
    giftStatus.textContent = 'Temaet kunne ikke gemmes i browseren.';
    console.error('Barbara-temaet kunne ikke gemmes i browseren.', error);
  }
}

window.addEventListener('storage', event => {
  if (giftButton && event.key === barbaraThemeKey && user) {
    showBarbaraTheme(event.newValue === user.id);
  }
});

async function unlockBarbaraTrophy(text, unlockingUser) {
  if (barbaraTrophyAwards.has(unlockingUser)) return;
  barbaraTrophyAwards.add(unlockingUser);
  try {
    const {data, error} = await client.rpc('unlock_barbara_trophy', {p_text: text.trim().toLowerCase()});
    if (error) throw error;
    if (data && user === unlockingUser && !giftStatus.textContent) giftStatus.textContent = 'Trofæ optjent: Enhjørning!';
  } finally {
    barbaraTrophyAwards.delete(unlockingUser);
  }
}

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
      if (user) {
        try {
          showBarbaraTheme(localStorage.getItem(barbaraThemeKey) === user.id);
        } catch (error) {
          giftStatus.textContent = 'Temaet kunne ikke hentes fra browseren.';
          console.error('Barbara-temaet kunne ikke hentes fra browseren.', error);
        }
      } else {
        giftField.hidden = true;
        giftText.value = '';
        giftButton.setAttribute('aria-expanded', 'false');
        giftStatus.textContent = '';
        showBarbaraTheme(false);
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
    const {data, error} = await client.rpc(scoreGame + '_top_five');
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
  if (document.getElementById('easy-one')) {
    const {connectEasyOne} = await import('./the-easy-one.js?v=christmas-gate-v1');
    connectEasyOne(user);
  }
  if (document.getElementById('expedition')) {
    const {connectExpedition} = await import('./the-expedition.js?v=expedition-trophy-v2');
    connectExpedition(client, user);
  }
  if (document.getElementById('practice-tables')) {
    const {connectPractice} = await import('./tabeltraening.js?v=mastery-v1');
    void connectPractice(client, user);
  }
  await save2048Trophy();
  bindAccountLogout(client, () => {
    user = undefined;
    showAccount();
    if (!form) {
      if (document.body.dataset.barbaraPage === 'true') window.location.href = 'index.html';
      else window.location.reload();
    }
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
      const {error} = await client.rpc(scoreGame + '_submit_score', {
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
