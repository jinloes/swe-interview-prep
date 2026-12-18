import { luminance, toRgba, type CSSVariablesResolver } from '@mantine/core';
import type { Theme } from './types';

function readableOn(background: string, color: string) {
  const panel = luminance(background);
  const ink = luminance(color);
  return (Math.max(panel, ink) + 0.05) / (Math.min(panel, ink) + 0.05) >= 4.5;
}

// Preblend opaque fills so reduced transparency keeps the same signals.
function tint({ background, foreground }: Theme, color: string) {
  const base = toRgba(background);
  const ink = toRgba(color);
  const mix = (a: number, b: number) => Math.round(a * 0.88 + b * 0.12);
  const fill = `rgb(${mix(base.r, ink.r)}, ${mix(base.g, ink.g)}, ${mix(base.b, ink.b)})`;
  return readableOn(fill, color) && readableOn(fill, foreground) ? fill : background;
}

export function practiceVariables(theme: Theme): CSSVariablesResolver {
  const { background, foreground, dark } = theme;
  const readable = (...options: string[]) => options.find((color) => readableOn(background, color)) ?? foreground;
  const secondary = readable(theme.secondary, dark ? '#a6abb5' : '#525866');
  const action = readable(theme.accent, dark ? '#83b5ff' : '#1759ae');
  const alert = readable(dark ? '#ff998c' : '#b3261e');
  const strength = readable(dark ? '#63e6be' : '#006651');
  const caution = readable(dark ? '#ffca70' : '#854900');
  const probe = readable(dark ? '#c7afff' : '#6136ad');
  const colors = {
    '--practice-secondary': secondary,
    '--practice-action': action,
    '--practice-action-fill': tint(theme, action),
    '--practice-alert': alert,
    '--practice-alert-fill': tint(theme, alert),
    '--practice-strength': strength,
    '--practice-strength-fill': tint(theme, strength),
    '--practice-caution': caution,
    '--practice-caution-fill': tint(theme, caution),
    '--practice-probe': probe,
    '--practice-probe-fill': tint(theme, probe),
    '--mantine-color-body': background,
    '--mantine-color-text': foreground,
    '--mantine-color-dimmed': secondary,
    '--mantine-color-default-border': theme.border,
    '--mantine-color-anchor': action,
  };
  return () => ({ variables: {}, light: colors, dark: colors });
}
