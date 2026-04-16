import Clutter from 'gi://Clutter';

const STANDARD_DURATION = 200;

// Phase 1: 整体膨胀
const BULGE_DURATION = 100;
// Phase 2: 分裂
const SPLIT_CORE_DURATION = 160;
const SPLIT_CONTEXT_DURATION = 220;
const SPLIT_CONTEXT_DELAY = 30;
const SPLIT_OVERLAP = 10;

export function createCenterTransition(params) {
    const {mode, currentState, target} = params;

    if (mode === 'notification' && currentState.mode !== 'notification' && target.contextOpacity > 0 &&
        !currentState.contextVisible)
        return _createNotificationSplitTransition(currentState, target);

    if (currentState.mode === 'notification' && target.mode !== 'notification' && currentState.contextVisible &&
        target.contextOpacity === 0)
        return _createNotificationCollapseTransition(target);

    return _createStandardTransition(target);
}

function _createStandardTransition(target) {
    return {
        type: 'standard',
        root: {
            width: target.totalWidth,
            duration: STANDARD_DURATION,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            transition_name: 'gnomeisle-center-root-width',
        },
        core: {
            width: target.coreWidth,
            duration: STANDARD_DURATION,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            transition_name: 'gnomeisle-center-core',
        },
        context: {
            x: target.contextX,
            width: target.contextWidth,
            opacity: target.contextOpacity,
            duration: STANDARD_DURATION,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            transition_name: 'gnomeisle-center-context',
        },
    };
}

function _createNotificationSplitTransition(currentState, target) {
    // Phase 1 保持单气泡形态，只做轻微鼓包，避免先露出一大片尚未填充的透明区域。
    const bulgeCoreWidth = Math.max(currentState.coreWidth, target.coreWidth) + SPLIT_OVERLAP;
    const bulgeRootWidth = bulgeCoreWidth;

    const phase1 = {
        root: {
            width: bulgeRootWidth,
            duration: BULGE_DURATION,
            mode: Clutter.AnimationMode.EASE_OUT_CIRC,
            transition_name: 'gnomeisle-center-root-width',
        },
        core: {
            width: bulgeCoreWidth,
            duration: BULGE_DURATION,
            mode: Clutter.AnimationMode.EASE_OUT_CIRC,
            transition_name: 'gnomeisle-center-core',
        },
        context: {
            x: bulgeCoreWidth,
            width: 0,
            opacity: 0,
            duration: BULGE_DURATION,
            mode: Clutter.AnimationMode.EASE_OUT_CIRC,
            transition_name: 'gnomeisle-center-context',
        },
    };

    // Phase 2: core 收缩到目标，context 从交界处弹出
    const phase2 = {
        root: {
            width: target.totalWidth,
            duration: SPLIT_CORE_DURATION,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            transition_name: 'gnomeisle-center-root-width',
        },
        core: {
            width: target.coreWidth,
            duration: SPLIT_CORE_DURATION,
            mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD,
            transition_name: 'gnomeisle-center-core',
        },
        context: {
            x: target.contextX,
            width: target.contextWidth,
            opacity: 255,
            duration: SPLIT_CONTEXT_DURATION,
            delay: SPLIT_CONTEXT_DELAY,
            mode: Clutter.AnimationMode.EASE_OUT_BACK,
            transition_name: 'gnomeisle-center-context',
        },
    };

    return {
        type: 'notification-split',
        phase1,
        phase2,
        // 第一段仍保持单气泡视觉中心，等真正开始分裂时再平移到最终居中位置。
        positionDelay: BULGE_DURATION,
        positionDuration: Math.max(SPLIT_CORE_DURATION, SPLIT_CONTEXT_DELAY + SPLIT_CONTEXT_DURATION),
    };
}

function _createNotificationCollapseTransition(target) {
    const transition = _createStandardTransition(target);

    transition.root.duration = 180;
    transition.root.delay = 30;
    transition.core.duration = 180;
    transition.core.delay = 30;

    transition.context.x = Math.max(0, target.coreWidth - SPLIT_OVERLAP);
    transition.context.duration = 130;
    transition.context.mode = Clutter.AnimationMode.EASE_IN_QUAD;

    return transition;
}
