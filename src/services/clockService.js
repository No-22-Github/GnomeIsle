import GLib from 'gi://GLib';

const WEEKDAYS = [
    '星期一',
    '星期二',
    '星期三',
    '星期四',
    '星期五',
    '星期六',
    '星期日',
];

export class ClockService {
    constructor() {
        this._subscribers = new Set();
        this._timeoutId = null;
        this._currentLabel = this._formatNow();
    }

    start() {
        if (this._timeoutId !== null)
            return;

        this._scheduleNextTick();
        this._emit();
    }

    stop() {
        if (this._timeoutId !== null) {
            GLib.Source.remove(this._timeoutId);
            this._timeoutId = null;
        }
    }

    subscribe(callback) {
        this._subscribers.add(callback);
        callback(this._currentLabel);

        return () => {
            this._subscribers.delete(callback);
        };
    }

    getCurrentLabel() {
        return this._currentLabel;
    }

    _update() {
        const nextLabel = this._formatNow();

        if (nextLabel !== this._currentLabel) {
            this._currentLabel = nextLabel;
            this._emit();
        }

        this._scheduleNextTick();
    }

    _scheduleNextTick() {
        if (this._timeoutId !== null) {
            GLib.Source.remove(this._timeoutId);
            this._timeoutId = null;
        }

        const now = GLib.DateTime.new_now_local();
        const seconds = now.get_second();
        const delaySeconds = Math.max(1, 60 - seconds);

        this._timeoutId = GLib.timeout_add_seconds(
            GLib.PRIORITY_DEFAULT,
            delaySeconds,
            () => {
                this._timeoutId = null;
                this._update();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _emit() {
        for (const callback of this._subscribers)
            callback(this._currentLabel);
    }

    _formatNow() {
        const now = GLib.DateTime.new_now_local();
        const weekday = WEEKDAYS[now.get_day_of_week() - 1] ?? '';
        const time = now.format('%H:%M');

        return `${weekday} ${time}`;
    }
}
