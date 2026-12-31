import { h } from './dom.js';
import { openVault, galleryToken, readSession, saveSession } from './auth.js';

/** Resolves with { role, key } once the app may be shown. */
export function requireUnlock() {
  const saved = readSession(localStorage, sessionStorage);
  if (saved) return Promise.resolve(saved);

  return new Promise((resolve) => {
    let remember = false;
    const input = h('input', {
      type: 'password',
      class: 'field',
      autocomplete: 'current-password',
      enterkeyhint: 'go',
      placeholder: 'Password',
      'aria-label': 'Password',
    });
    const error = h('p', { class: 'error', role: 'alert' });
    const enter = h('button', { type: 'submit', class: 'btn primary' }, 'Enter');
    const toggle = h('button', {
      type: 'button',
      class: 'remember',
      role: 'checkbox',
      'aria-checked': 'false',
      onClick: () => {
        remember = !remember;
        toggle.setAttribute('aria-checked', String(remember));
      },
    }, h('i'), 'Remember me');

    const form = h('form', {
      onSubmit: async (e) => {
        e.preventDefault();
        if (enter.disabled) return;
        enter.disabled = true; // checking takes a moment on purpose
        error.textContent = '';
        const opened = await openVault(input.value);
        const session = opened && { ...opened, token: await galleryToken(input.value) };
        enter.disabled = false;
        if (session) {
          saveSession(localStorage, sessionStorage, session, remember);
          input.blur();
          screen.classList.add('out');
          setTimeout(() => screen.remove(), 500);
          resolve(session);
          return;
        }
        error.textContent = 'Wrong password';
        input.value = '';
        input.focus();
        form.classList.remove('shake');
        form.getBoundingClientRect(); // restart the animation
        form.classList.add('shake');
      },
    }, input, toggle, enter, error);

    const screen = h('div', { class: 'lock' },
      h('h1', null, h('span', null, 'Roka'), h('span', null, 'Pls'), h('em', null, 'Stats')),
      form);
    document.body.append(screen);
  });
}
