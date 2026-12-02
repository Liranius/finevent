import type { ObjectDirective } from 'vue';

// Varlet owns aria-expanded and pointer activation. Make the same header operable by keyboard.
export const vCollapseHeader: ObjectDirective<HTMLElement, string | undefined> = {
  mounted(label, { value: controls }) {
    const header = label.closest<HTMLElement>('[role="button"][aria-expanded]');
    if (!header) return;
    header.tabIndex = 0;
    if (label.id) header.setAttribute('aria-labelledby', label.id);
    if (controls) header.setAttribute('aria-controls', controls);
    header.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      if (!event.repeat) header.click();
    });
  },
};
