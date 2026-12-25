import { InvalidInputError } from '../shared/errors';

export const PRESET_SCHEMES = ['graphite', 'indigo', 'ocean', 'royal'] as const;

export type PresetScheme = (typeof PRESET_SCHEMES)[number];

/** The colours voter pages, the results page and emails are drawn with. */
export interface Palette {
  /** Header and dark surfaces. */
  dark: string;
  /** Bars, highlights and selected states. */
  accent: string;
  /** Buttons and accent text; at least 4.5:1 against white. */
  strong: string;
  /** Light background behind selected items. */
  tint: string;
}

const PRESETS: Record<PresetScheme, { label: string; dark: string; accent: string }> = {
  graphite: { label: 'Graphite and orange', dark: '#151515', accent: '#f0602b' },
  indigo: { label: 'Indigo night', dark: '#0f0f1a', accent: '#5b4bf5' },
  ocean: { label: 'Ocean blue', dark: '#0b1b33', accent: '#1f6feb' },
  royal: { label: 'Royal purple and gold', dark: '#1a1030', accent: '#6d28d9' },
};

type Rgb = [number, number, number];

/**
 * A workspace's colour scheme: a preset name or a custom accent such as `#0e9f6e`. Custom accents in the
 * red and yellow ranges are refused because those colours mean warnings, and text shades are darkened
 * until they read well on white.
 */
export class ColorScheme {
  static readonly DEFAULT: PresetScheme = 'graphite';
  private static readonly MIN_CONTRAST = 4.5;

  private constructor(
    readonly value: string,
    private readonly dark: string,
    private readonly accent: string,
  ) {}

  static presets(): Array<{ value: PresetScheme; label: string; palette: Palette }> {
    return PRESET_SCHEMES.map((value) => ({
      value,
      label: PRESETS[value].label,
      palette: ColorScheme.parse(value).palette(),
    }));
  }

  /** Reads a stored value; anything unreadable falls back to the default so pages always render. */
  static fromStored(value: string | null): ColorScheme {
    try {
      return ColorScheme.parse(value ?? ColorScheme.DEFAULT);
    } catch {
      return ColorScheme.parse(ColorScheme.DEFAULT);
    }
  }

  static parse(value: string): ColorScheme {
    const preset = Object.hasOwn(PRESETS, value) ? PRESETS[value as PresetScheme] : undefined;
    if (preset) {
      return new ColorScheme(value, preset.dark, preset.accent);
    }

    const hex = value.trim().toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(hex)) {
      throw new InvalidInputError('Choose one of ours or a color written like #0e9f6e.');
    }

    const [hue, saturation] = ColorScheme.hueAndSaturation(ColorScheme.rgb(hex));
    const reserved = (hue < 15 || hue >= 345 || (hue >= 40 && hue < 70)) && saturation > 0.25;
    if (reserved) {
      throw new InvalidInputError('Red and yellow are kept for warnings. Choose another color.');
    }

    return new ColorScheme(hex, PRESETS.graphite.dark, hex);
  }

  palette(): Palette {
    return {
      dark: this.dark,
      accent: this.accent,
      strong: this.readableOnWhite(this.accent),
      tint: ColorScheme.hex(ColorScheme.mix(ColorScheme.rgb(this.accent), [255, 255, 255], 0.9)),
    };
  }

  /** Darkens a colour step by step until it reaches the minimum contrast against white. */
  private readableOnWhite(color: string): string {
    let rgb = ColorScheme.rgb(color);

    for (let step = 0; step < 20 && ColorScheme.contrastWithWhite(rgb) < ColorScheme.MIN_CONTRAST; step++) {
      rgb = ColorScheme.mix(rgb, [0, 0, 0], 0.08);
    }

    return ColorScheme.hex(rgb);
  }

  private static rgb(hex: string): Rgb {
    return [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16)) as Rgb;
  }

  private static hex(rgb: Rgb): string {
    return `#${rgb.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`;
  }

  private static mix(from: Rgb, to: Rgb, amount: number): Rgb {
    return from.map((channel, index) => channel + ((to[index] ?? 0) - channel) * amount) as Rgb;
  }

  private static contrastWithWhite(rgb: Rgb): number {
    const [r, g, b] = rgb.map((channel) => {
      const c = channel / 255;

      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as Rgb;

    return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
  }

  private static hueAndSaturation([r, g, b]: Rgb): [number, number] {
    const max = Math.max(r, g, b) / 255;
    const min = Math.min(r, g, b) / 255;
    const delta = max - min;
    if (delta === 0) {
      return [0, 0];
    }

    const [rn, gn, bn] = [r / 255, g / 255, b / 255];
    const hue = max === rn ? ((gn - bn) / delta + 6) % 6 : max === gn ? (bn - rn) / delta + 2 : (rn - gn) / delta + 4;
    const lightness = (max + min) / 2;

    return [hue * 60, delta / (1 - Math.abs(2 * lightness - 1))];
  }
}
