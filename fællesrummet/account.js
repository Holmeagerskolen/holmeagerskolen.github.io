const form = document.getElementById('account-form');
const logout = document.getElementById('account-logout');
const accountStatus = document.getElementById('account-status');
const leaderboardStatus = document.getElementById('leaderboard-status');
const leaderboard = document.getElementById('leaderboard-list');

async function connect() {
  const [{createClient}, {url, key}] = await Promise.all([
    import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm'),
    import('./config.js')
  ]);
  const client = createClient(url, key);
  let user;

  function showAccount() {
    document.getElementById('account-panel').hidden = Boolean(user);
    document.getElementById('account-session').hidden = !user;
    document.getElementById('account-user').textContent = user ? 'Logget ind som ' + user.email.split('@')[0] : '';
    document.getElementById('logout-status').textContent = '';
    accountStatus.textContent = '';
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
  if (form) {
    showAccount();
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
    logout.addEventListener('click', async () => {
      const {error} = await client.auth.signOut();
      if (error) {
        document.getElementById('logout-status').textContent = 'Kunne ikke logge ud. Prøv igen.';
        return;
      }
      user = undefined;
      showAccount();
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
  const target = accountStatus ?? leaderboardStatus;
  if (target) target.textContent = 'Forbindelsen til spillerkonti er ikke tilgængelig lige nu.';
});
