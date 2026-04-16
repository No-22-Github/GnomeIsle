import Clutter from 'gi://Clutter';

import {easeActor} from './animations.js';
import {createCenterTransition} from './centerIslandTransitions.js';

const FAST = 140;
const BASE = 200;
const INTRO_OFFSET_Y = -10;
const CONTEXT_SPLIT_LOCK_CLASS = 'gnomeisle-context-split-lock';
const CONTEXT_SPLIT_GEOMETRY_TRANSITION = 'gnomeisle-center-context-geometry';
const CONTEXT_SPLIT_OPACITY_TRANSITION = 'gnomeisle-center-context-opacity';

export class IslandMotionController {
    animateCenterState(actors, currentState, targetState) {
        const transition = createCenterTransition({
            mode: targetState.mode,
            currentState,
            target: targetState,
        });

        if (transition.type === 'notification-split') {
            this._playNotificationSplit(actors, transition);
            return transition;
        }

        this._removeTransition(actors.context, CONTEXT_SPLIT_GEOMETRY_TRANSITION);
        this._removeTransition(actors.context, CONTEXT_SPLIT_OPACITY_TRANSITION);
        this._setContextSplitLock(actors.context, false);

        console.log(`[GnomeIsle:anim] standard/collapse rootW=${actors.root.width}→${transition.root.width} ` +
            `coreW=${actors.core.width}→${transition.core.width} ` +
            `ctxW=${actors.context.width}→${transition.context.width} ` +
            `ctxO=${actors.context.opacity}→${transition.context.opacity} ` +
            `setup=${!!transition.context.setup}`);

        if (transition.context.setup) {
            actors.root.remove_transition(transition.root.transition_name);
            actors.core.remove_transition(transition.core.transition_name);
            actors.context.remove_transition('gnomeisle-center-context');
            actors.context.set_position(transition.context.setup.x, actors.context.y);
            actors.context.width = transition.context.setup.width;
            actors.context.opacity = transition.context.setup.opacity;
        }

        easeActor(actors.root, transition.root);
        easeActor(actors.core, transition.core);
        easeActor(actors.context, transition.context);

        return transition;
    }

    _playNotificationSplit(actors, transition) {
        const {phase1, phase2} = transition;

        this._setContextSplitLock(actors.context, true);

        console.log(`[GnomeIsle:split] PRE-SETUP rootW=${actors.root.width} rootX=${actors.root.x} ` +
            `rootOpacity=${actors.root.opacity} coreW=${actors.core.width} coreH=${actors.core.height} ` +
            `coreOpacity=${actors.core.opacity} ctxW=${actors.context.width} ctxX=${actors.context.x} ` +
            `ctxOpacity=${actors.context.opacity}`);

        console.log(`[GnomeIsle:split] P1-SETUP-BEGIN`);
        this._removeTransition(actors.root, phase1.root.transition_name);
        this._removeTransition(actors.core, phase1.core.transition_name);
        this._removeTransition(actors.context, phase1.context.transition_name);
        console.log(`[GnomeIsle:split] P1-after-remove rootW=${actors.root.width} ` +
            `coreW=${actors.core.width} coreH=${actors.core.height} ` +
            `rootH=${actors.root.height}`);
        actors.context.set_position(phase1.context.x, actors.context.y);
        actors.context.width = phase1.context.width;
        actors.context.opacity = phase1.context.opacity;
        console.log(`[GnomeIsle:split] P1-SETUP-END`);

        easeActor(actors.root, phase1.root);
        easeActor(actors.context, phase1.context);
        easeActor(actors.core, {
            ...phase1.core,
            onComplete: () => {
                console.log(`[GnomeIsle:split] P2-SETUP rootW=${actors.root.width} ` +
                    `coreW=${actors.core.width} coreH=${actors.core.height} ` +
                    `ctxW=${actors.context.width} ctxOpacity=${actors.context.opacity} ` +
                    `rootH=${actors.root.height} → rootW=${phase2.root.width} ` +
                    `coreW=${phase2.core.width} ctxW=${phase2.context.width}`);

                this._removeTransition(actors.context, phase2.context.transition_name);
                this._removeTransition(actors.context, CONTEXT_SPLIT_GEOMETRY_TRANSITION);
                this._removeTransition(actors.context, CONTEXT_SPLIT_OPACITY_TRANSITION);
                easeActor(actors.root, phase2.root);
                easeActor(actors.core, phase2.core);
                easeActor(actors.context, {
                    x: phase2.context.x,
                    width: phase2.context.width,
                    duration: phase2.context.duration,
                    delay: phase2.context.delay,
                    mode: phase2.context.mode,
                    transition_name: CONTEXT_SPLIT_GEOMETRY_TRANSITION,
                });
                easeActor(actors.context, {
                    opacity: phase2.context.opacity,
                    duration: phase2.context.duration,
                    delay: phase2.context.delay,
                    mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                    transition_name: CONTEXT_SPLIT_OPACITY_TRANSITION,
                    onComplete: () => this._setContextSplitLock(actors.context, false),
                });
            },
        });
    }

