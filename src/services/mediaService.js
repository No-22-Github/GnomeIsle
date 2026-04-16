import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const DBUS_NAME = 'org.freedesktop.DBus';
const DBUS_PATH = '/org/freedesktop/DBus';
const DBUS_INTERFACE = 'org.freedesktop.DBus';
const MPRIS_PREFIX = 'org.mpris.MediaPlayer2.';
const PLAYER_OBJECT_PATH = '/org/mpris/MediaPlayer2';
const PLAYER_INTERFACE = 'org.mpris.MediaPlayer2.Player';
const ACTIVE_STATUSES = new Set(['Playing', 'Paused']);

export class MediaService {
    constructor() {
        this._subscribers = new Set();
        this._players = new Map();
        this._dbusSignalId = null;
        this._state = this._createEmptyState();
        this._lastActivePlayerName = null;
    }

    start() {
        if (this._dbusSignalId !== null)
            return;

        this._dbusSignalId = Gio.DBus.session.signal_subscribe(
            DBUS_NAME,
            DBUS_INTERFACE,
            'NameOwnerChanged',
            DBUS_PATH,
            null,
            Gio.DBusSignalFlags.NONE,
            (_connection, _senderName, _objectPath, _interfaceName, _signalName, parameters) => {
                const [name, oldOwner, newOwner] = parameters.deepUnpack();

                if (!name.startsWith(MPRIS_PREFIX))
                    return;

                if (newOwner && !oldOwner)
                    this._addPlayer(name);
                else if (oldOwner && !newOwner)
                    this._removePlayer(name);
            }
        );

        this._loadExistingPlayers();
    }

    stop() {
        if (this._dbusSignalId !== null) {
            Gio.DBus.session.signal_unsubscribe(this._dbusSignalId);
            this._dbusSignalId = null;
        }

        for (const player of this._players.values()) {
            if (player.signalId)
                player.proxy.disconnect(player.signalId);
        }

        this._players.clear();
        this._lastActivePlayerName = null;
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

    playPause() {
        return this._callActivePlayer('PlayPause');
    }

    next() {
        return this._callActivePlayer('Next');
    }

    previous() {
        return this._callActivePlayer('Previous');
    }

    _loadExistingPlayers() {
        try {
            const result = Gio.DBus.session.call_sync(
                DBUS_NAME,
                DBUS_PATH,
                DBUS_INTERFACE,
                'ListNames',
                null,
                new GLib.VariantType('(as)'),
                Gio.DBusCallFlags.NONE,
                -1,
                null
            );
            const [names] = result.deepUnpack();

            for (const name of names) {
                if (name.startsWith(MPRIS_PREFIX))
                    this._addPlayer(name);
            }
        } catch (error) {
            console.log(`[GnomeIsle] media list failed: ${error}`);
        }
    }

    _addPlayer(name) {
        if (this._players.has(name))
            return;

        try {
            const proxy = Gio.DBusProxy.new_for_bus_sync(
                Gio.BusType.SESSION,
                Gio.DBusProxyFlags.NONE,
                null,
                name,
                PLAYER_OBJECT_PATH,
                PLAYER_INTERFACE,
                null
            );

            const player = {
                name,
                proxy,
                signalId: proxy.connect('g-properties-changed', () => this._refreshState()),
            };

            this._players.set(name, player);
            this._refreshState();
        } catch (error) {
            console.log(`[GnomeIsle] media add failed for ${name}: ${error}`);
        }
    }

    _removePlayer(name) {
        const player = this._players.get(name);

        if (!player)
            return;

        if (player.signalId)
            player.proxy.disconnect(player.signalId);

        this._players.delete(name);

        if (this._lastActivePlayerName === name)
            this._lastActivePlayerName = null;

        this._refreshState();
    }

    _refreshState() {
        const players = [...this._players.values()]
            .map(player => this._readPlayerState(player))
            .filter(Boolean);

        const playing = players.find(player => player.isPlaying) ?? null;

        if (playing)
            this._lastActivePlayerName = playing.playerName;

        const preferred = playing ??
            players.find(player => player.playerName === this._lastActivePlayerName && player.sessionVisible) ??
            players.find(player => player.sessionVisible) ??
            null;

        this._state = preferred ?? this._createEmptyState();
        this._emit();
    }

    _readPlayerState(player) {
        const playbackStatus = this._readStringProperty(player.proxy, 'PlaybackStatus');
        const metadata = this._readMetadata(player.proxy);
        const title = metadata.title || metadata.artist || this._formatPlayerLabel(player.name);
        const subtitle = metadata.artist && metadata.title ? metadata.artist : '';
        const playerLabel = this._formatPlayerLabel(player.name);
        const canGoNext = this._readBoolProperty(player.proxy, 'CanGoNext');
        const canGoPrevious = this._readBoolProperty(player.proxy, 'CanGoPrevious');
        const canPause = this._readBoolProperty(player.proxy, 'CanPause');
        const canPlay = this._readBoolProperty(player.proxy, 'CanPlay');
        const isPlaying = playbackStatus === 'Playing';
        const sessionVisible = ACTIVE_STATUSES.has(playbackStatus);

        return {
            visible: isPlaying,
            sessionVisible,
            isPlaying,
            playbackStatus,
            title,
            subtitle,
            playerName: player.name,
            playerLabel,
            canGoNext,
            canGoPrevious,
            canPlayPause: canPause || canPlay,
        };
    }

    _readStringProperty(proxy, propertyName) {
        const value = proxy.get_cached_property(propertyName);
        return value ? value.unpack() : '';
    }

    _readBoolProperty(proxy, propertyName) {
        const value = proxy.get_cached_property(propertyName);
        return value ? Boolean(value.unpack()) : false;
    }

    _readMetadata(proxy) {
        const value = proxy.get_cached_property('Metadata');

        if (!value)
            return {title: '', artist: ''};

        const metadata = value.recursiveUnpack();
        const title = metadata['xesam:title'] ?? '';
        const artists = metadata['xesam:artist'] ?? [];
        const artist = Array.isArray(artists) ? artists.filter(Boolean).join(', ') : '';

        return {title, artist};
    }

    _callActivePlayer(methodName) {
        const player = this._players.get(this._state.playerName);

        if (!player)
            return false;

        try {
            player.proxy.call_sync(
                methodName,
                null,
                Gio.DBusCallFlags.NONE,
                -1,
                null
            );
            return true;
        } catch (error) {
            console.log(`[GnomeIsle] media control ${methodName} failed: ${error}`);
            return false;
        }
    }

    _formatPlayerLabel(name) {
        const rawName = name.startsWith(MPRIS_PREFIX) ? name.slice(MPRIS_PREFIX.length) : name;
        const normalized = rawName
            .split('.')
            .find(segment => segment && !segment.startsWith('instance'))
            ?? rawName;

        return normalized
            .split(/[-_]/)
            .filter(Boolean)
            .map(segment => segment.charAt(0).toUpperCase() + segment.slice(1))
            .join(' ');
    }

    _emit() {
        for (const callback of this._subscribers)
            callback(this._state);
    }

    _createEmptyState() {
        return {
            visible: false,
            sessionVisible: false,
            isPlaying: false,
            playbackStatus: '',
            title: '',
            subtitle: '',
            playerName: '',
            playerLabel: '',
            canGoNext: false,
            canGoPrevious: false,
            canPlayPause: false,
        };
    }
}
