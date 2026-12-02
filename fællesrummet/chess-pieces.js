const shapes = {
  p: '<circle cx="24" cy="14" r="6"/><path d="M20 20h8l2 9 5 5v5H13v-5l5-5z"/>',
  r: '<path d="M13 10h5v5h4v-5h4v5h4v-5h5v11l-5 4v7l5 3v4H13v-4l5-3v-7l-5-4z"/>',
  n: '<path d="M13 39v-5l5-3 5-9-6 3-6-4 9-11 5 1 4-5 1 6c8 2 10 11 8 20l-2 7z"/><circle class="chess-piece-detail" cx="24" cy="16" r="1.5"/>',
  b: '<path d="M24 7c5 4 9 8 9 13 0 4-3 7-5 8v3l7 4v4H13v-4l7-4v-3c-3-1-5-4-5-8 0-5 4-9 9-13z"/><path class="chess-piece-line" d="m27 13-6 8"/>',
  q: '<path d="m10 15 9 7 5-10 5 10 9-7-4 16 2 4v4H12v-4l2-4z"/><circle cx="10" cy="13" r="2.5"/><circle cx="24" cy="9" r="2.5"/><circle cx="38" cy="13" r="2.5"/>',
  k: '<path class="chess-piece-line" d="M24 5v11m-5-6h10"/><path d="M24 15c3-4 8-3 9 2 8-1 9 7 3 12l-4 3 4 3v4H12v-4l4-3-4-3c-6-5-5-13 3-12 1-5 6-6 9-2z"/>'
};

export function chessPiece({type, color}) {
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('viewBox', '0 0 48 48');
  icon.setAttribute('class', 'chess-piece chess-piece-' + color);
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = shapes[type];
  return icon;
}