    prepareIntro(actors, geometry) {
        const centerX = Math.max(0, Math.floor((geometry.containerWidth - geometry.centerWidth) / 2));
        const mediaOrbX = this._getMediaOrbTargetX(geometry, centerX);
        const rightX = Math.max(0, geometry.containerWidth - geometry.rightWidth);

        actors.center.remove_all_transitions();
        actors.left.remove_all_transitions();
        actors.mediaOrb?.remove_all_transitions();
        actors.right.remove_all_transitions();

        actors.left.set_position(0, INTRO_OFFSET_Y);
        actors.left.opacity = 0;

        actors.center.set_position(centerX, INTRO_OFFSET_Y);
        actors.center.opacity = 0;

        if (actors.mediaOrb) {
            actors.mediaOrb.set_position(mediaOrbX, INTRO_OFFSET_Y);
            actors.mediaOrb.opacity = geometry.mediaOrbWidth > 0 ? 0 : actors.mediaOrb.opacity;
        }

        actors.right.set_position(rightX, INTRO_OFFSET_Y);
        actors.right.opacity = 0;
    }

    playIntro(actors, geometry) {
        const centerX = Math.max(0, Math.floor((geometry.containerWidth - geometry.centerWidth) / 2));
        const mediaOrbX = this._getMediaOrbTargetX(geometry, centerX);
        const rightX = Math.max(0, geometry.containerWidth - geometry.rightWidth);

        easeActor(actors.center, {
            x: centerX,
            y: 0,
            opacity: 255,
            duration: BASE,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            transition_name: 'gnomeisle-intro-center',
        });

        easeActor(actors.left, {
            x: 0,
            y: 0,
            opacity: 255,
            duration: BASE,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            transition_name: 'gnomeisle-intro-left',
        });

        if (actors.mediaOrb && geometry.mediaOrbWidth > 0) {
            easeActor(actors.mediaOrb, {
                x: mediaOrbX,
                y: 0,
                opacity: 255,
                duration: BASE,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                transition_name: 'gnomeisle-intro-media-orb',
            });
        }

        easeActor(actors.right, {
            x: rightX,
            y: 0,
            opacity: 255,
            duration: BASE,
            delay: 40,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            transition_name: 'gnomeisle-intro-right',
        });
    }

    animateCenterPosition(actor, targetX, params = {}) {
        easeActor(actor, {
            x: targetX,
            duration: params.duration ?? FAST,
            delay: params.delay ?? 0,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            transition_name: 'gnomeisle-center-position',
        });
    }

    _removeTransition(actor, transitionName) {
        if (transitionName)
            actor.remove_transition(transitionName);
    }

    _getMediaOrbTargetX(geometry, centerX) {
        if (!geometry.mediaOrbWidth)
            return Math.max(0, centerX - (geometry.mediaOrbGap ?? 0));

        const minX = (geometry.leftWidth ?? 0) + (geometry.mediaOrbGap ?? 0);
        return Math.max(minX, centerX - geometry.mediaOrbWidth - (geometry.mediaOrbGap ?? 0));
    }

    _setContextSplitLock(actor, active) {
        if (active)
            actor.add_style_class_name(CONTEXT_SPLIT_LOCK_CLASS);
        else
            actor.remove_style_class_name(CONTEXT_SPLIT_LOCK_CLASS);
    }
}
