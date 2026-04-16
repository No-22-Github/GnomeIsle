import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';

import {DEFAULT_LAYOUT_METRICS} from '../layout/layoutMetrics.js';

const ORB_ANIMATION_INTERVAL = 360;
const ORB_BAR_REST_SCALE = 0.22;

export class LeftIsland {
    constructor(metrics = DEFAULT_LAYOUT_METRICS, params = {}) {
        this._metrics = metrics;
        this._onMediaOrbActivate = params.onMediaOrbActivate ?? null;
        this._nativeIndicatorsActor = null;
        this._orbAnimationId = null;
        this._orbTick = 0;
        this._appearanceStyles = null;
        this._mediaState = {
            sessionVisible: false,
            isPlaying: false,
            canPlayPause: false,
        };

        this.actor = new St.Widget({
            style_class: 'gnomeisle-left-hitbox',
            reactive: false,
            height: this._metrics.islandHitboxHeight,
            visible: true,
            x_align: Clutter.ActorAlign.START,
            y_align: Clutter.ActorAlign.CENTER,
            layout_manager: new Clutter.BinLayout(),
        });

        this._orbHitbox = new St.Widget({
            style_class: 'gnomeisle-media-orb-hitbox',
            reactive: true,
            can_focus: true,
            track_hover: true,
            width: 0,
            height: this._metrics.islandHitboxHeight,
            visible: false,
            opacity: 0,
            layout_manager: new Clutter.BinLayout(),
        });
        this._orbHitbox.connect('button-release-event', () => {
            if (!this._mediaState.sessionVisible || !this._mediaState.canPlayPause)
                return Clutter.EVENT_PROPAGATE;

            this._onMediaOrbActivate?.();
            return Clutter.EVENT_STOP;
        });

        this._orbBubble = new St.Widget({
            style_class: 'gnomeisle-island gnomeisle-media-orb-bubble',
            width: this._metrics.islandVisualHeight,
            height: this._metrics.islandVisualHeight,
            y_align: Clutter.ActorAlign.CENTER,
            style: `min-height: ${this._metrics.islandVisualHeight}px; ` +
                `min-width: ${this._metrics.islandVisualHeight}px; ` +
                `border-radius: ${this._metrics.islandBorderRadius}px;`,
        });

        this._orbContent = new St.Widget({
            width: this._metrics.islandVisualHeight,
            height: this._metrics.islandVisualHeight,
            y_align: Clutter.ActorAlign.CENTER,
            layout_manager: new Clutter.BinLayout(),
        });

        this._waveBox = new St.BoxLayout({
            style_class: 'gnomeisle-media-orb-wave',
            vertical: false,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._waveBars = [];
        for (let i = 0; i < 3; i++) {
            const bar = new St.Widget({
                style_class: 'gnomeisle-media-orb-bar',
                width: 3,
                height: 12,
                y_align: Clutter.ActorAlign.END,
            });
            bar.set_pivot_point(0.5, 1);
            bar.scale_y = ORB_BAR_REST_SCALE;
            this._waveBars.push(bar);
            this._waveBox.add_child(bar);
        }

        this._orbIcon = new St.Icon({
            style_class: 'gnomeisle-media-orb-icon',
            icon_name: 'media-playback-start-symbolic',
            icon_size: 12,
            opacity: 0,
            visible: true,
        });

        this._orbContent.add_child(this._waveBox);
        this._orbContent.add_child(this._orbIcon);
        this._orbHitbox.add_child(this._orbBubble);
        this._orbHitbox.add_child(this._orbContent);

        this._bubble = new St.BoxLayout({
            style_class: 'gnomeisle-island gnomeisle-left-island',
            vertical: false,
            reactive: false,
            height: this._metrics.islandVisualHeight,
            visible: true,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
            style: `min-height: ${this._metrics.islandVisualHeight}px; ` +
                `border-radius: ${this._metrics.islandBorderRadius}px;`,
        });

        this._content = new St.BoxLayout({
            vertical: false,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: true,
            y_expand: true,
            height: this._metrics.islandHitboxHeight,
        });

        this._panelContext = new St.BoxLayout({
            name: 'panel',
            style_class: 'gnomeisle-left-panel-context',
            vertical: false,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: false,
            y_expand: true,
            reactive: false,
            visible: true,
        });

        this._nativeIndicatorsHolder = new St.BoxLayout({
            style_class: 'gnomeisle-left-native-holder',
            vertical: false,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: false,
            y_expand: true,
            visible: true,
        });

        this._panelContext.add_child(this._nativeIndicatorsHolder);
        this._content.add_child(this._panelContext);
        this.actor.add_child(this._bubble);
        this.actor.add_child(this._content);

        this._orbHitbox.connect('notify::hover', () => this._syncAppearance());
    }

    getWidth() {
        const [, naturalWidth] = this.actor.get_preferred_width(-1);
        return Math.max(this._metrics.leftIslandMinWidth, naturalWidth);
    }

    getMediaOrbActor() {
        return this._orbHitbox;
    }

    getMediaOrbWidth() {
        return this._orbHitbox.visible ? this._metrics.islandHitboxHeight : 0;
    }

    setMediaState(state) {
        this._mediaState = state;

        if (!state.sessionVisible) {
            this._stopOrbAnimation();
            this._orbHitbox.remove_all_transitions();
            this._orbHitbox.remove_style_pseudo_class('playing');
            this._orbHitbox.remove_style_pseudo_class('paused');
            this._orbHitbox.remove_style_class_name('gnomeisle-media-orb-actionable');
            this._orbHitbox.opacity = 0;
            this._orbHitbox.width = 0;
            this._orbHitbox.visible = false;
            return;
        }

        if (!this._orbHitbox.visible) {
            this._orbHitbox.width = this._metrics.islandHitboxHeight;
            this._orbHitbox.visible = true;
            this._orbHitbox.opacity = 0;
            this._orbHitbox.ease({
                opacity: 255,
                duration: 180,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            });
        }

        if (state.canPlayPause)
            this._orbHitbox.add_style_class_name('gnomeisle-media-orb-actionable');
        else
            this._orbHitbox.remove_style_class_name('gnomeisle-media-orb-actionable');

        if (state.isPlaying)
            this._showWaveState();
        else
            this._showPausedState();
    }

    setAppearance(styles) {
        this._appearanceStyles = styles;
        this._syncAppearance();
    }

    setNativeIndicatorsActor(actor) {
        if (this._nativeIndicatorsActor === actor)
            return;

        this.clearNativeIndicatorsActor();

        if (!actor)
            return;

        this._nativeIndicatorsActor = actor;
        this._nativeIndicatorsHolder.add_child(actor);
    }

    clearNativeIndicatorsActor() {
        if (!this._nativeIndicatorsActor)
            return;

        const actor = this._nativeIndicatorsActor;
        const parent = actor.get_parent();

        if (parent)
            parent.remove_child(actor);

        this._nativeIndicatorsActor = null;
    }

    destroy() {
        this._stopOrbAnimation();
        this.clearNativeIndicatorsActor();
    }

    _syncAppearance() {
        if (!this._appearanceStyles)
            return;

        const bubbleStyle = this._bubble.hover
            ? this._appearanceStyles.islandHoverStyle
            : this._appearanceStyles.islandStyle;
        const orbStyle = this._orbHitbox.hover
            ? this._appearanceStyles.islandHoverStyle
            : this._appearanceStyles.islandStyle;

        this._bubble.style = `min-height: ${this._metrics.islandVisualHeight}px; border-radius: ${this._metrics.islandBorderRadius}px; ${bubbleStyle}`;
        this._orbBubble.style = `min-height: ${this._metrics.islandVisualHeight}px; min-width: ${this._metrics.islandVisualHeight}px; border-radius: ${this._metrics.islandBorderRadius}px; ${orbStyle}`;
        this._orbIcon.style = this._appearanceStyles.textStyle;

        for (const bar of this._waveBars)
            bar.style = this._appearanceStyles.orbBarStyle;
    }

    _showWaveState() {
        this._orbHitbox.add_style_pseudo_class('playing');
        this._orbHitbox.remove_style_pseudo_class('paused');
        this._orbIcon.ease({
            opacity: 0,
            duration: 120,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
        this._waveBox.ease({
            opacity: 255,
            duration: 120,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
        this._startOrbAnimation();
    }

    _showPausedState() {
        this._orbHitbox.add_style_pseudo_class('paused');
        this._orbHitbox.remove_style_pseudo_class('playing');
        this._stopOrbAnimation();
        this._orbIcon.icon_name = 'media-playback-start-symbolic';
        this._orbIcon.ease({
            opacity: 255,
            duration: 180,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
        this._waveBox.ease({
            opacity: 0,
            duration: 180,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });

        for (const bar of this._waveBars) {
            bar.ease({
                scale_y: ORB_BAR_REST_SCALE,
                duration: 180,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            });
        }
    }

    _startOrbAnimation() {
        if (this._orbAnimationId !== null)
            return;

        this._animateWaveBars();
        this._orbAnimationId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            ORB_ANIMATION_INTERVAL,
            () => {
                if (!this._mediaState.isPlaying) {
                    this._orbAnimationId = null;
                    return GLib.SOURCE_REMOVE;
                }

                this._animateWaveBars();
                return GLib.SOURCE_CONTINUE;
            }
        );
    }

    _stopOrbAnimation() {
        if (this._orbAnimationId === null)
            return;

        GLib.Source.remove(this._orbAnimationId);
        this._orbAnimationId = null;
    }

    _animateWaveBars() {
        this._orbTick++;

        this._waveBars.forEach((bar, index) => {
            const raw = Math.abs(Math.sin(this._orbTick * 0.8 + index * 0.95));
            const targetScale = 0.32 + raw * 0.88;

            bar.ease({
                scale_y: targetScale,
                duration: ORB_ANIMATION_INTERVAL - 40,
                mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD,
            });
        });
    }
}
