// Text that runs out of room shrinks, instead of being cut off or broken mid-word.
// Every heading is covered; add data-fit to anything else that should behave the same.

const FIT = 'h1, h2, h3, [data-fit], .w-kicker, .w-huge, .w-summary b, .friend .name, .tags span, .stamp, .rank-top b, .item b, .award b, .number b, .spot-line b, .info > b, .action-label, .wrapped-hero b, .wrapped-locked b, .roster span:last-child';
const SMALLEST = 9;

function fit(element) {
  element.style.fontSize = '';
  if (!element.clientWidth) return;
  let size = parseFloat(getComputedStyle(element).fontSize);
  // Text does not shrink exactly in proportion, so allow a few passes.
  for (let pass = 0; pass < 5 && element.scrollWidth > element.clientWidth && size > SMALLEST; pass += 1) {
    size = Math.max(SMALLEST, Math.floor(size * (element.clientWidth / element.scrollWidth) * 10) / 10 - 0.2);
    element.style.fontSize = `${size}px`;
  }
}

export function fitAll(root = document) {
  root.querySelectorAll(FIT).forEach(fit);
}

/** Keeps fitting as screens are drawn, numbers count up, fonts load and the phone rotates. */
export function watchText() {
  new MutationObserver((records) => {
    const found = new Set();
    for (const { target, addedNodes } of records) {
      const element = target.nodeType === 1 ? target : target.parentElement;
      const around = element?.closest(FIT);
      if (around) found.add(around);
      for (const node of addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches(FIT)) found.add(node);
        node.querySelectorAll(FIT).forEach((inner) => found.add(inner));
      }
    }
    found.forEach(fit); // runs before the screen is painted, so nothing flickers
  }).observe(document.body, { childList: true, subtree: true, characterData: true });

  document.fonts?.ready.then(() => fitAll());
  document.fonts?.addEventListener?.('loadingdone', () => fitAll());
  window.addEventListener('resize', () => fitAll());
}
