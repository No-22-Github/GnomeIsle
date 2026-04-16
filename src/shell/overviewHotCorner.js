import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const HOT_CORNER_SIZE = 6;
const HOT_CORNER_COOLDOWN_MS = 350;
const RIPPLE_ANIMATION_DURATION_MS = 830;
const RIPPLE_ANIMATION_DELAYS_MS = [0, 80, 160];
const RIPPLE_START_SCALES = [0.28, 0.18, 0.08];
const RIPPLE_FINAL_SCALES = [1.0, 1.38, 1.72];
const RIPPLE_START_OPACITIES = [0.5, 0.38, 0.26];
const RIPPLE_FINAL_OPACITY = 0;
const RIPPLE_BOX_SIZE = 52;

export class OverviewHotCorner {
    constructor(params = {}) {
        this._onTrigger = params.onTrigger ?? null;
        this._cooldownUntil = 0;
        this._ripples = [];

        this.actor = new St.Widget({
            name: 'gnomeisle-overview-hot-corner',
            reactive: true,
            can_focus: false,
            track_hover: true,
            width: HOT_CORNER_SIZE,
            height: HOT_CORNER_SIZE,
            opacity: 0,
            visible: true,
        });

        for (let i = 0; i < 3; i++) {
            const ripple = new St.Widget({
                style_class: 'gnomeisle-overview-ripple ripple-box',
                reactive: false,
                can_focus: false,
                track_hover: false,
                visible: false,
                opacity: 0,
                width: RIPPLE_BOX_SIZE,
                height: RIPPLE_BOX_SIZE,
            });
            ripple.set_pivot_point(0, 0);
            this._ripples.push(ripple);
        }

        this.actor.connect('enter-event', () => {
            this._triggerOverview();
            return Clutter.EVENT_PROPAGATE;
        });

        this.actor.connect('button-release-event', () => {
            this._triggerOverview();
            return Clutter.EVENT_STOP;
        });
    }

    setMonitor(monitor) {
        if (!monitor)
            return;

        this.actor.set_position(monitor.x, monitor.y);
        this.actor.set_size(HOT_CORNER_SIZE, HOT_CORNER_SIZE);

        for (const ripple of this._ripples)
            ripple.set_position(monitor.x, monitor.y);
    }

    getRippleActors() {
        return [...this._ripples];
    }

    destroy() {
        for (const ripple of this._ripples)
            this._destroyActor(ripple);

        this._ripples = [];
        this._destroyActor(this.actor);
    }

    _triggerOverview() {
        const now = GLib.get_monotonic_time() / 1000;

        if (now < this._cooldownUntil)
            return;

        if (!Main.sessionMode.hasOverview || Main.overview.visible || Main.overview.visibleTarget)
            return;

        try {
            this._playRipples();
            Main.overview.show();
            this._cooldownUntil = now + HOT_CORNER_COOLDOWN_MS;
            this._onTrigger?.();
        } catch (_error) {
        }
    }

    _playRipples() {
        this._ripples.forEach((ripple, index) => {
            ripple.remove_all_transitions();
            ripple.visible = true;
            ripple.opacity = Math.round(RIPPLE_START_OPACITIES[index] * 255);
            ripple.scale_x = RIPPLE_START_SCALES[index];
            ripple.scale_y = RIPPLE_START_SCALES[index];
            ripple.ease({
                opacity: Math.round(RIPPLE_FINAL_OPACITY * 255),
                scale_x: RIPPLE_FINAL_SCALES[index],
                scale_y: RIPPLE_FINAL_SCALES[index],
                delay: RIPPLE_ANIMATION_DELAYS_MS[index],
                duration: RIPPLE_ANIMATION_DURATION_MS,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                onComplete: () => {
                    ripple.visible = false;
                },
            });
        });
    }

    _destroyActor(actor) {
        if (!actor)
            return;

        actor.remove_all_transitions();

        try {
            Main.layoutManager.removeChrome(actor);
        } catch (_error) {
            const parent = actor.get_parent?.();

            if (parent)
                parent.remove_child(actor);
        }

        actor.destroy();
    }
}
