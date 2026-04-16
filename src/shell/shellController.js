import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import GLib from 'gi://GLib';

import {IslandContainer} from '../layout/islandContainer.js';
import {DEFAULT_LAYOUT_METRICS} from '../layout/layoutMetrics.js';
import {TopBackdrop} from '../layout/topBackdrop.js';
import {ClockService} from '../services/clockService.js';
import {MediaService} from '../services/mediaService.js';
import {NotificationService} from '../services/notificationService.js';
import {buildAppearanceStyles, readAppearanceSettings} from '../settings/appearance.js';
import {IslandStateMachine} from '../state/islandStateMachine.js';
import {MonitorManager} from './monitorManager.js';
import {OverviewHotCorner} from './overviewHotCorner.js';
import {PanelVisibilityController} from './panelVisibility.js';

const MEDIA_PEEK_DURATION_MS = 2600;
const MEDIA_PAUSED_LINGER_MS = 10000;
const MEDIA_EXPANDED_IDLE_MS = 2200;
const MEDIA_SWITCH_HOLD_MS = 2400;

export class ShellController {
    constructor(extension) {
        this._extension = extension;
        this._settings = this._extension.getSettings();
        this._panelVisibility = new PanelVisibilityController();
        this._monitorManager = new MonitorManager(monitor => this._syncLayout(monitor));
        this._clockService = new ClockService();
        this._mediaService = new MediaService();
        this._notificationService = new NotificationService();
        this._stateMachine = new IslandStateMachine();
        this._layoutMetrics = DEFAULT_LAYOUT_METRICS;
        this._overviewHotCorner = new OverviewHotCorner();
        this._backdrop = null;
        this._container = null;
        this._unsubscribeClock = null;
        this._unsubscribeMedia = null;
        this._unsubscribeNotification = null;
        this._introTimeoutId = null;
        this._introScheduled = false;
        this._mediaPeekTimeoutId = null;
        this._mediaExpandedTimeoutId = null;
        this._mediaSwitchHoldTimeoutId = null;
        this._mediaSwitchHoldState = null;
        this._bannerBlockedByExtension = false;
        this._nativeLeftIndicatorsActor = null;
        this._nativeLeftIndicatorsParent = null;
        this._nativeLeftIndicatorsNextSibling = null;
        this._nativeCenterMenuActor = null;
        this._nativeCenterMenuParent = null;
        this._nativeCenterMenuNextSibling = null;
        this._nativeCenterMenuReactive = null;
        this._nativeCenterMenuCanFocus = null;
        this._nativeCenterMenuInputStates = [];
        this._nativeRightIndicatorsActor = null;
        this._nativeRightIndicatorsParent = null;
        this._nativeRightIndicatorsNextSibling = null;
        this._nativeRightIndicatorsSignalIds = [];
        this._appearanceChangedId = null;
        this._enabled = false;
    }

    enable() {
        if (this._enabled)
            return;

        try {
            this._panelVisibility.hide();

            this._backdrop = new TopBackdrop(this._layoutMetrics);
            this._container = new IslandContainer({
                metrics: this._layoutMetrics,
                onCenterIslandActivate: () => this._activateCenterIsland(),
                onCenterCoreActivate: () => this._activateCenterCore(),
                onCenterContextActivate: () => this._activateCenterContext(),
                onLeftMediaOrbActivate: () => this._toggleMediaPlayPause(),
                onCenterMediaPrevious: () => this._previousMediaTrack(),
                onCenterMediaPlayPause: () => this._toggleMediaPlayPause(),
                onCenterMediaNext: () => this._nextMediaTrack(),
            });
            this._backdrop.setContent(this._container.actor);
            this._applyAppearance();

            Main.layoutManager.addChrome(this._backdrop.actor, {
                affectsStruts: true,
                trackFullscreen: true,
            });
            Main.layoutManager.addChrome(this._overviewHotCorner.actor, {
                trackFullscreen: true,
            });
            for (const ripple of this._overviewHotCorner.getRippleActors()) {
                Main.layoutManager.addChrome(ripple, {
                    trackFullscreen: true,
                });
                Main.uiGroup.set_child_above_sibling(ripple, null);
            }

            if (Main.layoutManager.panelBox?.get_parent())
                Main.uiGroup.set_child_above_sibling(this._backdrop.actor, Main.layoutManager.panelBox);

            Main.uiGroup.set_child_above_sibling(this._overviewHotCorner.actor, null);

            this._attachNativeLeftIndicators();
            this._attachNativeCenterMenuAnchor();
            this._attachNativeRightIndicators();
            this._bindServices();
            this._bindSettings();
            this._clockService.start();
            this._mediaService.start();
            this._notificationService.start();
            this._monitorManager.enable();
            this._enabled = true;
            this._log('enabled');
        } catch (error) {
            this._log(`enable failed: ${error}`);
            this._rollbackEnable();
            throw error;
        }
    }

