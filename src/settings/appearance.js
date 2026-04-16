const DEFAULT_BACKGROUND_OPACITY = 42;
const DEFAULT_BUBBLE_OPACITY = 88;
const DEFAULT_COLOR_SCHEME = 'black';

const COLOR_SCHEMES = new Set(['black', 'white']);

const PALETTES = {
    black: {
        text: '#f4f7fb',
        textMuted: 'rgba(244, 247, 251, 0.72)',
        surfaceRgb: [10, 12, 18],
        surfaceHoverRgb: [20, 24, 34],
        contextRgb: [18, 22, 29],
        backdropRgb: [18, 22, 29],
        borderRgb: [255, 255, 255],
        buttonRgb: [255, 255, 255],
        accentRgb: [166, 207, 255],
    },
    white: {
        text: '#101318',
        textMuted: 'rgba(16, 19, 24, 0.72)',
        surfaceRgb: [255, 255, 255],
        surfaceHoverRgb: [245, 247, 250],
        contextRgb: [248, 249, 251],
        backdropRgb: [255, 255, 255],
        borderRgb: [0, 0, 0],
        buttonRgb: [0, 0, 0],
        accentRgb: [0, 0, 0],
    },
};

function clampOpacity(value) {
    return Math.max(0, Math.min(100, Number.isFinite(value) ? Math.round(value) : DEFAULT_BACKGROUND_OPACITY));
}

function rgba(rgb, alpha) {
    const [r, g, b] = rgb;
    const normalizedAlpha = Math.max(0, Math.min(1, alpha));

    return `rgba(${r}, ${g}, ${b}, ${normalizedAlpha.toFixed(3)})`;
}

export function readAppearanceSettings(settings) {
    const backgroundOpacity = clampOpacity(settings?.get_int('background-opacity'));
    const bubbleOpacity = clampOpacity(settings?.get_int('bubble-opacity'));
    const colorScheme = settings?.get_string('color-scheme') ?? DEFAULT_COLOR_SCHEME;

    return {
        backgroundOpacity,
        bubbleOpacity,
        colorScheme: COLOR_SCHEMES.has(colorScheme) ? colorScheme : DEFAULT_COLOR_SCHEME,
    };
}

export function buildAppearanceStyles(appearance, metrics) {
    const palette = PALETTES[appearance.colorScheme] ?? PALETTES.black;
    const backdropOpacity = clampOpacity(appearance.backgroundOpacity) / 100;
    const bubbleOpacity = clampOpacity(
        Number.isFinite(appearance.bubbleOpacity) ? appearance.bubbleOpacity : DEFAULT_BUBBLE_OPACITY
    ) / 100;
    const borderAlpha = appearance.colorScheme === 'white' ? 0.12 : 0.14;
    const secondaryBorderAlpha = appearance.colorScheme === 'white' ? 0.08 : 0.1;
    const buttonAlpha = appearance.colorScheme === 'white' ? 0.06 : 0.08;

    return {
        shellStyle: `color: ${palette.text};`,
        backdropStyle: `padding: 0 ${metrics.backdropHorizontalPadding}px; background-color: ${rgba(palette.backdropRgb, backdropOpacity)};`,
        islandStyle: `background-color: ${rgba(palette.surfaceRgb, bubbleOpacity)}; border: 1px solid ${rgba(palette.borderRgb, borderAlpha)}; color: ${palette.text};`,
        islandHoverStyle: `background-color: ${rgba(palette.surfaceHoverRgb, Math.min(bubbleOpacity + 0.06, 1))}; border: 1px solid ${rgba(palette.borderRgb, borderAlpha + 0.06)}; color: ${palette.text};`,
        contextStyle: `background-color: ${rgba(palette.contextRgb, Math.min(bubbleOpacity, 0.96))}; border: 1px solid ${rgba(palette.borderRgb, secondaryBorderAlpha)}; color: ${palette.text};`,
        contextHoverStyle: `background-color: ${rgba(palette.surfaceHoverRgb, Math.min(bubbleOpacity + 0.06, 1))}; border: 1px solid ${rgba(palette.accentRgb, appearance.colorScheme === 'white' ? 0.18 : 0.46)}; color: ${palette.text};`,
        textStyle: `color: ${palette.text};`,
        mutedTextStyle: `color: ${palette.textMuted};`,
        mediaButtonStyle: `background-color: ${rgba(palette.buttonRgb, buttonAlpha)}; color: ${palette.text};`,
        orbBarStyle: `background-color: ${rgba(palette.borderRgb, appearance.colorScheme === 'white' ? 0.88 : 0.94)};`,
    };
}
