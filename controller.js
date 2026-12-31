import GLib from 'gi://GLib';

import {DisplayTargets} from './monitors.js';
import {hasPlacement, requestPlacement, restoreNormalState} from './placement.js';

const WINDOW_WARNING_SECONDS = 5;

export class WindowController {
    #layout;
    #display;
    #stage;
    #overview;
    #panel;
    #session;
    #config;
    #keepPainting;
    #targets;
    #signals = [];
    #pendingWindows = new Map();
    #windowSignals = [];
    #warning = 0;
    #running = false;
    #keyRestoring = false;
    #pendingFocus = false;
    #monitorSignal = 0;
    #pendingPlacement = null;
    #restore = 0;
    #workspaceStick = false;
    #restrictKeys;
    #windowLists;

    constructor({layout, display, stage, overview, panel, session, config, keepPainting, restrictKeys, windowLists}) {
        this.#layout = layout;
        this.#display = display;
        this.#stage = stage;
        this.#overview = overview;
        this.#panel = panel;
        this.#session = session;
        this.#config = config;
        this.#keepPainting = keepPainting;
        this.#restrictKeys = restrictKeys;
        this.#windowLists = windowLists;
        this.#targets = new DisplayTargets(layout);
    }

    start(actors) {
        this.#running = true;
        this.#refreshDisplays();
        this.#connect(this.#layout, 'monitors-changed', () => this.#refreshDisplays());
        this.#connect(this.#display, 'window-created', (_display, window) => this.#watch(window));
        this.#connect(this.#display, 'notify::focus-window', () => this.#updatePanel());
        this.#connect(this.#stage, 'notify::key-focus', () => this.#updatePanel());
        this.#connect(this.#stage, 'notify::is-grabbed', () => this.#updatePanel());
        this.#connect(this.#display, 'grab-op-begin', (_display, window) => {
            if (window === this.#session.window)
                this.#releasePlacement();
        });
        for (const signal of ['showing', 'hidden'])
            this.#connect(this.#overview, signal, () => this.#updatePanel());
        const window = this.#session.window;
        if (window) {
            if (this.#session.presented)
                this.#session.setTarget(this.#targets.atIndex(window.get_monitor()));
            this.#attach(window);
            if (!this.#session.presented) {
                if (window.get_compositor_private()?.mapped)
                    this.#present(window);
                else
                    this.#watch(window);
            }
        } else if (this.#session.occupied) {
            this.#scheduleWarning();
            for (const actor of actors) {
                if (actor.meta_window && this.#consider(actor.meta_window, true))
                    break;
            }
        }
    }

    stop() {
        this.#running = false;
        this.#restrictKeys(false);
        this.#clearWarning();
        const window = this.#session.window;
        if (window) {
            this.#session.setExcluded(window, false);
            if (this.#workspaceStick)
                window.unstick();
        }
        this.#detach();
        this.#disconnect(this.#signals);
        for (const candidate of this.#pendingWindows.keys())
            this.#unwatch(candidate);
        this.#panel.setSuppressed(false);
        if (window)
            this.#windowLists.refresh(window, false);
    }

    press(timestamp) {
        if (!this.#config)
            return;
        const window = this.#session.window;
        if (!window) {
            if (!this.#session.occupied) {
                this.#session.start(this.#config, this.#targets.atPointer());
                if (this.#session.occupied)
                    this.#scheduleWarning();
            }
            return;
        }
        if (!this.#session.presented)
            return;
        if (!window.minimized && this.#inputWindow() === window) {
            this.#session.minimize(window);
            return;
        }
        const target = window.minimized ? this.#targets.atPointer() : this.#targets.atIndex(window.get_monitor());
        const destination = this.#targets.resolve(target);
        if (!destination)
            return;
        this.#cancelRestore();
        this.#keyRestoring = window.minimized;
        try {
            if (this.#keyRestoring)
                window.unminimize();
            this.#place(window, destination);
            window.activate(timestamp);
        } finally {
            this.#keyRestoring = false;
        }
    }

    #connect(owner, signal, callback) {
        this.#signals.push([owner, owner.connect(signal, callback)]);
    }

    #disconnect(signals) {
        for (const [owner, id] of signals.splice(0))
            owner.disconnect(id);
    }

    #watch(window) {
        if (!this.#session.occupied || (this.#session.window && this.#session.window !== window))
            return;
        let shown = false;
        this.#pendingWindows.set(window, [
            window.connect('shown', () => {
                shown = true;
                this.#consider(window, shown);
            }),
            window.connect('notify::wm-class', () => this.#consider(window, shown)),
            window.connect('unmanaged', () => this.#unwatch(window)),
        ]);
        this.#consider(window, shown);
    }

    #unwatch(window) {
        const ids = this.#pendingWindows.get(window);
        if (ids) {
            this.#pendingWindows.delete(window);
            for (const id of ids)
                window.disconnect(id);
        }
    }

    #consider(window, shown) {
        if (this.#session.window === window) {
            if (shown) {
                this.#unwatch(window);
                this.#present(window);
            }
            return true;
        }
        if (!this.#session.claim(window))
            return false;

        this.#clearWarning();
        for (const candidate of this.#pendingWindows.keys()) {
            if (candidate !== window || shown)
                this.#unwatch(candidate);
        }
        this.#attach(window);
        if (shown)
            this.#present(window);
        return true;
    }

    #present(window) {
        this.#session.markPresented();
        this.#pendingFocus = true;
        const destination = this.#targets.resolve(this.#session.target);
        this.#placeAndFocus(window, destination);
    }

    #attach(window) {
        const listen = (signal, callback) => this.#windowSignals.push([window, window.connect(signal, callback)]);
        listen('unmanaged', () => {
            this.#detach();
            this.#pendingFocus = false;
            this.#updatePanel();
        });
        listen('notify::on-all-workspaces', () => {
            if (this.#running)
                this.#keepOnActiveWorkspace(window);
        });
        listen('notify::minimized', () => {
            if (window.minimized) {
                this.#cancelRestore();
                this.#releasePlacement();
            } else if (!this.#keyRestoring) {
                this.#restore = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                    this.#restore = 0;
                    this.#place(window, this.#targets.atIndex(window.get_monitor()));
                    return GLib.SOURCE_REMOVE;
                });
            }
            this.#updatePanel();
        });
        for (const signal of ['notify::fullscreen', 'notify::maximized-horizontally', 'notify::maximized-vertically']) {
            listen(signal, () => {
                if (window.is_fullscreen() || window.get_maximized() !== 0)
                    this.#releasePlacement();
            });
        }
        for (const signal of ['position-changed', 'size-changed']) {
            listen(signal, () => {
                const pending = this.#pendingPlacement;
                if (pending?.normalizing && signal === 'size-changed')
                    this.#finishNormalization(window, pending);
                else if (pending && !pending.normalizing && hasPlacement(window, pending.monitor))
                    this.#releasePlacement();
                this.#updatePanel();
            });
        }
        this.#monitorSignal = this.#display.connect('window-entered-monitor', (_display, _index, entered) => {
            if (entered !== window)
                return;
            const monitors = this.#layout.monitors;
            GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                if (this.#running && this.#session.window === window && monitors === this.#layout.monitors &&
                    !this.#pendingPlacement && !this.#pendingFocus && !window.minimized) {
                    const target = this.#targets.atIndex(window.get_monitor());
                    if (target)
                        this.#session.setTarget(target);
                }
                return GLib.SOURCE_REMOVE;
            });
            this.#updatePanel();
        });
        this.#session.setExcluded(window, true);
        this.#windowLists.refresh(window, true);
        this.#keepOnActiveWorkspace(window);
        this.#updatePanel();
    }

    #detach() {
        this.#workspaceStick = false;
        this.#cancelRestore();
        this.#disconnect(this.#windowSignals);
        if (this.#monitorSignal) {
            this.#display.disconnect(this.#monitorSignal);
            this.#monitorSignal = 0;
        }
        this.#releasePlacement();
    }

    #cancelRestore() {
        if (this.#restore) {
            GLib.source_remove(this.#restore);
            this.#restore = 0;
        }
    }

    #keepOnActiveWorkspace(window) {
        if (!window.is_on_all_workspaces()) {
            this.#workspaceStick = true;
            window.stick();
        }
    }

    #placeAndFocus(window, destination) {
        this.#place(window, destination);
        if (destination && this.#pendingFocus && !window.minimized) {
            this.#pendingFocus = false;
            window.activate(this.#display.get_current_time_roundtrip());
        }
        this.#updatePanel();
    }

    #place(window, destination) {
        if (destination !== undefined)
            this.#session.setTarget(destination);
        this.#releasePlacement();
        if (!destination || hasPlacement(window, destination.monitor))
            return;
        const {monitor} = destination;
        const normalizing = window.is_fullscreen() || window.get_maximized() !== 0;
        const pending = {monitor, normalizing, source: 0, release: this.#keepPainting(window)};
        this.#pendingPlacement = pending;
        if (normalizing) {
            pending.source = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
                pending.source = 0;
                this.#finishNormalization(window, pending);
                return GLib.SOURCE_REMOVE;
            });
            restoreNormalState(window);
        } else {
            this.#requestPlacement(window, monitor);
        }
    }

    #finishNormalization(window, pending) {
        if (pending.source)
            GLib.source_remove(pending.source);
        pending.source = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            pending.source = 0;
            pending.normalizing = false;
            this.#requestPlacement(window, pending.monitor);
            return GLib.SOURCE_REMOVE;
        });
    }

    #requestPlacement(window, monitor) {
        if (!hasPlacement(window, monitor))
            requestPlacement(window, monitor);
        if (this.#pendingPlacement && hasPlacement(window, monitor))
            this.#releasePlacement();
    }

    #releasePlacement() {
        const pending = this.#pendingPlacement;
        this.#pendingPlacement = null;
        if (pending) {
            if (pending.source)
                GLib.source_remove(pending.source);
            pending.release();
        }
    }

    #refreshDisplays() {
        this.#targets.refresh(() => {
            if (!this.#running)
                return;
            const previous = this.#session.target;
            const destination = this.#targets.resolve(previous);
            const window = this.#session.window;
            const before = previous?.monitor;
            const after = destination?.monitor;
            const geometryChanged = !before || !after || before.x !== after.x || before.y !== after.y ||
                before.width !== after.width || before.height !== after.height ||
                before.geometry_scale !== after.geometry_scale;
            if (window && !window.minimized && (geometryChanged || this.#pendingFocus))
                this.#placeAndFocus(window, destination);
            else {
                if (destination !== undefined)
                    this.#session.setTarget(destination);
                this.#updatePanel();
            }
        });
    }

    #scheduleWarning() {
        this.#clearWarning();
        this.#warning = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, WINDOW_WARNING_SECONDS, () => {
            this.#warning = 0;
            if (this.#session.occupied && !this.#session.window)
                console.warn('Borderless Fullscreen: still waiting for the dedicated window');
            return GLib.SOURCE_REMOVE;
        });
    }

    #clearWarning() {
        if (this.#warning) {
            GLib.source_remove(this.#warning);
            this.#warning = 0;
        }
    }

    #inputWindow() {
        return this.#overview.visible || this.#stage.get_key_focus() || this.#stage.get_grab_actor()
            ? null : this.#display.focus_window;
    }

    #updatePanel() {
        const window = this.#session.window;
        const focused = this.#running && window !== null && !window.minimized && this.#inputWindow() === window;
        this.#restrictKeys(focused);
        this.#panel.setSuppressed(focused && window.get_monitor() === this.#layout.primaryIndex &&
            this.#layout.primaryIndex >= 0);
    }
}