    disable() {
        if (!this._enabled && !this._backdrop && !this._container) {
            this._panelVisibility.restore();
            return;
        }

        this._teardown();
        this._log('disabled');
    }

    _syncLayout(monitor) {
        if (!monitor || !this._backdrop || !this._container)
            return;

        this._backdrop.setMonitor(monitor);
        this._overviewHotCorner.setMonitor(monitor);
        this._container.setWidth(monitor.width - 20);
        this._renderCenterState();
        this._scheduleIntro();

        this._log(`layout synced monitor=${monitor.index ?? 'primary'} geometry=${monitor.x},${monitor.y} ${monitor.width}x${monitor.height}`);
        this._log(`backdrop=${this._describeActor(this._backdrop.actor)} container=${this._describeActor(this._container.actor)}`);
    }

    _describeActor(actor) {
        return `${actor.x},${actor.y} ${actor.width}x${actor.height} visible=${actor.visible}`;
    }

    _log(message) {
        console.log(`[GnomeIsle] ${message}`);
    }

    _rollbackEnable() {
        this._teardown();
    }

    _destroyActor(actor) {
        if (!actor)
            return;

        actor.remove_all_transitions();

        try {
            Main.layoutManager.removeChrome(actor);
        } catch (_error) {
            const parent = actor.get_parent();

            if (parent)
                parent.remove_child(actor);
        }

        actor.destroy();
    }

    _bindServices() {
        this._unsubscribeClock?.();
        this._unsubscribeClock = this._clockService.subscribe(label => {
            this._stateMachine.setClockLabel(label);
            this._renderCenterState();
        });

        let previousMediaState = this._mediaService.getState();
        this._unsubscribeMedia?.();
        this._unsubscribeMedia = this._mediaService.subscribe(state => {
            if (this._shouldResolveMediaSwitchHold(state))
                this._clearMediaSwitchHold();

            const presentedState = this._getPresentedMediaState(state);
            const shouldPeek = this._shouldPeekMedia(previousMediaState, presentedState);
            previousMediaState = presentedState;

            this._container?.setLeftMediaState(presentedState);
            this._stateMachine.setMediaState(presentedState);

            if (!presentedState.sessionVisible) {
                this._cancelMediaPeekCollapse();
                this._cancelExpandedMediaIdleCollapse();
                this._cancelMediaSwitchHold();
            } else if (shouldPeek && !this._stateMachine.isMediaExpanded()) {
                this._stateMachine.peekMedia();
                this._scheduleMediaPeekCollapse(presentedState);
            }

            this._renderCenterState();
        });

        this._unsubscribeNotification?.();
        this._unsubscribeNotification = this._notificationService.subscribe(state => {
            this._syncNotificationBannerPolicy(state);
            this._stateMachine.setNotificationState(state);
            this._renderCenterState();
        });
    }

    _bindSettings() {
        this._unbindSettings();
        this._appearanceChangedId = this._settings.connect('changed', () => {
            this._applyAppearance();
        });
    }

    _unbindSettings() {
        if (!this._appearanceChangedId)
            return;

        this._settings.disconnect(this._appearanceChangedId);
        this._appearanceChangedId = null;
    }

    _applyAppearance() {
        const styles = buildAppearanceStyles(
            readAppearanceSettings(this._settings),
            this._layoutMetrics
        );

        this._backdrop?.setAppearance(styles);
        this._container?.setAppearance(styles);
    }

