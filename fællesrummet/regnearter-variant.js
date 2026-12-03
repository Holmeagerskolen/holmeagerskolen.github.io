if (new URLSearchParams(location.search).get('regnearter') === '1') {
  document.body.classList.remove('barbara-theme');
  delete document.body.dataset.barbaraPage;
  document.querySelector('meta[name="theme-color"]').content = '#123d32';
  document.addEventListener('DOMContentLoaded', () => {
    const back = document.querySelector('.minus-page > a');
    back.href = 'regnearter.html';
    back.textContent = '← De 4 regnearter';
    document.querySelector('.top nav a[href="regnearter.html"]').setAttribute('aria-current', 'page');
  });
}
