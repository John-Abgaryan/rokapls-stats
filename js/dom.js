// Tiny DOM helpers. User text is only ever added as text nodes, never as HTML.

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'style') for (const [k, v] of Object.entries(value)) el.style.setProperty(k, v);
    else if (key.startsWith('on')) el.addEventListener(key.slice(2).toLowerCase(), value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return el;
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- bottom sheet ----------

let sheet = null;

export function openSheet(build) {
  closeSheet(true);
  const body = h('div', { class: 'sheet-body' });
  const grabber = h('div', { class: 'grabber-zone' }, h('div', { class: 'grabber' }));
  const panel = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' }, grabber, body);
  const backdrop = h('div', { class: 'backdrop', onClick: (e) => e.target === backdrop && closeSheet() }, panel);

  const api = {
    el: backdrop,
    refresh() {
      body.replaceChildren(...[build(api)].flat(Infinity).filter(Boolean));
    },
    close: () => closeSheet(),
  };
  sheet = api;
  document.body.append(backdrop);
  document.body.classList.add('sheet-open');
  api.refresh();
  backdrop.getBoundingClientRect(); // flush styles so the slide-in transition runs
  backdrop.classList.add('open', 'fresh'); // "fresh" staggers the contents in once
  setTimeout(() => backdrop.classList.remove('fresh'), 700);

  // Swipe the handle down to dismiss.
  let startY = null;
  let delta = 0;
  grabber.addEventListener('touchstart', (e) => {
    startY = e.touches[0].clientY;
    delta = 0;
    panel.classList.add('dragging');
  }, { passive: true });
  grabber.addEventListener('touchmove', (e) => {
    delta = Math.max(0, e.touches[0].clientY - startY);
    panel.style.setProperty('--drag', `${delta}px`);
  }, { passive: true });
  grabber.addEventListener('touchend', () => {
    panel.classList.remove('dragging');
    panel.style.removeProperty('--drag');
    if (delta > 80) closeSheet();
  });

  return api;
}

export function closeSheet(immediate = false) {
  if (!sheet) return;
  const { el } = sheet;
  sheet = null;
  document.activeElement?.blur?.();
  document.body.classList.remove('sheet-open');
  if (immediate) return el.remove();
  el.classList.remove('open');
  el.classList.add('closing');
  setTimeout(() => el.remove(), 320);
  document.dispatchEvent(new CustomEvent('sheetclosed'));
}

// Keep the sheet above the iOS keyboard, which overlaps fixed elements.
if (typeof window !== 'undefined' && window.visualViewport) {
  const update = () => {
    const vv = window.visualViewport;
    const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    document.documentElement.style.setProperty('--kb', `${kb}px`);
  };
  window.visualViewport.addEventListener('resize', update);
  window.visualViewport.addEventListener('scroll', update);
}

// ---------- toast ----------

let toastTimer;

export function toast(message, actionLabel, onAction) {
  document.querySelector('.toast')?.remove();
  clearTimeout(toastTimer);
  const el = h('div', { class: 'toast', role: 'status' }, h('span', null, message));
  if (actionLabel) {
    el.append(h('button', {
      type: 'button',
      onClick: () => {
        el.remove();
        onAction();
      },
    }, actionLabel));
  }
  document.body.append(el);
  toastTimer = setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 300);
  }, actionLabel ? 5000 : 2600);
}

// ---------- effects ----------

export function confirmButton(label, onConfirm, cls = 'btn danger') {
  let armed = false;
  let timer;
  const button = h('button', {
    type: 'button',
    class: cls,
    onClick: () => {
      if (armed) {
        clearTimeout(timer);
        onConfirm();
        return;
      }
      armed = true;
      button.textContent = 'Tap again to confirm';
      button.classList.add('armed');
      timer = setTimeout(() => {
        armed = false;
        button.textContent = label;
        button.classList.remove('armed');
      }, 3000);
    },
  }, label);
  return button;
}

/** A few copies of an emoji fly out from a point. */
export function burst(x, y, emoji, count = 9) {
  if (reducedMotion()) return;
  for (let i = 0; i < count; i += 1) {
    const bit = h('span', { class: 'bit', style: { left: `${x}px`, top: `${y}px` } }, emoji);
    document.body.append(bit);
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
    const dist = 60 + Math.random() * 60;
    bit.animate(
      [
        { transform: 'translate(-50%, -50%) scale(.4)', opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(angle) * dist}px), calc(-50% + ${Math.sin(angle) * dist - 30}px)) scale(1.1) rotate(${Math.random() * 120 - 60}deg)`, opacity: 0 },
      ],
      { duration: 700 + Math.random() * 250, easing: 'cubic-bezier(.2,.8,.3,1)' },
    ).onfinish = () => bit.remove();
  }
}

export function countUp(el, to, format = (n) => String(Math.round(n)), duration = 900) {
  if (reducedMotion() || !to) {
    el.textContent = format(to);
    return el;
  }
  const start = performance.now();
  el.textContent = format(0);
  const step = (t) => {
    const p = Math.min(1, Math.max(0, (t - start) / duration));
    el.textContent = format(to * (1 - (1 - p) ** 3));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  return el;
}