    _renderCenterState() {
        this._container?.setCenterState(this._stateMachine.getCenterState());
    }

    _activateCenterIsland() {
        this._activateCenterCore();
    }

    _activateCenterCore() {
        this._openNotificationCenter();
    }

    _activateCenterContext() {
        const notificationState = this._notificationService.getState();
        const notification = notificationState.notification;
        const mediaState = this._mediaService.getState();

        if (notificationState.visible && notification) {
            this._activateNotification(notification);

            return;
        }

        if (mediaState.sessionVisible) {
            this._stateMachine.toggleMediaExpanded();

            if (this._stateMachine.isMediaExpanded()) {
                this._cancelMediaPeekCollapse();
                this._scheduleExpandedMediaIdleCollapse();
            } else {
                this._cancelExpandedMediaIdleCollapse();
                this._scheduleMediaPeekCollapse(mediaState);
            }

            this._renderCenterState();

            return;
        }

        this._openNotificationCenter();
    }

    _toggleMediaPlayPause() {
        if (!this._mediaService.playPause())
            return;

        if (!this._stateMachine.isMediaExpanded()) {
            this._stateMachine.peekMedia();
            this._scheduleMediaPeekCollapse(this._mediaService.getState());
            this._renderCenterState();
        }
    }

    _previousMediaTrack() {
        if (!this._mediaService.previous())
            return;

        this._container?.animateCenterMediaSkip('previous');
        this._beginMediaSwitchHold();
        this._stateMachine.peekMedia();
        this._cancelExpandedMediaIdleCollapse();
        this._scheduleMediaPeekCollapse(this._getPresentedMediaState(this._mediaService.getState()));
        this._renderCenterState();
    }

    _nextMediaTrack() {
        if (!this._mediaService.next())
            return;

        this._container?.animateCenterMediaSkip('next');
        this._beginMediaSwitchHold();
        this._stateMachine.peekMedia();
        this._cancelExpandedMediaIdleCollapse();
        this._scheduleMediaPeekCollapse(this._getPresentedMediaState(this._mediaService.getState()));
        this._renderCenterState();
    }

    _openNotificationCenter() {
        const menu = Main.panel?.statusArea?.dateMenu?.menu ?? null;

        if (!menu) {
            this._log('notification center menu unavailable');
            return;
        }

        try {
            menu.open();
        } catch (openError) {
            this._log(`notification center open failed: ${openError}`);

            try {
                menu.toggle();
            } catch (toggleError) {
                this._log(`notification center toggle fallback failed: ${toggleError}`);
            }
        }
    }

    _syncNotificationBannerPolicy(notificationState) {
        if (notificationState.visible) {
            if (!Main.messageTray.bannerBlocked) {
                Main.messageTray.bannerBlocked = true;
                this._bannerBlockedByExtension = true;
            }

            return;
        }

        if (this._bannerBlockedByExtension) {
            Main.messageTray.bannerBlocked = false;
            this._bannerBlockedByExtension = false;
        }
    }

    _attachNativeRightIndicators() {
        const actor = this._resolveNativeRightIndicatorsActor();

        if (!actor || !this._container) {
            this._log('native right status box unavailable');
            return;
        }

        this._nativeRightIndicatorsParent = actor.get_parent() ?? null;
        this._nativeRightIndicatorsNextSibling = actor.get_next_sibling?.() ?? null;
        this._nativeRightIndicatorsActor = actor;

        if (this._nativeRightIndicatorsParent)
            this._nativeRightIndicatorsParent.remove_child(actor);

        this._container.setRightNativeIndicatorsActor(actor);
        this._watchNativeRightIndicators(actor);
        this._syncRightIslandPlacement();
        this._log('attached native right status box to right island');
    }

    _attachNativeLeftIndicators() {
        const actor = this._resolveNativeLeftIndicatorsActor();

        if (!actor || !this._container) {
            this._log('native left panel box unavailable');
            return;
        }

        this._nativeLeftIndicatorsParent = actor.get_parent() ?? null;
        this._nativeLeftIndicatorsNextSibling = actor.get_next_sibling?.() ?? null;
        this._nativeLeftIndicatorsActor = actor;

        if (this._nativeLeftIndicatorsParent)
            this._nativeLeftIndicatorsParent.remove_child(actor);

        this._container.setLeftNativeIndicatorsActor(actor);
        this._log('attached native left panel box to left island');
    }

