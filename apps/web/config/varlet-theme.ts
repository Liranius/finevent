import { Themes } from '@varlet/ui';

import palette from './varlet-google-blue.json' with { type: 'json' };

// Varlet's translucent states read HSL channels. Keep the original sRGB hex
// values in the palette so this conversion also works for those states.
function hslChannels(hex: string) {
  const channel = (offset: number) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
  const red = channel(1);
  const green = channel(3);
  const blue = channel(5);
  const high = Math.max(red, green, blue);
  const low = Math.min(red, green, blue);
  const lightness = (high + low) / 2;
  const range = high - low;
  if (range === 0) return `0, 0%, ${(lightness * 100).toFixed(4)}%`;
  let hue: number;
  if (high === red) hue = (green - blue) / range;
  else if (high === green) hue = (blue - red) / range + 2;
  else hue = (red - green) / range + 4;
  const saturation = range / (1 - Math.abs(2 * lightness - 1));
  return `${((hue * 60 + 360) % 360).toFixed(4)}, ${(saturation * 100).toFixed(4)}%, ${(lightness * 100).toFixed(4)}%`;
}

export function varletTheme(mode: keyof typeof palette) {
  const preset = mode === 'light' ? Themes.md3Light : Themes.md3Dark;
  const theme: Record<string, string | number> = { ...preset };
  for (const [role, hex] of Object.entries(palette[mode])) {
    theme[`--hsl-${role}`] = hslChannels(hex);
    theme[`--color-${role}`] = `hsla(var(--hsl-${role}), 1)`;
  }

  // These preset controls contain literal colors. Connect their visible
  // surfaces, borders and text to the same roles as the rest of the reader.
  theme['--segmented-buttons-border-color'] = 'var(--color-outline)';
  theme['--snackbar-color'] = 'var(--color-inverse-on-surface)';
  if (mode === 'dark') {
    theme['--button-default-color'] = 'var(--color-surface-container-highest)';
    theme['--button-default-filled-color'] = 'var(--color-surface-container-highest)';
    theme['--card-surface-low-background'] = 'var(--color-surface-container-low)';
    theme['--bottom-navigation-item-active-background-color'] = 'var(--color-info-container)';
  } else {
    theme['--chip-default-text-color'] = 'var(--color-text)';
    theme['--field-decorator-text-color'] = 'var(--color-text)';
    theme['--field-decorator-blur-color'] = 'var(--color-outline)';
    theme['--card-title-color'] = 'var(--color-text)';
  }
  return theme;
}
