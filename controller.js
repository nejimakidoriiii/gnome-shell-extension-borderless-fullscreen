import {hasPlacement, requestPlacement} from './placement.js';
import {isCandidate} from './selection.js';

export class WindowController {
    #layout;
    #display;
    #stage;
    #panel;
    #meta;
    #registered;
    #keepPainting;
    #signals = [];
    #windows = new Map();
    #unshown = new Map();
    #considered = new WeakSet();
    #running = false;

    constructor({layout, display, stage, panel, meta, registered, keepPainting}) {
        this.#layout = layout;
        this.#display = display;
        this.#stage = stage;
        this.#panel = panel;
        this.#meta = meta;
        this.#registered = registered;
        this.#keepPainting = keepPainting;
    }

    start(actors) {
        this.#running = true;
        this.#connect(this.#layout, 'monitors-changed', () => this.stop());
        this.#connect(this.#display, 'window-created', (_display, window) => this.#watchShown(window));
        this.#connect(this.#display, 'notify::focus-window', () => this.#updatePanel());
        this.#connect(this.#stage, 'notify::key-focus', () => this.#updatePanel());
        this.#connect(this.#stage, 'notify::is-grabbed', () => this.#updatePanel());
        this.#connect(this.#display, 'grab-op-begin', (_display, window) => {
            const entry = this.#windows.get(window);
            if (entry)
                entry.grabFrame = window.get_frame_rect();
        });
        this.#connect(this.#display, 'grab-op-end', (_display, window) => {
            const entry = this.#windows.get(window);
            if (!entry || !entry.grabFrame)
                return;
            const before = entry.grabFrame;
            const after = window.get_frame_rect();
            entry.grabFrame = null;
            if (after.x !== before.x || after.y !== before.y ||
                after.width !== before.width || after.height !== before.height)
                this.#exclude(entry);
            else
                this.#windowChanged(window, entry);
        });

        for (const actor of actors)
            this.#consider(actor.meta_window);
        this.#updatePanel();
    }

    stop() {
        this.#running = false;
        for (const [owner, id] of this.#signals.splice(0))
            owner.disconnect(id);
        for (const window of this.#unshown.keys())
            this.#unwatchShown(window);
        for (const [window, entry] of this.#windows)
            this.#forget(window, entry);
        this.#panel.setSuppressed(false);
    }

    #connect(owner, signal, callback) {
        this.#signals.push([owner, owner.connect(signal, callback)]);
    }

    #watchShown(window) {
        if (!this.#running || this.#considered.has(window) || this.#unshown.has(window))
            return;
        this.#unshown.set(window, [
            window.connect('shown', () => this.#consider(window)),
            window.connect('unmanaged', () => this.#unwatchShown(window)),
        ]);
    }

    #unwatchShown(window) {
        const signals = this.#unshown.get(window);
        if (!signals)
            return;
        this.#unshown.delete(window);
        for (const id of signals)
            window.disconnect(id);
    }

    #consider(window) {
        if (!this.#running || !window || this.#considered.has(window))
            return;
        const newlyShown = this.#unshown.has(window);
        this.#unwatchShown(window);
        this.#considered.add(window);
        const {primaryIndex, primaryMonitor} = this.#layout;
        if (!primaryMonitor || !isCandidate(this.#registered, window, primaryIndex, this.#meta))
            return;

        const entry = {
            state: 'requesting',
            monitor: primaryMonitor,
            grabFrame: null,
            signals: [],
            releasePainting: null,
        };
        this.#windows.set(window, entry);
        entry.signals.push(window.connect('unmanaged', () => {
            this.#forget(window, entry);
            this.#updatePanel();
        }));
        for (const signal of ['position-changed', 'size-changed', 'notify::maximized-horizontally',
            'notify::maximized-vertically', 'notify::fullscreen']) {
            entry.signals.push(window.connect(signal, () => this.#windowChanged(window, entry)));
        }

        try {
            if (newlyShown && window !== this.#display.focus_window && !hasPlacement(window, primaryMonitor))
                entry.releasePainting = this.#keepPainting(window);
            requestPlacement(window, primaryMonitor, this.#meta.MaximizeFlags.BOTH);
        } catch (error) {
            this.#forget(window, entry);
            throw error;
        }
        if (this.#windows.get(window) === entry) {
            entry.state = 'pending';
            this.#windowChanged(window, entry);
        }
    }

    #forget(window, entry) {
        this.#windows.delete(window);
        this.#releasePainting(entry);
        for (const id of entry.signals)
            window.disconnect(id);
    }

    #exclude(entry) {
        entry.state = 'excluded';
        this.#releasePainting(entry);
        this.#updatePanel();
    }

    #releasePainting(entry) {
        const release = entry.releasePainting;
        entry.releasePainting = null;
        release?.();
    }

    #windowChanged(window, entry) {
        if (entry.state === 'requesting' || entry.state === 'excluded')
            return;

        if (window.get_maximized() !== 0 || window.is_fullscreen()) {
            this.#exclude(entry);
        } else if (hasPlacement(window, entry.monitor)) {
            if (entry.state === 'pending' && !entry.grabFrame) {
                entry.state = 'controlled';
                this.#releasePainting(entry);
                this.#updatePanel();
            }
        } else if (entry.state === 'controlled') {
            this.#exclude(entry);
        }
    }

    #updatePanel() {
        const inputWindow = this.#stage.get_key_focus() === null &&
            this.#stage.get_grab_actor() === null ? this.#display.focus_window : null;
        this.#panel.setSuppressed(this.#running &&
            this.#windows.get(inputWindow)?.state === 'controlled');
    }
}