    _attachNativeCenterMenuAnchor() {
        const actor = this._resolveNativeCenterMenuActor();

        if (!actor || !this._container) {
            this._log('native center menu anchor unavailable');
            return;
        }

        this._nativeCenterMenuParent = actor.get_parent() ?? null;
        this._nativeCenterMenuNextSibling = actor.get_next_sibling?.() ?? null;
        this._nativeCenterMenuReactive = actor.reactive;
        this._nativeCenterMenuCanFocus = actor.can_focus;
        this._nativeCenterMenuActor = actor;

        if (this._nativeCenterMenuParent)
            this._nativeCenterMenuParent.remove_child(actor);

        this._disableActorTreeInteractivity(actor);
        this._container.setCenterNativeMenuActor(actor);
        this._log('attached native center menu anchor to center island');
    }

    _restoreNativeRightIndicators() {
        const actor = this._nativeRightIndicatorsActor;

        if (!actor)
            return;

        this._container?.clearRightNativeIndicatorsActor();
        this._unwatchNativeRightIndicators();

        if (this._nativeRightIndicatorsParent) {
            if (this._nativeRightIndicatorsNextSibling &&
                this._nativeRightIndicatorsNextSibling.get_parent?.() === this._nativeRightIndicatorsParent) {
                this._nativeRightIndicatorsParent.insert_child_below(
                    actor,
                    this._nativeRightIndicatorsNextSibling
                );
            } else {
                this._nativeRightIndicatorsParent.add_child(actor);
            }
        }

        this._nativeRightIndicatorsActor = null;
        this._nativeRightIndicatorsParent = null;
        this._nativeRightIndicatorsNextSibling = null;
    }

    _restoreNativeLeftIndicators() {
        const actor = this._nativeLeftIndicatorsActor;

        if (!actor)
            return;

        this._container?.clearLeftNativeIndicatorsActor();

        if (this._nativeLeftIndicatorsParent) {
            if (this._nativeLeftIndicatorsNextSibling &&
                this._nativeLeftIndicatorsNextSibling.get_parent?.() === this._nativeLeftIndicatorsParent) {
                this._nativeLeftIndicatorsParent.insert_child_below(
                    actor,
                    this._nativeLeftIndicatorsNextSibling
                );
            } else {
                this._nativeLeftIndicatorsParent.add_child(actor);
            }
        }

        this._nativeLeftIndicatorsActor = null;
        this._nativeLeftIndicatorsParent = null;
        this._nativeLeftIndicatorsNextSibling = null;
    }

    _restoreNativeCenterMenuAnchor() {
        const actor = this._nativeCenterMenuActor;

        if (!actor)
            return;

        this._container?.clearCenterNativeMenuActor();

        if (this._nativeCenterMenuParent) {
            if (this._nativeCenterMenuNextSibling &&
                this._nativeCenterMenuNextSibling.get_parent?.() === this._nativeCenterMenuParent) {
                this._nativeCenterMenuParent.insert_child_below(
                    actor,
                    this._nativeCenterMenuNextSibling
                );
            } else {
                this._nativeCenterMenuParent.add_child(actor);
            }
        }

        this._restoreActorTreeInteractivity();
        actor.reactive = this._nativeCenterMenuReactive ?? actor.reactive;
        actor.can_focus = this._nativeCenterMenuCanFocus ?? actor.can_focus;
        this._nativeCenterMenuActor = null;
        this._nativeCenterMenuParent = null;
        this._nativeCenterMenuNextSibling = null;
        this._nativeCenterMenuReactive = null;
        this._nativeCenterMenuCanFocus = null;
    }

    _resolveNativeRightIndicatorsActor() {
        return Main.panel?._rightBox ?? null;
    }

    _resolveNativeLeftIndicatorsActor() {
        return Main.panel?._leftBox ?? null;
    }

    _resolveNativeCenterMenuActor() {
        return Main.panel?.statusArea?.dateMenu?.container ?? null;
    }

