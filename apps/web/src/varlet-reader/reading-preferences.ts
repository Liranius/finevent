import { ref, watch } from 'vue';

export const appearanceOptions = [
  { label: '跟随系统', value: 'auto' },
  { label: '日间', value: 'light' },
  { label: '夜间', value: 'dark' },
];
export const sizeOptions = [
  { label: '小', value: 'small' },
  { label: '标准', value: 'standard' },
  { label: '大', value: 'large' },
  { label: '特大', value: 'largest' },
];
export const fontOptions = [
  { label: '黑体', value: 'sans' },
  { label: '宋体', value: 'serif' },
];

function storedChoice(key: string, options: { value: string }[], fallback: string) {
  const choice = ref(fallback);
  try {
    const saved = localStorage.getItem(key);
    if (saved && options.some((option) => option.value === saved)) choice.value = saved;
  } catch {
    // Private browsing can make storage unavailable.
  }
  watch(
    choice,
    (value) => {
      try {
        if (value === fallback) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      } catch {
        // The selection still applies for the current visit.
      }
    },
    { flush: 'sync' },
  );
  return choice;
}

export const appearance = storedChoice('finevent.appearance', appearanceOptions, 'auto');
export const readingSize = storedChoice('finevent.reading.size', sizeOptions, 'standard');
export const readingFont = storedChoice('finevent.reading.font', fontOptions, 'sans');
