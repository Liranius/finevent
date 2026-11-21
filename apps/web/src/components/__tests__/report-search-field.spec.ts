import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';

import ReportSearchField from '../../varlet-reader/ReportSearchField.vue';

it('回车选词时阻止默认提交，结束组词后再回车只触发一次搜索', async () => {
  const field = mount(ReportSearchField, { props: { modelValue: ' 利率 ' } });
  const input = field.get('input');

  function pressEnter() {
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    input.element.dispatchEvent(event);
    return event;
  }

  try {
    await input.trigger('compositionstart');
    expect(pressEnter().defaultPrevented).toBe(true);
    expect(field.emitted('search')).toBeUndefined();

    await input.trigger('compositionend');
    expect(pressEnter().defaultPrevented).toBe(true);
    expect(field.emitted('search')).toEqual([['利率']]);
  } finally {
    field.unmount();
  }
});
