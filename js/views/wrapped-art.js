// Flat shapes and confetti for Wrapped. Colors come from the slide's theme (currentColor).
import { h } from '../dom.js';

const NS = 'http://www.w3.org/2000/svg';
const node = (tag, attrs) => {
  const el = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  return el;
};

const fill = (tag, attrs) => node(tag, { ...attrs, fill: 'currentColor' });
const line = (tag, attrs, width) => node(tag, { ...attrs, fill: 'none', stroke: 'currentColor', 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
const times = (n, make) => Array.from({ length: n }, (_, i) => make(i));

function star(tips, inner) {
  const points = times(tips * 2, (i) => {
    const radius = i % 2 ? inner : 50;
    const angle = (Math.PI * i) / tips - Math.PI / 2;
    return `${(50 + radius * Math.cos(angle)).toFixed(1)},${(50 + radius * Math.sin(angle)).toFixed(1)}`;
  });
  return [fill('polygon', { points: points.join(' ') })];
}

const SHAPES = {
  burst: () => star(18, 38),
  spark: () => star(4, 11),
  star: () => star(8, 24),
  rings: () => [47, 33, 19].map((r) => line('circle', { cx: 50, cy: 50, r }, 5)),
  squiggle: () => [line('path', { d: 'M4 62Q16 24 28 50T52 50T76 50T96 38' }, 9)],
  zigzag: () => [line('path', { d: 'M4 66L22 34L40 66L58 34L76 66L96 34' }, 9)],
  half: () => [fill('path', { d: 'M0 72A50 50 0 0 1 100 72Z' })],
  dots: () => times(16, (i) => fill('circle', { cx: 12 + (i % 4) * 25, cy: 12 + Math.floor(i / 4) * 25, r: 5.5 })),
  checker: () => times(25, (i) => i).filter((i) => i % 2 === 0).map((i) => fill('rect', { x: (i % 5) * 20, y: Math.floor(i / 5) * 20, width: 20, height: 20 })),
  flower: () => [
    ...times(6, (i) => fill('circle', { cx: 50 + 28 * Math.cos((i * Math.PI) / 3), cy: 50 + 28 * Math.sin((i * Math.PI) / 3), r: 21 })),
    fill('circle', { cx: 50, cy: 50, r: 22 }),
  ],
  triangle: () => [line('path', { d: 'M50 10L92 84H8Z' }, 9)],
  heart: () => [fill('path', { d: 'M50 90C12 63 4 45 4 30A23 23 0 0 1 50 24A23 23 0 0 1 96 30C96 45 88 63 50 90Z' })],
};

/** One shape placed inside a slide's picture area. `x` and `y` are its top left corner, `size` its width. */
export function shape(kind, x, y, size, { tone = 'accent', motion = 'bob', delay = 0 } = {}) {
  const svg = node('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true', class: `w-${motion}` });
  svg.append(...SHAPES[kind]());
  // Shapes near the bottom hang from the bottom edge, so they never reach into the text below.
  const place = parseFloat(y) > 60 ? { bottom: '0' } : { top: y };
  return h('span', { class: `w-shape tone-${tone}`, style: { left: x, ...place, width: size, '--d': `${delay}s` } }, svg);
}

export function confetti(count = 44) {
  // Spread by a fixed pattern, so it looks random without being different every time.
  const spread = (i, step) => (i * step) % 1;
  return h('div', { class: 'w-confetti', 'aria-hidden': 'true' }, times(count, (i) => h('i', {
    style: {
      left: `${spread(i, 0.618) * 100}%`,
      '--d': `${(spread(i, 0.377) * 1.1).toFixed(2)}s`,
      '--t': `${(2.2 + spread(i, 0.241) * 1.8).toFixed(2)}s`,
      '--x': `${Math.round((spread(i, 0.713) - 0.5) * 130)}px`,
    },
  })));
}
