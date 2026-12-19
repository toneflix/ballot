import { describe, expect, it } from 'vitest';
import { ColorScheme, InvalidInputError } from '../src';

describe('ColorScheme', () => {
  it('gives the graphite and orange palette by default', () => {
    expect(ColorScheme.fromStored(null).palette()).toMatchObject({ dark: '#151515', accent: '#f0602b' });
  });

  it('darkens text shades until they read on white', () => {
    const { strong } = ColorScheme.parse('#7dd3fc').palette();

    expect(strong).not.toBe('#7dd3fc');
    expect(strong).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('accepts custom greens and blues and refuses reds and yellows', () => {
    expect(ColorScheme.parse('#0E9F6E').value).toBe('#0e9f6e');
    expect(() => ColorScheme.parse('#e11d48')).toThrow(InvalidInputError);
    expect(() => ColorScheme.parse('#facc15')).toThrow(InvalidInputError);
    expect(() => ColorScheme.parse('orange')).toThrow(InvalidInputError);
  });

  it('falls back to the default for a stored value it cannot read', () => {
    expect(ColorScheme.fromStored('#zzzzzz').value).toBe('graphite');
  });

  it('lists every preset with its palette', () => {
    expect(ColorScheme.presets().map((preset) => preset.value)).toEqual(['graphite', 'indigo', 'ocean', 'royal']);
  });
});
