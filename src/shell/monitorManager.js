import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export class MonitorManager {
    constructor(onChange) {
        this._onChange = onChange;
        this._signals = [];
    }

    enable() {
        this._signals.push(
            Main.layoutManager.connect('monitors-changed', () => {
                this._onChange(this.getPrimaryMonitor());
            })
        );

        this._onChange(this.getPrimaryMonitor());
    }

    disable() {
        for (const signalId of this._signals)
            Main.layoutManager.disconnect(signalId);

        this._signals = [];
    }

    getPrimaryMonitor() {
        return Main.layoutManager.primaryMonitor;
    }
}
