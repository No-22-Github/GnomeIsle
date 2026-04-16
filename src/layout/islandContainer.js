import Clutter from 'gi://Clutter';
import St from 'gi://St';

import {DEFAULT_LAYOUT_METRICS} from './layoutMetrics.js';
import {LeftIsland} from '../islands/leftIsland.js';
import {CenterIsland} from '../islands/centerIsland.js';
import {RightIsland} from '../islands/rightIsland.js';
import {IslandMotionController} from '../ui/islandMotionController.js';

const MEDIA_ORB_CENTER_GAP = 6;

export class IslandContainer {
    constructor(params = {}) {
        this._metrics = params.metrics ?? DEFAULT_LAYOUT_METRICS;
        this._motionController = new IslandMotionController();
        this._leftIsland = new LeftIsland(this._metrics, {
            onMediaOrbActivate: params.onLeftMediaOrbActivate,
        });
        this._centerIsland = new CenterIsland({
            metrics: this._metrics,
            onActivate: params.onCenterIslandActivate,
            onCoreActivate: params.onCenterCoreActivate,
            onContextActivate: params.onCenterContextActivate,
            onMediaPrevious: params.onCenterMediaPrevious,
            onMediaPlayPause: params.onCenterMediaPlayPause,
            onMediaNext: params.onCenterMediaNext,
        });
        this._rightIsland = new RightIsland(this._metrics);
        this._width = 0;

        this.actor = new St.Widget({
            style_class: 'gnomeisle-shell gnomeisle-container',
            reactive: true,
            x_expand: true,
            y_expand: false,
            y_align: Clutter.ActorAlign.CENTER,
            height: this._metrics.topBarHeight,
            visible: true,
            layout_manager: new Clutter.FixedLayout(),
            style: `padding: 0 ${this._metrics.containerHorizontalInset}px;`,
        });

        this.actor.add_child(this._leftIsland.actor);
        this.actor.add_child(this._leftIsland.getMediaOrbActor());
        this.actor.add_child(this._centerIsland.actor);
        this.actor.add_child(this._rightIsland.actor);

        this._isIntroPrepared = false;
    }

    setAppearance(styles) {
        this.actor.style = `${styles.shellStyle} padding: 0 ${this._metrics.containerHorizontalInset}px;`;
        this._leftIsland.setAppearance(styles);
        this._centerIsland.setAppearance(styles);
        this._rightIsland.setAppearance(styles);
    }

    setWidth(width) {
        this._width = Math.max(0, width);
        this.actor.set_size(this._width, this._metrics.topBarHeight);
        this._leftIsland.actor.set_position(0, 0);
        this._rightIsland.actor.set_position(
            Math.max(0, this._width - this._rightIsland.getWidth()),
            0
        );
        this._layoutCenterIsland(false);
    }

    setCenterState(state) {
        const result = this._centerIsland.setState(state);
        this._layoutCenterIsland(result.changed, result.targetWidth, result.positionAnimParams);
    }

    animateCenterMediaSkip(direction) {
        this._centerIsland.animateMediaSkip(direction);
    }

    setLeftNativeIndicatorsActor(actor) {
        this._leftIsland.setNativeIndicatorsActor(actor);
    }

    setLeftMediaState(state) {
        this._leftIsland.setMediaState(state);
    }

    clearLeftNativeIndicatorsActor() {
        this._leftIsland.clearNativeIndicatorsActor();
    }

    setCenterNativeMenuActor(actor) {
        this._centerIsland.setNativeMenuActor(actor);
    }

    clearCenterNativeMenuActor() {
        this._centerIsland.clearNativeMenuActor();
    }

    setRightNativeIndicatorsActor(actor) {
        this._rightIsland.setNativeIndicatorsActor(actor);
    }

    clearRightNativeIndicatorsActor() {
        this._rightIsland.clearNativeIndicatorsActor();
    }

    prepareIntro() {
        if (this._width <= 0)
            return;

        this._motionController.prepareIntro({
            center: this._centerIsland.actor,
            left: this._leftIsland.actor,
            mediaOrb: this._leftIsland.getMediaOrbActor(),
            right: this._rightIsland.actor,
        }, {
            containerWidth: this._width,
            leftWidth: this._leftIsland.getWidth(),
            centerWidth: this._centerIsland.getWidth(),
            mediaOrbWidth: this._leftIsland.getMediaOrbWidth(),
            mediaOrbGap: MEDIA_ORB_CENTER_GAP,
            rightWidth: this._rightIsland.getWidth(),
        });

        this._isIntroPrepared = true;
    }

    playIntro() {
        if (!this._isIntroPrepared || this._width <= 0)
            return;

        this._motionController.playIntro({
            center: this._centerIsland.actor,
            left: this._leftIsland.actor,
            mediaOrb: this._leftIsland.getMediaOrbActor(),
            right: this._rightIsland.actor,
        }, {
            containerWidth: this._width,
            leftWidth: this._leftIsland.getWidth(),
            centerWidth: this._centerIsland.getWidth(),
            mediaOrbWidth: this._leftIsland.getMediaOrbWidth(),
            mediaOrbGap: MEDIA_ORB_CENTER_GAP,
            rightWidth: this._rightIsland.getWidth(),
        });

        this._isIntroPrepared = false;
    }

    destroy() {
        this._leftIsland.actor.remove_all_transitions();
        this._leftIsland.getMediaOrbActor().remove_all_transitions();
        this._centerIsland.actor.remove_all_transitions();
        this._rightIsland.actor.remove_all_transitions();
        this.actor.remove_all_transitions();
        this._leftIsland.destroy();
        this.actor.destroy();
    }

    _layoutCenterIsland(animated, targetWidth = this._centerIsland.getWidth(), positionAnimParams = null) {
        const targetX = Math.max(0, Math.floor((this._width - targetWidth) / 2));

        if (this._isIntroPrepared)
            return;

        if (!animated || this._centerIsland.actor.x === targetX) {
            console.log(`[GnomeIsle:layout] snap x=${this._centerIsland.actor.x}→${targetX} animated=${animated}`);
            this._centerIsland.actor.set_position(targetX, 0);
            this._layoutMediaOrb(targetX, false);
            return;
        }

        console.log(`[GnomeIsle:layout] animate x=${this._centerIsland.actor.x}→${targetX} ` +
            `delay=${positionAnimParams?.delay ?? 0} duration=${positionAnimParams?.duration ?? 'default'}`);
        this._motionController.animateCenterPosition(this._centerIsland.actor, targetX, positionAnimParams ?? {});
        this._layoutMediaOrb(targetX, true, positionAnimParams);
    }

    _layoutMediaOrb(centerX, animated, positionAnimParams = null) {
        const orbActor = this._leftIsland.getMediaOrbActor();
        const orbWidth = this._leftIsland.getMediaOrbWidth();
        const minX = this._leftIsland.getWidth() + MEDIA_ORB_CENTER_GAP;
        const targetX = orbWidth > 0
            ? Math.max(minX, centerX - orbWidth - MEDIA_ORB_CENTER_GAP)
            : Math.max(0, centerX - MEDIA_ORB_CENTER_GAP);

        if (!animated || orbActor.x === targetX) {
            orbActor.set_position(targetX, 0);
            return;
        }

        this._motionController.animateCenterPosition(orbActor, targetX, positionAnimParams ?? {});
    }
}
