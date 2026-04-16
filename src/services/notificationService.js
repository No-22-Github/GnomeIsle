import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const DISPLAY_TIMEOUT_MS = 4000;

export class NotificationService {
    constructor() {
        this._subscribers = new Set();
        this._sourceSignals = new Map();
        this._traySignals = [];
        this._timeoutId = null;
        this._state = this._createEmptyState();
    }

    start() {
        if (this._traySignals.length > 0)
            return;

        this._traySignals.push(
            Main.messageTray.connect('source-added', (_tray, source) => this._trackSource(source)),
            Main.messageTray.connect('source-removed', (_tray, source) => this._untrackSource(source))
        );

        for (const source of Main.messageTray.getSources())
            this._trackSource(source);
    }

    stop() {
        for (const signalId of this._traySignals)
            Main.messageTray.disconnect(signalId);

        this._traySignals = [];

        for (const [source, signalIds] of this._sourceSignals.entries()) {
            this._disconnectSignals(source, signalIds);
        }

        this._sourceSignals.clear();

        if (this._timeoutId !== null) {
            GLib.Source.remove(this._timeoutId);
            this._timeoutId = null;
        }

        this._state = this._createEmptyState();
        this._emit();
    }

    subscribe(callback) {
        this._subscribers.add(callback);
        callback(this._state);

        return () => {
            this._subscribers.delete(callback);
        };
    }

    getState() {
        return this._state;
    }

    _trackSource(source) {
        if (this._sourceSignals.has(source))
            return;

        const signalIds = [
            source.connect('notification-added', (_source, notification) => {
                this._showNotification(notification);
            }),
            source.connect('notification-removed', (_source, notification) => {
                if (this._state.notification === notification)
                    this._clearState();
            }),
            source.connect('destroy', () => {
                this._untrackSource(source);
            }),
        ];

        this._sourceSignals.set(source, signalIds);
    }

    _untrackSource(source) {
        const signalIds = this._sourceSignals.get(source);

        if (!signalIds)
            return;

        this._disconnectSignals(source, signalIds);

        this._sourceSignals.delete(source);

        if (this._state.source === source)
            this._clearState();
    }

    _showNotification(notification) {
        const title = this._buildTitle(notification);
        const body = this._buildBody(notification);
        const summary = this._buildSummary(title, body);

        if (!summary)
            return;

        notification.acknowledged = true;

        this._state = {
            visible: true,
            source: notification.source ?? null,
            notification,
            sourceLabel: this._buildSourceLabel(notification),
            title,
            body,
            summary,
        };
        this._emit();
        this._scheduleClear();
    }

    _buildSourceLabel(notification) {
        const sourceTitle = `${notification.source?.title ?? ''}`.trim();
        return sourceTitle || '通知';
    }

    _buildTitle(notification) {
        const title = `${notification.title ?? ''}`.trim();

        if (title)
            return title;

        const body = `${notification.body ?? ''}`.trim();
        return body || '新通知';
    }

    _buildBody(notification) {
        const title = `${notification.title ?? ''}`.trim();
        const body = `${notification.body ?? ''}`.trim();

        if (!title || !body || body === title)
            return '';

        return body;
    }

    _buildSummary(title, body) {
        const parts = [title, body].filter(Boolean);

        return parts.join(' · ');
    }

    _scheduleClear() {
        if (this._timeoutId !== null) {
            GLib.Source.remove(this._timeoutId);
            this._timeoutId = null;
        }

        this._timeoutId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            DISPLAY_TIMEOUT_MS,
            () => {
                this._timeoutId = null;
                this._clearState();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _clearState() {
        if (!this._state.visible)
            return;

        if (this._timeoutId !== null) {
            GLib.Source.remove(this._timeoutId);
            this._timeoutId = null;
        }

        this._state = this._createEmptyState();
        this._emit();
    }

    _emit() {
        for (const callback of this._subscribers)
            callback(this._state);
    }

    _disconnectSignals(source, signalIds) {
        for (const signalId of signalIds) {
            try {
                source.disconnect(signalId);
            } catch (_error) {
            }
        }
    }

    _createEmptyState() {
        return {
            visible: false,
            source: null,
            notification: null,
            sourceLabel: '',
            title: '',
            body: '',
            summary: '',
        };
    }
}
