import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory } from 'vue-router';

import { api } from '../../api';
import type { ReminderData } from '../../reminders';
import { createAppRouter } from '../../router';
import ReminderSettings from '../../varlet-reader/CalendarReminderPreferences.vue';
import NotificationHistory from '../../varlet-reader/NotificationHistory.vue';

vi.mock('../../api', async (original) => ({
  ...(await original<typeof import('../../api')>()),
  api: vi.fn<typeof api>(),
}));
const fixture: ReminderData = {
  settings: {
    enabled: true,
    devices: [1],
    kinds: [],
    fund_codes: [],
    early_hours: 24,
    late_minutes: 30,
    date_previous: true,
    date_same: true,
    fund_end: true,
  },
  devices: [{ id: 1, label: '设备', active: 1 }],
  watches: [],
  upcoming: [],
  history: [],
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(api).mockResolvedValue(structuredClone(fixture));
});
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe('reminder settings', () => {
  it('keeps unsaved edits and validation errors while records refresh', async () => {
    const wrapper = mount(ReminderSettings, {
      global: { plugins: [createAppRouter(createMemoryHistory())] },
    });
    await flushPromises();
    await wrapper.get('input[aria-label="关注基金代码"]').setValue('12');
    expect(wrapper.text()).toContain('六位基金代码');
    await vi.advanceTimersByTimeAsync(30000);
    await flushPromises();
    expect(
      (wrapper.get('input[aria-label="关注基金代码"]').element as HTMLInputElement).value,
    ).toBe('12');
    expect(wrapper.text()).toContain('六位基金代码');
    expect(vi.mocked(api).mock.calls.every((call) => call[1] !== 'PUT')).toBe(true);
    wrapper.unmount();
  });
  it('shows accepted and device-receipt evidence separately', async () => {
    const record = {
      id: 1,
      event_id: 'event',
      title: '测试事件',
      body: '',
      scheduled_at: 100,
      due: 100,
      status: 'accepted',
      label: '测试设备',
      accepted_at: 101,
      received_at: 0,
      clicked_at: 0,
      error: '',
    };
    vi.mocked(api).mockResolvedValue({ ...fixture, history: [record] });
    const wrapper = mount(NotificationHistory, {
      props: { reports: false },
      global: { plugins: [createAppRouter(createMemoryHistory())] },
    });
    await flushPromises();
    expect(wrapper.text()).toContain('推送服务已接受');
    vi.mocked(api).mockResolvedValue({ ...fixture, history: [{ ...record, received_at: 102 }] });
    await vi.advanceTimersByTimeAsync(30000);
    await flushPromises();
    expect(wrapper.text()).toContain('设备已回执');
    wrapper.unmount();
  });
});
