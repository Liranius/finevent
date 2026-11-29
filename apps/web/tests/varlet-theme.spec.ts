import { Themes } from '@varlet/ui';
import { expect, test } from 'vitest';

import palette from '../config/varlet-google-blue.json';

test.each(['light', 'dark'] as const)('%s palette covers every Varlet source color', (mode) => {
  const preset = mode === 'light' ? Themes.md3Light : Themes.md3Dark;
  const roles = Object.keys(preset)
    .filter((token) => token.startsWith('--hsl-'))
    .map((token) => token.slice('--hsl-'.length));
  expect(roles).toContain('text-disabled');
  expect(Object.keys(palette[mode])).toEqual(expect.arrayContaining(roles));
  expect(Object.keys(palette.light).sort()).toEqual(Object.keys(palette.dark).sort());
  for (const color of Object.values(palette[mode])) expect(color).toMatch(/^#[\dA-F]{6}$/i);
});
