import Clutter from 'gi://Clutter';
import St from 'gi://St';

import {DEFAULT_LAYOUT_METRICS} from '../layout/layoutMetrics.js';

export class RightIsland {
    constructor(metrics = DEFAULT_LAYOUT_METRICS) {
        this._metrics = metrics;
        this._nativeIndicatorsActor = null;
        this._appearanceStyles = null;

        this.actor = new St.Widget({
            style_class: 'gnomeisle-right-hitbox',
            reactive: false,
            height: this._metrics.islandHitboxHeight,
            visible: true,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
            layout_manager: new Clutter.BinLayout(),
        });

        this._bubble = new St.BoxLayout({
            style_class: 'gnomeisle-island gnomeisle-right-island',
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
            style_class: 'gnomeisle-right-panel-context',
            vertical: false,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
            x_expand: false,
            y_expand: true,
            reactive: false,
            visible: true,
        });

        this._nativeIndicatorsHolder = new St.BoxLayout({
            style_class: 'gnomeisle-right-native-holder',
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

        this.actor.connect('notify::hover', () => this._syncAppearance());
    }

    getWidth() {
        const [, naturalWidth] = this.actor.get_preferred_width(-1);
        return Math.max(this._metrics.rightIslandMinWidth, naturalWidth);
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

    setAppearance(styles) {
        this._appearanceStyles = styles;
        this._syncAppearance();
    }

    _syncAppearance() {
        if (!this._appearanceStyles)
            return;

        const bubbleStyle = this.actor.hover
            ? this._appearanceStyles.islandHoverStyle
            : this._appearanceStyles.islandStyle;

        this._bubble.style = `min-height: ${this._metrics.islandVisualHeight}px; border-radius: ${this._metrics.islandBorderRadius}px; ${bubbleStyle}`;
    }
}
