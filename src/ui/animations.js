export function easeActor(actor, params) {
    const {transition_name: transitionName, onComplete, ...easeParams} = params;

    if (transitionName)
        actor.remove_transition(transitionName);

    actor.ease({
        ...easeParams,
        transition_name: transitionName,
        onComplete,
    });
}

/**
 * Play groups of animations sequentially.
 * Within each group, animations run in parallel.
 * The last animation in a group triggers the next group via onComplete.
 *
 * @param {Array<{
 *   setup?: () => void,
 *   anims: Array<{actor: Clutter.Actor, params: object}>
 * }>} groups
 */
export function playSequence(groups) {
    _playGroup(groups, 0);
}

function _playGroup(groups, index) {
    if (index >= groups.length)
        return;

    const {setup, anims} = groups[index];
    setup?.();

    const triggerIdx = anims.length - 1;
    anims.forEach((anim, i) => {
        const params = i === triggerIdx
            ? {...anim.params, onComplete: () => _playGroup(groups, index + 1)}
            : anim.params;
        easeActor(anim.actor, params);
    });
}