    _activateNotification(notification) {
        try {
            if (typeof notification.activate === 'function') {
                notification.activate();
                return;
            }
        } catch (error) {
            this._log(`notification activation failed: ${error}`);
        }

        try {
            if (typeof notification.source?.open === 'function')
                notification.source.open();
        } catch (error) {
            this._log(`notification source open fallback failed: ${error}`);
        }
    }

    _disableActorTreeInteractivity(actor) {
        this._nativeCenterMenuInputStates = [];
        this._walkActorTree(actor, currentActor => {
            const state = {actor: currentActor};

            if ('reactive' in currentActor) {
                state.reactive = currentActor.reactive;
                currentActor.reactive = false;
            }

            if ('can_focus' in currentActor) {
                state.canFocus = currentActor.can_focus;
                currentActor.can_focus = false;
            }

            if ('track_hover' in currentActor) {
                state.trackHover = currentActor.track_hover;
                currentActor.track_hover = false;
            }

            this._nativeCenterMenuInputStates.push(state);
        });
    }

    _restoreActorTreeInteractivity() {
        for (const state of this._nativeCenterMenuInputStates) {
            try {
                if (state.reactive !== undefined)
                    state.actor.reactive = state.reactive;

                if (state.canFocus !== undefined)
                    state.actor.can_focus = state.canFocus;

                if (state.trackHover !== undefined)
                    state.actor.track_hover = state.trackHover;
            } catch (_error) {
            }
        }

        this._nativeCenterMenuInputStates = [];
    }

    _walkActorTree(actor, callback) {
        if (!actor)
            return;

        callback(actor);

        for (const child of actor.get_children?.() ?? [])
            this._walkActorTree(child, callback);
    }

    _watchNativeRightIndicators(actor) {
        this._unwatchNativeRightIndicators();

        if (!actor)
            return;

        this._nativeRightIndicatorsSignalIds = [
            actor.connect('notify::width', () => this._syncRightIslandPlacement()),
            actor.connect('child-added', () => this._syncRightIslandPlacement()),
            actor.connect('child-removed', () => this._syncRightIslandPlacement()),
        ];
    }

    _unwatchNativeRightIndicators() {
        if (!this._nativeRightIndicatorsActor)
            return;

        for (const signalId of this._nativeRightIndicatorsSignalIds) {
            try {
                this._nativeRightIndicatorsActor.disconnect(signalId);
            } catch (_error) {
            }
        }

        this._nativeRightIndicatorsSignalIds = [];
    }

    _syncRightIslandPlacement() {
        const monitor = Main.layoutManager.primaryMonitor;

        if (!monitor || !this._container)
            return;

        this._container.setWidth(monitor.width - 20);
        this._renderCenterState();
    }

    _shouldPeekMedia(previousState, nextState) {
        if (!nextState.sessionVisible)
            return false;

        if (!previousState.sessionVisible)
            return true;

        return previousState.isPlaying !== nextState.isPlaying ||
            previousState.title !== nextState.title ||
            previousState.subtitle !== nextState.subtitle ||
            previousState.playerName !== nextState.playerName;
    }

    _getPresentedMediaState(state) {
        if (!this._mediaSwitchHoldState)
            return state;

        return {
            ...this._mediaSwitchHoldState,
            canGoNext: state.canGoNext,
            canGoPrevious: state.canGoPrevious,
            canPlayPause: state.canPlayPause,
        };
    }

    _beginMediaSwitchHold() {
        const state = this._mediaService.getState();

        if (!state.sessionVisible)
            return;

        this._mediaSwitchHoldState = {
            ...state,
            visible: true,
            sessionVisible: true,
        };
        this._cancelMediaPeekCollapse();
        this._scheduleMediaSwitchHoldTimeout();
    }

    _shouldResolveMediaSwitchHold(state) {
        if (!this._mediaSwitchHoldState)
            return false;

        return state.sessionVisible &&
            (state.playerName !== this._mediaSwitchHoldState.playerName ||
                state.title !== this._mediaSwitchHoldState.title ||
                state.subtitle !== this._mediaSwitchHoldState.subtitle ||
                state.playbackStatus !== this._mediaSwitchHoldState.playbackStatus);
    }

