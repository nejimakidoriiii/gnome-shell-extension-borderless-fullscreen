import Gio from 'gi://Gio';
import Meta from 'gi://Meta';

import {matchesDedicatedWindow} from './selection.js';

export class DedicatedSession {
    #launch = null;
    #minimizing = false;
    #excluded = false;

    get occupied() { return this.#launch !== null; }
    get window() { return this.#launch?.window ?? null; }
    get target() { return this.#launch?.target ?? null; }
    get presented() { return this.#launch?.presented === true; }
    get excludedWindow() { return this.#excluded ? this.window : null; }

    setTarget(target) {
        if (this.#launch)
            this.#launch.target = target;
    }

    start({command, appId}, target) {
        if (this.occupied)
            return;
        const launch = {appId, target, window: null, ended: false, appeared: false, presented: false, client: null};
        this.#launch = launch;
        let child;
        let launcher;
        try {
            launcher = Gio.SubprocessLauncher.new(Gio.SubprocessFlags.NONE);
            launch.client = Meta.WaylandClient.new(global.context, launcher);
            child = launch.client.spawnv(global.display, command);
        } catch {
            this.#launch = null;
            console.warn('Borderless Fullscreen: unable to start the dedicated command');
            return;
        } finally {
            launcher?.close();
        }
        try {
            child.wait_async(null, (process, result) => {
                try {
                    process.wait_finish(result);
                } catch {
                    console.warn('Borderless Fullscreen: unable to confirm whether the dedicated process exited');
                    return;
                }
                launch.ended = true;
                if (!launch.appeared)
                    console.warn('Borderless Fullscreen: dedicated command exited without opening its window');
                this.#releaseEnded(launch);
            });
        } catch {
            console.warn('Borderless Fullscreen: unable to track the dedicated process');
        }
    }

    markPresented() {
        this.#launch.presented = true;
    }

    claim(window) {
        const launch = this.#launch;
        if (!launch || launch.ended || !launch.client || launch.appeared ||
            !matchesDedicatedWindow(window, launch.appId))
            return false;
        try {
            if (!launch.client.owns_window(window))
                return false;
        } catch {
            console.warn('Borderless Fullscreen: unable to confirm dedicated window ownership');
            return false;
        }

        launch.appeared = true;
        launch.window = window;
        const id = window.connect('unmanaged', () => {
            window.disconnect(id);
            launch.window = null;
            this.#excluded = false;
            this.#releaseEnded(launch);
        });
        return true;
    }

    setExcluded(window, excluded) {
        this.#excluded = excluded;
        this.#setListed(window, !excluded);
    }

    #setListed(window, listed) {
        const launch = this.#launch;
        if (!launch || launch.ended || launch.window !== window)
            return;
        const client = launch.client;
        if (listed)
            client.show_in_window_list(window);
        else
            client.hide_from_window_list(window);
    }

    minimize(window) {
        if (this.#minimizing)
            return;
        this.#minimizing = true;
        try {
            this.#setListed(window, true);
            window.minimize();
        } finally {
            this.#minimizing = false;
            if (this.#excluded)
                this.#setListed(window, false);
        }
    }

    #releaseEnded(launch) {
        if (this.#launch === launch && launch.ended && !launch.window)
            this.#launch = null;
    }
}
