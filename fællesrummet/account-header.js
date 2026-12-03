export const barbaraThemeKey = 'faellesrummet-barbara-user';

let currentUser;

function renderBarbaraCorner() {
  const nav = document.querySelector('.top nav');
  if (!nav) return;

  let active = false;
  try {
    active = Boolean(currentUser && localStorage.getItem(barbaraThemeKey) === currentUser.id);
  } catch (error) {
    console.error('Barbara-temaet kunne ikke hentes fra browseren.', error);
  }

  let button = document.getElementById('barbara-corner');
  if (active && !button) {
    button = document.createElement('a');
    button.id = 'barbara-corner';
    button.href = 'barbaras-hjoerne.html';
    button.textContent = 'Barbaras hjørne';
    nav.append(button);
  }
  if (button) button.hidden = !active;
}

window.addEventListener('storage', event => {
  if (event.key === barbaraThemeKey) renderBarbaraCorner();
});

export function renderAccountHeader(user) {
  currentUser = user;
  renderBarbaraCorner();
  const session = document.getElementById('account-session');
  const username = document.getElementById('account-user');
  if (!session || !username) return;

  session.hidden = !user;
  username.textContent = user ? 'Logget ind som ' + user.email.split('@')[0] : '';
  const status = document.getElementById('logout-status');
  if (status) status.textContent = '';
}

export function bindAccountLogout(client, onSignOut) {
  const button = document.getElementById('account-logout');
  const status = document.getElementById('logout-status');
  if (!button) return;

  button.addEventListener('click', async () => {
    const {error} = await client.auth.signOut();
    if (error) {
      if (status) status.textContent = 'Kunne ikke logge ud. Prøv igen.';
      return;
    }
    try {
      localStorage.removeItem(barbaraThemeKey);
    } catch (error) {
      console.error('Barbara-temaet kunne ikke fjernes fra browserens lager.', error);
    }
    onSignOut();
  });
}
