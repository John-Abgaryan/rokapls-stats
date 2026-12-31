import { h } from './dom.js';
import { checkPassword, isUnlocked, unlock } from './auth.js';

/** Resolves once the app may be shown. */
export function requireUnlock() {
  if (isUnlocked(localStorage, sessionStorage)) return Promise.resolve();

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
        if (await checkPassword(input.value)) {
          unlock(localStorage, sessionStorage, remember);
          input.blur();
          screen.classList.add('out');
          setTimeout(() => screen.remove(), 500);
          resolve();
          return;
        }
        error.textContent = 'Wrong password';
        input.value = '';
        input.focus();
        form.classList.remove('shake');
        form.getBoundingClientRect(); // restart the animation
        form.classList.add('shake');
      },
    }, input, toggle, h('button', { type: 'submit', class: 'btn primary' }, 'Enter'), error);

    const screen = h('div', { class: 'lock' },
      h('h1', null, h('span', null, 'Roka'), h('span', null, 'Pls'), h('em', null, 'Stats')),
      form);
    document.body.append(screen);
  });
}