    _scheduleMediaSwitchHoldTimeout() {
        this._cancelMediaSwitchHold();
        this._mediaSwitchHoldTimeoutId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            MEDIA_SWITCH_HOLD_MS,
            () => {
                this._mediaSwitchHoldTimeoutId = null;
                this._mediaSwitchHoldState = null;

                const state = this._mediaService.getState();

                this._container?.setLeftMediaState(state);
                this._stateMachine.setMediaState(state);

                if (state.sessionVisible && !this._stateMachine.isMediaExpanded()) {
                    this._stateMachine.peekMedia();
                    this._scheduleMediaPeekCollapse(state);
                }

                this._renderCenterState();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _clearMediaSwitchHold() {
        this._cancelMediaSwitchHold();
        this._mediaSwitchHoldState = null;
    }

    _cancelMediaSwitchHold() {
        if (this._mediaSwitchHoldTimeoutId === null)
            return;

        GLib.Source.remove(this._mediaSwitchHoldTimeoutId);
        this._mediaSwitchHoldTimeoutId = null;
    }

    _scheduleMediaPeekCollapse(mediaState = this._mediaService.getState()) {
        if (this._stateMachine.isMediaExpanded())
            return;

        this._cancelMediaPeekCollapse();
        const lingerDuration = mediaState.sessionVisible && !mediaState.isPlaying
            ? MEDIA_PAUSED_LINGER_MS
            : MEDIA_PEEK_DURATION_MS;
        this._mediaPeekTimeoutId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            lingerDuration,
            () => {
                this._mediaPeekTimeoutId = null;
                this._stateMachine.collapseMedia();
                this._renderCenterState();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _cancelMediaPeekCollapse() {
        if (this._mediaPeekTimeoutId === null)
            return;

        GLib.Source.remove(this._mediaPeekTimeoutId);
        this._mediaPeekTimeoutId = null;
    }

    _scheduleExpandedMediaIdleCollapse() {
        this._cancelExpandedMediaIdleCollapse();
        this._mediaExpandedTimeoutId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            MEDIA_EXPANDED_IDLE_MS,
            () => {
                this._mediaExpandedTimeoutId = null;

                if (this._stateMachine.isMediaExpanded()) {
                    this._stateMachine.peekMedia();
                    this._scheduleMediaPeekCollapse(this._mediaService.getState());
                    this._renderCenterState();
                }

                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _cancelExpandedMediaIdleCollapse() {
        if (this._mediaExpandedTimeoutId === null)
            return;

        GLib.Source.remove(this._mediaExpandedTimeoutId);
        this._mediaExpandedTimeoutId = null;
    }

    _teardown() {
        if (this._introTimeoutId !== null) {
            GLib.Source.remove(this._introTimeoutId);
            this._introTimeoutId = null;
        }

        this._cancelMediaPeekCollapse();
        this._cancelExpandedMediaIdleCollapse();
        this._cancelMediaSwitchHold();
        this._mediaSwitchHoldState = null;

        this._introScheduled = false;
        this._monitorManager.disable();
        this._clockService.stop();
        this._mediaService.stop();
        this._notificationService.stop();
        this._unbindSettings();
        this._syncNotificationBannerPolicy({visible: false});
        this._unsubscribeClock?.();
        this._unsubscribeClock = null;
        this._unsubscribeMedia?.();
        this._unsubscribeMedia = null;
        this._unsubscribeNotification?.();
        this._unsubscribeNotification = null;
        this._restoreNativeCenterMenuAnchor();
        this._restoreNativeLeftIndicators();
        this._restoreNativeRightIndicators();

        this._container?.destroy();
        this._container = null;

        this._destroyActor(this._backdrop?.actor);
        this._backdrop = null;
        this._overviewHotCorner?.destroy();
        this._overviewHotCorner = new OverviewHotCorner();

        this._panelVisibility.restore();
        this._enabled = false;
    }

    _scheduleIntro() {
        if (this._introScheduled || !this._container)
            return;

        this._container.prepareIntro();
        this._introScheduled = true;
        this._introTimeoutId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            120,
            () => {
                this._introTimeoutId = null;
                this._container?.playIntro();
                return GLib.SOURCE_REMOVE;
            }
        );
    }
}
