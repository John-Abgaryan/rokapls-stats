// A text box that collects tags: tap a suggestion, or type and press return (or a comma).
// Tap a tag to remove it.

import { h } from './dom.js';

/**
 * tags: [{ key, label, icon? }] already chosen. `icon` is a function returning an element.
 * options(typed, chosen) lists suggestions; toTag(typed) makes a tag from free text.
 */
export function tagInput({ tags = [], options, toTag, onChange, onType, placeholder, label }) {
  let chosen = [...tags];
  let hiding;
  const input = h('input', {
    type: 'text',
    maxlength: 40,
    autocomplete: 'off',
    autocapitalize: 'words',
    enterkeyhint: 'done',
    'aria-label': label,
  });
  const box = h('div', { class: 'tagbox', onClick: (e) => e.target === box && input.focus() }, input);
  const list = h('div', { class: 'suggest' });
  const keepFocus = (e) => e.preventDefault(); // keeps the keyboard open until the tap lands

  const drawChosen = () => {
    box.querySelectorAll('.chosen').forEach((node) => node.remove());
    input.before(...chosen.map((tag) => h('button', {
      type: 'button',
      class: 'chosen',
      'aria-label': `Remove ${tag.label}`,
      onMousedown: keepFocus,
      onClick: () => {
        chosen = chosen.filter((t) => t !== tag);
        changed();
      },
    }, tag.icon?.(), h('span', null, tag.label), h('i', null, '×'))));
    input.placeholder = chosen.length ? 'Add more' : placeholder;
  };

  const suggest = () => {
    clearTimeout(hiding);
    list.replaceChildren(...options(input.value.trim(), chosen).map((tag) => h('button', {
      type: 'button',
      class: 'suggestion',
      onMousedown: keepFocus,
      onClick: () => add(tag),
    }, tag.icon?.(), h('span', null, tag.label))));
  };

  function changed() {
    drawChosen();
    onChange(chosen);
    if (document.activeElement === input) suggest();
  }

  function add(tag) {
    input.value = '';
    onType?.('');
    if (tag && !chosen.some((t) => t.key === tag.key)) chosen.push(tag);
    changed();
  }

  const commit = () => {
    const typed = input.value.trim();
    if (typed) add(toTag(typed));
  };

  input.addEventListener('input', () => {
    if (input.value.includes(',')) {
      input.value = input.value.replace(/,/g, '');
      return commit();
    }
    onType?.(input.value.trim());
    suggest();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit();
    } else if (e.key === 'Backspace' && !input.value && chosen.length) {
      chosen = chosen.slice(0, -1);
      changed();
    }
  });
  input.addEventListener('focus', suggest);
  // A moment's delay, so tapping something else is not thrown off by the layout moving.
  input.addEventListener('blur', () => {
    hiding = setTimeout(() => {
      commit();
      list.replaceChildren();
    }, 200);
  });

  drawChosen();
  return { box, list, commit, tags: () => chosen };
}
