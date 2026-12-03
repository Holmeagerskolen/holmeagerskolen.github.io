export const barbaraThemeKey = 'faellesrummet-barbara-user';

export function renderAccountHeader(user) {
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
