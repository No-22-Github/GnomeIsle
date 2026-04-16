import Clutter from 'gi://Clutter';
import St from 'gi://St';

import {DEFAULT_LAYOUT_METRICS} from './layoutMetrics.js';

export class TopBackdrop {
    constructor(metrics = DEFAULT_LAYOUT_METRICS) {
        this._metrics = metrics;

        this.actor = new St.Widget({
            style_class: 'gnomeisle-shell gnomeisle-backdrop',
            reactive: false,
            x_expand: true,
            y_expand: false,
            layout_manager: new Clutter.BinLayout(),
            visible: true,
            style: `padding: 0 ${this._metrics.backdropHorizontalPadding}px;`,
        });
    }

    setAppearance(styles) {
        this.actor.style = styles.backdropStyle;
    }

    setContent(actor) {
        this.actor.add_child(actor);
    }

    setMonitor(monitor) {
        const x = monitor.x;
        const y = monitor.y;
        const width = monitor.width;

        this.actor.set_position(x, y);
        this.actor.set_size(width, this._metrics.backdropHeight);
    }

    destroy() {
        this.actor.remove_all_transitions();
        this.actor.destroy();
    }
}
