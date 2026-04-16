export class IslandStateMachine {
    constructor() {
        this._centerMode = 'clock';
        this._clockLabel = '星期一 00:00';
        this._clockTimeLabel = '00:00';
        this._mediaPresentation = 'compact';
        this._mediaState = {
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
        this._notificationState = {
            visible: false,
            source: null,
            notification: null,
            sourceLabel: '',
            title: '',
            body: '',
            summary: '',
        };
    }

    getCenterMode() {
        return this._centerMode;
    }

    isMediaExpanded() {
        return this._mediaPresentation === 'expanded';
    }

    setClockLabel(label) {
        this._clockLabel = label;
        this._clockTimeLabel = label.slice(-5);
    }

    setMediaState(mediaState) {
        this._mediaState = mediaState;

        if (!mediaState.sessionVisible)
            this._mediaPresentation = 'compact';

        this._recomputeMode();
    }

    setNotificationState(notificationState) {
        this._notificationState = notificationState;
        this._recomputeMode();
    }

    peekMedia() {
        if (!this._mediaState.sessionVisible)
            return;

        this._mediaPresentation = 'peek';
        this._recomputeMode();
    }

    expandMedia() {
        if (!this._mediaState.sessionVisible)
            return;

        this._mediaPresentation = 'expanded';
        this._recomputeMode();
    }

    collapseMedia() {
        this._mediaPresentation = 'compact';
        this._recomputeMode();
    }

    toggleMediaExpanded() {
        if (!this._mediaState.sessionVisible)
            return false;

        if (this.isMediaExpanded())
            this.collapseMedia();
        else
            this.expandMedia();

        return this.isMediaExpanded();
    }

    getCenterState() {
        switch (this._centerMode) {
        case 'notification':
        {
            const contextLabel = this._notificationState.title || this._notificationState.summary || '新通知';
            const contextDetail = this._notificationState.body || '';

            return {
                mode: 'notification',
                coreLabel: this._notificationState.sourceLabel || '通知',
                contextVisible: true,
                contextLabel,
                contextDetail,
                contextMultiline: Boolean(contextDetail),
                actionable: true,
                controlsVisible: false,
                mediaCanGoPrevious: false,
                mediaCanPlayPause: false,
                mediaCanGoNext: false,
                mediaPlayPauseIcon: 'media-playback-start-symbolic',
            };
        }
        case 'media':
        {
            const isPeek = this._mediaPresentation === 'peek';
            const isExpanded = this._mediaPresentation === 'expanded';
            const contextDetail = isExpanded ? '' : (isPeek
                ? (this._mediaState.subtitle || this._mediaState.playerLabel)
                : '');

            return {
                mode: 'media',
                coreLabel: this._clockTimeLabel,
                contextVisible: true,
                contextLabel: this._mediaState.title || this._mediaState.playerLabel || 'Now Playing',
                contextDetail,
                contextMultiline: Boolean(contextDetail),
                actionable: true,
                controlsVisible: isExpanded,
                mediaCanGoPrevious: this._mediaState.canGoPrevious,
                mediaCanPlayPause: this._mediaState.canPlayPause,
                mediaCanGoNext: this._mediaState.canGoNext,
                mediaPlayPauseIcon: this._mediaState.isPlaying
                    ? 'media-playback-pause-symbolic'
                    : 'media-playback-start-symbolic',
            };
        }
        case 'clock':
        default:
            return {
                mode: 'clock',
                coreLabel: this._clockLabel,
                contextVisible: false,
                contextLabel: '',
                contextDetail: '',
                contextMultiline: false,
                actionable: true,
                controlsVisible: false,
                mediaCanGoPrevious: false,
                mediaCanPlayPause: false,
                mediaCanGoNext: false,
                mediaPlayPauseIcon: 'media-playback-start-symbolic',
            };
        }
    }

    _recomputeMode() {
        if (this._notificationState.visible)
            this._centerMode = 'notification';
        else if (this._mediaState.visible ||
            (this._mediaState.sessionVisible && this._mediaPresentation !== 'compact'))
            this._centerMode = 'media';
        else
            this._centerMode = 'clock';
    }
}
