export class PanelPresentation {
    #actor;
    #setHiddenFromPick;
    #previousOpacity = null;

    constructor(actor, setHiddenFromPick) {
        this.#actor = actor;
        this.#setHiddenFromPick = setHiddenFromPick;
    }

    setSuppressed(suppressed) {
        if (suppressed === (this.#previousOpacity !== null))
            return;

        const actor = this.#actor;
        if (suppressed) {
            this.#previousOpacity = actor.opacity;
            actor.opacity = 0;
        } else {
            if (actor.opacity === 0)
                actor.opacity = this.#previousOpacity;
            this.#previousOpacity = null;
        }
        this.#setHiddenFromPick(actor, suppressed);
    }
}
