(() => {
  const preference = window.matchMedia('(prefers-color-scheme: dark)');
  const key = 'faellesrummet-theme';
  let choice;
  let button;

  try {
    choice = localStorage.getItem(key);
  } catch {
    // The theme can still be changed for the current page.
  }

  function applyTheme() {
    const dark = choice === 'dark' || (choice !== 'light' && preference.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    button?.setAttribute('aria-pressed', String(dark));
  }

  applyTheme();
  preference.addEventListener('change', applyTheme);
  document.addEventListener('DOMContentLoaded', () => {
    button = document.querySelector('.theme-toggle');
    applyTheme();
    button.addEventListener('click', () => {
      choice = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(key, choice);
      } catch {
        // Keep the new theme active for the current page.
      }
      applyTheme();
    });
  });
})();
