import { DEFAULT_THEME, luminance } from '@mantine/core';
import { expect, it } from 'vitest';
import { practiceVariables } from './practiceTheme';

function contrast(a: string, b: string) {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

it.each([
  { dark: true, background: '#2b2d30', foreground: '#dfe1e5' },
  { dark: false, background: '#ffffff', foreground: '#24262b' },
  { dark: true, background: '#030405', foreground: '#c8cdd6' },
])('keeps feedback distinct and readable on $background', ({ dark, background, foreground }) => {
  const resolve = practiceVariables({
    dark, background, foreground, accent: '#548af7', secondary: '#868a91',
    border: '#393b40', fontFamily: 'sans-serif', fontSize: 13,
  });
  const colors = resolve(DEFAULT_THEME)[dark ? 'dark' : 'light'];
  const roles = ['action', 'alert', 'strength', 'caution', 'probe'];
  const inks = roles.map((role) => colors[`--practice-${role}`]);
  expect(new Set(inks).size).toBe(roles.length);
  roles.forEach((role, index) => {
    const fill = colors[`--practice-${role}-fill`];
    expect(contrast(background, inks[index])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(fill, inks[index])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(fill, foreground)).toBeGreaterThanOrEqual(4.5);
  });
});
