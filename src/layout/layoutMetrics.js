const DEFAULT_TOP_BAR_HEIGHT = 36;
const DEFAULT_CONTAINER_HORIZONTAL_INSET = 10;
const DEFAULT_BACKDROP_HORIZONTAL_PADDING = 8;
const DEFAULT_VISUAL_VERTICAL_DELTA = 2;
const MIN_TOP_BAR_HEIGHT = 30;
const MIN_VISUAL_HEIGHT = 24;

export function createLayoutMetrics(params = {}) {
    const topBarHeight = Math.max(
        MIN_TOP_BAR_HEIGHT,
        Math.round(params.topBarHeight ?? DEFAULT_TOP_BAR_HEIGHT)
    );
    const islandVisualHeight = Math.max(
        MIN_VISUAL_HEIGHT,
        topBarHeight - DEFAULT_VISUAL_VERTICAL_DELTA
    );

    return {
        topBarHeight,
        backdropHeight: topBarHeight,
        backdropHorizontalPadding: params.backdropHorizontalPadding ?? DEFAULT_BACKDROP_HORIZONTAL_PADDING,
        containerHorizontalInset: params.containerHorizontalInset ?? DEFAULT_CONTAINER_HORIZONTAL_INSET,
        islandHitboxHeight: topBarHeight,
        islandVisualHeight,
        islandVisualOffsetY: Math.floor((topBarHeight - islandVisualHeight) / 2),
        islandBorderRadius: Math.floor(islandVisualHeight / 2),
        leftIslandMinWidth: 181,
        rightIslandMinWidth: 84,
    };
}

export const DEFAULT_LAYOUT_METRICS = Object.freeze(createLayoutMetrics());
