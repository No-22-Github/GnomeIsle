import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {DEFAULT_LAYOUT_METRICS} from '../layout/layoutMetrics.js';
import {IslandMotionController} from '../ui/islandMotionController.js';

const CORE_CLOCK_MIN_WIDTH = 116;
const CORE_MEDIA_MIN_WIDTH = 76;
const CORE_NOTIFICATION_MIN_WIDTH = 68;
const CORE_NOTIFICATION_MAX_WIDTH = 120;
const CONTEXT_MIN_WIDTH = 120;
const CONTEXT_MAX_WIDTH = 260;
const CONTEXT_NOTIFICATION_MIN_WIDTH = 98;
const CONTEXT_NOTIFICATION_MAX_WIDTH = 208;
const CONTEXT_MEDIA_MIN_WIDTH = 96;
const CONTEXT_MEDIA_MAX_WIDTH = 216;
const CONTEXT_GAP = 8;
const CORE_HORIZONTAL_PADDING = 20;
const CONTEXT_HORIZONTAL_PADDING = 24;
const CONTEXT_NOTIFICATION_HORIZONTAL_PADDING = 20;
const CONTEXT_MEDIA_HORIZONTAL_PADDING = 18;
const MEDIA_CONTROLS_MIN_WIDTH = 58;

export class CenterIsland {
    constructor(params = {}) {
        this._metrics = params.metrics ?? DEFAULT_LAYOUT_METRICS;
        this._motionController = new IslandMotionController();
        this._onActivate = params.onActivate ?? null;
        this._onCoreActivate = params.onCoreActivate ?? params.onActivate ?? null;
        this._onContextActivate = params.onContextActivate ?? params.onActivate ?? null;
        this._onMediaPrevious = params.onMediaPrevious ?? null;
        this._onMediaPlayPause = params.onMediaPlayPause ?? null;
        this._onMediaNext = params.onMediaNext ?? null;
        this._appearanceStyles = null;
        this._isActionable = false;
        this._nativeMenuActor = null;
        this._currentState = {
            mode: 'clock',
            contextVisible: false,
            totalWidth: CORE_CLOCK_MIN_WIDTH,
            coreWidth: CORE_CLOCK_MIN_WIDTH,
            contextWidth: 0,
            coreLabel: '00:00',
            contextLabel: '',
            contextDetail: '',
            actionable: false,
            controlsVisible: false,
            mediaCanGoPrevious: false,
            mediaCanPlayPause: false,
            mediaCanGoNext: false,
            mediaPlayPauseIcon: 'media-playback-start-symbolic',
        };

        this.actor = new St.Widget({
            style_class: 'gnomeisle-center-cluster',
            reactive: true,
            track_hover: true,
            can_focus: true,
            width: CORE_CLOCK_MIN_WIDTH,
            height: this._metrics.islandHitboxHeight,
            visible: true,
            layout_manager: new Clutter.FixedLayout(),
        });
        this.actor.connect('notify::width', () => this._syncNativeMenuAnchorGeometry());

        this._nativeMenuAnchorHolder = new St.Widget({
            reactive: false,
            can_focus: false,
            opacity: 0,
            width: CORE_CLOCK_MIN_WIDTH,
            height: this._metrics.islandHitboxHeight,
            x: 0,
            y: 0,
            visible: true,
            layout_manager: new Clutter.BinLayout(),
        });

        this._coreBubble = new St.Widget({
            style_class: 'gnomeisle-island gnomeisle-core-bubble',
            layout_manager: new Clutter.BinLayout(),
            width: CORE_CLOCK_MIN_WIDTH,
            height: this._metrics.islandVisualHeight,
            x: 0,
            y: this._metrics.islandVisualOffsetY,
            reactive: true,
            can_focus: true,
            track_hover: true,
            visible: true,
            style: `min-height: ${this._metrics.islandVisualHeight}px; ` +
                `border-radius: ${this._metrics.islandBorderRadius}px;`,
        });
        this._coreBubble.connect('button-release-event', () => {
            if (!this._isActionable)
                return Clutter.EVENT_PROPAGATE;

            this._onCoreActivate?.();
            return Clutter.EVENT_STOP;
        });

        this._contextBubble = new St.Widget({
            style_class: 'gnomeisle-island gnomeisle-context-bubble',
            layout_manager: new Clutter.BinLayout(),
            width: 0,
            height: this._metrics.islandVisualHeight,
            x: CORE_CLOCK_MIN_WIDTH,
            y: this._metrics.islandVisualOffsetY,
            opacity: 0,
            reactive: true,
            can_focus: true,
            track_hover: true,
            visible: true,
            style: `min-height: ${this._metrics.islandVisualHeight}px; ` +
                `border-radius: ${this._metrics.islandBorderRadius}px;`,
        });
        this._contextBubble.set_pivot_point(0.5, 0.5);
        this._contextBubble.connect('button-release-event', (_actor, event) => {
            if (!this._isActionable || !this._currentState.contextVisible)
                return Clutter.EVENT_PROPAGATE;

            if (this._isMediaControlsEvent(event))
                return Clutter.EVENT_PROPAGATE;

            this._onContextActivate?.();
            return Clutter.EVENT_STOP;
        });

        this._coreLabel = new St.Label({
            style_class: 'gnomeisle-island-label gnomeisle-core-label',
            text: '00:00',
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._coreLabel.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        this._coreLabel.clutter_text.single_line_mode = true;

        this._contextContent = new St.BoxLayout({
            style_class: 'gnomeisle-context-content',
            vertical: true,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._contextLabel = new St.Label({
            style_class: 'gnomeisle-island-label gnomeisle-context-label gnomeisle-context-title',
            text: '',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._contextLabel.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        this._contextLabel.clutter_text.single_line_mode = true;

        this._contextDetailLabel = new St.Label({
            style_class: 'gnomeisle-island-label gnomeisle-context-detail',
            text: '',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
            visible: false,
        });
        this._contextDetailLabel.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        this._contextDetailLabel.clutter_text.single_line_mode = true;

        this._mediaControlsRow = new St.BoxLayout({
            style_class: 'gnomeisle-media-controls-row',
            vertical: false,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
            visible: false,
        });

        this._previousButton = this._createMediaButton(
            'media-skip-backward-symbolic',
            () => this._onMediaPrevious?.()
        );
        this._nextButton = this._createMediaButton(
            'media-skip-forward-symbolic',
            () => this._onMediaNext?.()
        );

        this._mediaControlsRow.add_child(this._previousButton);
        this._mediaControlsRow.add_child(this._nextButton);

        this._contextContent.add_child(this._contextLabel);
        this._contextContent.add_child(this._contextDetailLabel);
        this._contextContent.add_child(this._mediaControlsRow);

        this._coreBubble.add_child(this._coreLabel);
        this._contextBubble.add_child(this._contextContent);

        this.actor.add_child(this._nativeMenuAnchorHolder);
        this.actor.add_child(this._coreBubble);
        this.actor.add_child(this._contextBubble);
        this.actor.connect('notify::hover', () => this._syncAppearance());
    }

    getWidth() {
        return this.actor.width;
    }

    animateMediaSkip(direction = 'next') {
        const offset = direction === 'previous' ? 10 : -10;

        this._contextBubble.remove_all_transitions();
        this._contextContent.remove_all_transitions();
        this._contextBubble.scale_x = 0.97;
        this._contextBubble.scale_y = 0.97;
        this._contextContent.translation_x = offset;
        this._contextContent.opacity = 164;

        this._contextBubble.ease({
            scale_x: 1,
            scale_y: 1,
            duration: 180,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
        this._contextContent.ease({
            translation_x: 0,
            opacity: 255,
            duration: 220,
            mode: Clutter.AnimationMode.EASE_OUT_BACK,
        });
    }

    setNativeMenuActor(actor) {
        if (this._nativeMenuActor === actor)
            return;

        this.clearNativeMenuActor();

        if (!actor)
            return;

        this._nativeMenuActor = actor;
        this._nativeMenuAnchorHolder.add_child(actor);
        this._syncNativeMenuAnchorGeometry();
    }

    clearNativeMenuActor() {
        if (!this._nativeMenuActor)
            return;

        const actor = this._nativeMenuActor;
        const parent = actor.get_parent();

        if (parent)
            parent.remove_child(actor);

        this._nativeMenuActor = null;
    }

    setAppearance(styles) {
        this._appearanceStyles = styles;
        this._syncAppearance();
    }

    setState(state) {
        const normalizedState = {
            mode: state.mode,
            coreLabel: state.coreLabel,
            contextVisible: Boolean(state.contextVisible),
            contextLabel: state.contextLabel ?? '',
            contextDetail: state.contextDetail ?? '',
            contextMultiline: Boolean(state.contextMultiline),
            actionable: Boolean(state.actionable),
            controlsVisible: Boolean(state.controlsVisible),
            mediaCanGoPrevious: Boolean(state.mediaCanGoPrevious),
            mediaCanPlayPause: Boolean(state.mediaCanPlayPause),
            mediaCanGoNext: Boolean(state.mediaCanGoNext),
            mediaPlayPauseIcon: state.mediaPlayPauseIcon ?? 'media-playback-start-symbolic',
        };

        const coreMinWidth = this._getCoreMinWidth(normalizedState.mode);
        const coreMaxWidth = this._getCoreMaxWidth(normalizedState.mode);
        const coreWidth = this._measureCoreWidth(normalizedState.coreLabel, coreMinWidth, coreMaxWidth);
        const contextWidth = this._measureContextWidth(
            normalizedState.mode,
            normalizedState.contextLabel,
            normalizedState.contextDetail,
            normalizedState.contextMultiline,
            normalizedState.controlsVisible
        );

        const target = normalizedState.contextVisible
            ? {
                mode: normalizedState.mode,
                totalWidth: coreWidth + CONTEXT_GAP + contextWidth,
                coreWidth,
                contextX: coreWidth + CONTEXT_GAP,
                contextWidth,
                contextOpacity: 255,
            }
            : {
                mode: normalizedState.mode,
                totalWidth: coreWidth,
                coreWidth,
                contextX: coreWidth,
                contextWidth: 0,
                contextOpacity: 0,
            };

        if (this._isEquivalentState(normalizedState, target))
            return {
                targetWidth: target.totalWidth,
                changed: false,
            };

        this._applyState(normalizedState);

        const transition = this._motionController.animateCenterState({
            root: this.actor,
            core: this._coreBubble,
            context: this._contextBubble,
        }, this._currentState, target);

        this._currentState = {
            mode: normalizedState.mode,
            contextVisible: normalizedState.contextVisible,
            totalWidth: target.totalWidth,
            coreWidth: target.coreWidth,
            contextWidth: target.contextWidth,
            coreLabel: normalizedState.coreLabel,
            contextLabel: normalizedState.contextLabel,
            contextDetail: normalizedState.contextDetail,
            actionable: normalizedState.actionable,
            controlsVisible: normalizedState.controlsVisible,
            mediaCanGoPrevious: normalizedState.mediaCanGoPrevious,
            mediaCanPlayPause: normalizedState.mediaCanPlayPause,
            mediaCanGoNext: normalizedState.mediaCanGoNext,
            mediaPlayPauseIcon: normalizedState.mediaPlayPauseIcon,
        };

        return {
            targetWidth: target.totalWidth,
            changed: true,
            positionAnimParams: {
                duration: transition.positionDuration ??
                    (transition.context.delay ?? 0) + (transition.context.duration ?? 200),
                delay: transition.positionDelay ?? 0,
            },
        };
    }

    _createMediaButton(iconName, callback) {
        const icon = new St.Icon({
            style_class: 'gnomeisle-media-control-icon',
            icon_name: iconName,
            icon_size: 12,
        });

        const button = new St.Button({
            style_class: 'gnomeisle-media-control-button',
            can_focus: true,
            reactive: true,
            track_hover: true,
            child: icon,
        });
        button._icon = icon;
        button.connect('clicked', () => callback?.());

        return button;
    }

    _isMediaControlsEvent(event) {
        let actor = event?.get_source?.() ?? null;

        while (actor) {
            if (actor === this._mediaControlsRow)
                return true;

            actor = actor.get_parent?.() ?? null;
        }

        return false;
    }

    _measureCoreWidth(label, minWidth, maxWidth = null) {
        this._coreLabel.text = label;
        const [, naturalWidth] = this._coreLabel.get_preferred_width(-1);
        const width = Math.max(minWidth, naturalWidth + CORE_HORIZONTAL_PADDING);

        if (maxWidth === null)
            return width;

        return Math.min(maxWidth, width);
    }

    _measureContextWidth(mode, label, detail = '', multiline = false, controlsVisible = false) {
        if (controlsVisible) {
            const minWidth = this._getContextMinWidth(mode, true);
            const maxWidth = this._getContextMaxWidth(mode);
            const horizontalPadding = this._getContextHorizontalPadding(mode);

            return Math.max(minWidth, Math.min(maxWidth, MEDIA_CONTROLS_MIN_WIDTH + horizontalPadding));
        }

        this._contextLabel.text = label;
        const [, naturalWidth] = this._contextLabel.get_preferred_width(-1);
        let widestLine = naturalWidth;

        if (multiline && detail) {
            this._contextDetailLabel.text = detail;
            const [, detailWidth] = this._contextDetailLabel.get_preferred_width(-1);
            widestLine = Math.max(widestLine, detailWidth);
        }

        const minWidth = this._getContextMinWidth(mode, controlsVisible);
        const maxWidth = this._getContextMaxWidth(mode);
        const horizontalPadding = this._getContextHorizontalPadding(mode);

        return Math.max(minWidth, Math.min(maxWidth, widestLine + horizontalPadding));
    }

    _getCoreMinWidth(mode) {
        switch (mode) {
        case 'notification':
            return CORE_NOTIFICATION_MIN_WIDTH;
        case 'media':
            return CORE_MEDIA_MIN_WIDTH;
        case 'clock':
        default:
            return CORE_CLOCK_MIN_WIDTH;
        }
    }

    _getCoreMaxWidth(mode) {
        switch (mode) {
        case 'notification':
            return CORE_NOTIFICATION_MAX_WIDTH;
        default:
            return null;
        }
    }

    _getContextMinWidth(mode, controlsVisible = false) {
        if (controlsVisible)
            return Math.max(CONTEXT_MEDIA_MIN_WIDTH, MEDIA_CONTROLS_MIN_WIDTH + CONTEXT_MEDIA_HORIZONTAL_PADDING);

        if (mode === 'notification')
            return CONTEXT_NOTIFICATION_MIN_WIDTH;

        if (mode === 'media')
            return CONTEXT_MEDIA_MIN_WIDTH;

        return CONTEXT_MIN_WIDTH;
    }

    _getContextMaxWidth(mode) {
        if (mode === 'notification')
            return CONTEXT_NOTIFICATION_MAX_WIDTH;

        if (mode === 'media')
            return CONTEXT_MEDIA_MAX_WIDTH;

        return CONTEXT_MAX_WIDTH;
    }

    _getContextHorizontalPadding(mode) {
        if (mode === 'notification')
            return CONTEXT_NOTIFICATION_HORIZONTAL_PADDING;

        if (mode === 'media')
            return CONTEXT_MEDIA_HORIZONTAL_PADDING;

        return CONTEXT_HORIZONTAL_PADDING;
    }

    _applyState(state) {
        this._isActionable = state.actionable;
        this.actor.reactive = this._isActionable;
        this.actor.can_focus = this._isActionable;

        if (this._isActionable)
            this.actor.add_style_class_name('gnomeisle-center-actionable');
        else
            this.actor.remove_style_class_name('gnomeisle-center-actionable');

        if (state.controlsVisible)
            this.actor.add_style_class_name('gnomeisle-center-media-expanded');
        else
            this.actor.remove_style_class_name('gnomeisle-center-media-expanded');

        this._coreLabel.text = state.coreLabel;
        this._contextLabel.text = state.contextLabel;
        this._contextDetailLabel.text = state.contextDetail;
        this._contextLabel.visible = !state.controlsVisible;
        this._contextDetailLabel.visible = Boolean(state.contextMultiline && state.contextDetail && !state.controlsVisible);
        this._mediaControlsRow.visible = state.controlsVisible;

        this._syncMediaButtonState(this._previousButton, state.mediaCanGoPrevious);
        this._syncMediaButtonState(this._nextButton, state.mediaCanGoNext);
        this._syncAppearance();

        this.actor.add_style_pseudo_class(state.mode);
        for (const pc of ['notification', 'media', 'clock']) {
            if (pc !== state.mode)
                this.actor.remove_style_pseudo_class(pc);
        }
    }

    _syncMediaButtonState(button, enabled) {
        button.reactive = enabled;
        button.can_focus = enabled;
        button.opacity = enabled ? 255 : 92;
        button.style = this._appearanceStyles?.mediaButtonStyle ?? '';
        button._icon.style = this._appearanceStyles?.textStyle ?? '';
    }

    _isEquivalentState(state, target) {
        return this._currentState.mode === state.mode &&
            this._currentState.contextVisible === state.contextVisible &&
            this._currentState.totalWidth === target.totalWidth &&
            this._currentState.coreWidth === target.coreWidth &&
            this._currentState.contextWidth === target.contextWidth &&
            this._currentState.coreLabel === state.coreLabel &&
            this._currentState.contextLabel === state.contextLabel &&
            this._currentState.contextDetail === state.contextDetail &&
            this._currentState.actionable === state.actionable &&
            this._currentState.controlsVisible === state.controlsVisible &&
            this._currentState.mediaCanGoPrevious === state.mediaCanGoPrevious &&
            this._currentState.mediaCanPlayPause === state.mediaCanPlayPause &&
            this._currentState.mediaCanGoNext === state.mediaCanGoNext &&
            this._currentState.mediaPlayPauseIcon === state.mediaPlayPauseIcon;
    }

    _syncNativeMenuAnchorGeometry() {
        const width = Math.max(0, this.actor.width);

        this._nativeMenuAnchorHolder.set_position(0, 0);
        this._nativeMenuAnchorHolder.set_size(width, this._metrics.islandHitboxHeight);

        if (!this._nativeMenuActor)
            return;

        this._nativeMenuActor.set_position(0, 0);
        this._nativeMenuActor.set_size(width, this._metrics.islandHitboxHeight);
    }

    _syncAppearance() {
        if (!this._appearanceStyles)
            return;

        const hovered = this.actor.hover && this._isActionable;
        const coreStyle = hovered
            ? this._appearanceStyles.islandHoverStyle
            : this._appearanceStyles.islandStyle;
        const contextStyle = hovered && this._currentState.contextVisible
            ? this._appearanceStyles.contextHoverStyle
            : this._appearanceStyles.contextStyle;

        this._coreBubble.style = `min-height: ${this._metrics.islandVisualHeight}px; border-radius: ${this._metrics.islandBorderRadius}px; ${coreStyle}`;
        this._contextBubble.style = `min-height: ${this._metrics.islandVisualHeight}px; border-radius: ${this._metrics.islandBorderRadius}px; ${contextStyle}`;
        this._coreLabel.style = this._appearanceStyles.textStyle;
        this._contextLabel.style = this._appearanceStyles.textStyle;
        this._contextDetailLabel.style = this._appearanceStyles.mutedTextStyle;
        this._syncMediaButtonState(this._previousButton, this._currentState.mediaCanGoPrevious);
        this._syncMediaButtonState(this._nextButton, this._currentState.mediaCanGoNext);
    }
}
