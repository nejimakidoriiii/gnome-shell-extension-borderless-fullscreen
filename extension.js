import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {layoutManager, overview, wm} from 'resource:///org/gnome/shell/ui/main.js';

import {loadConfig} from './config.js';
import {WindowController} from './controller.js';
import {PanelPresentation} from './panel.js';
import {DedicatedSession} from './session.js';
import {WindowLists} from './window-lists.js';

const RESTRICTED_OPERATIONS = ['maximize', 'unmaximize', 'toggle-maximized',
    'toggle-tiled-left', 'toggle-tiled-right'];

export default class BorderlessFullscreenExtension extends Extension {
    #controller = null;
    #session = new DedicatedSession();
    #action = Meta.KeyBindingAction.NONE;
    #keySignal = 0;
    #restrictedOperations = new Set();
    #windowLists = null;

    enable() {
        if (!Meta.is_wayland_compositor())
            return;

        const config = loadConfig();
        if (config) {
            this.#action = global.display.grab_accelerator(config.shortcut, Meta.KeyBindingFlags.NONE);
            if (this.#action === Meta.KeyBindingAction.NONE)
                console.warn('Borderless Fullscreen: shortcut unavailable or invalid');
        }
        this.#windowLists = new WindowLists(this.#session);
        this.#controller = new WindowController({
            layout: layoutManager,
            display: global.display,
            stage: global.stage,
            overview,
            panel: new PanelPresentation(layoutManager.panelBox, Shell.util_set_hidden_from_pick),
            session: this.#session,
            config: this.#action !== Meta.KeyBindingAction.NONE ? config : null,
            restrictKeys: restricted => this.#restrictKeys(restricted),
            windowLists: this.#windowLists,
            keepPainting(window) {
                const source = window.get_compositor_private();
                if (!source)
                    throw new Error('Shown window has no compositor actor');
                const clone = new Clutter.Clone({source, opacity: 0, reactive: false, width: 1, height: 1});
                global.stage.add_child(clone);
                return () => {
                    GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                        clone.destroy();
                        return GLib.SOURCE_REMOVE;
                    });
                };
            },
        });
        try {
            this.#windowLists.start();
            this.#controller.start(global.get_window_actors());
            if (this.#action !== Meta.KeyBindingAction.NONE) {
                wm.allowKeybinding(Meta.external_binding_name_for_action(this.#action), Shell.ActionMode.NORMAL);
                this.#keySignal = global.display.connect('accelerator-activated', (_display, action, _device, time) => {
                    if (action === this.#action)
                        this.#controller.press(time);
                });
            }
        } catch (error) {
            this.disable();
            throw error;
        }
    }

    disable() {
        if (this.#keySignal) {
            global.display.disconnect(this.#keySignal);
            this.#keySignal = 0;
        }
        if (this.#action !== Meta.KeyBindingAction.NONE) {
            const name = Meta.external_binding_name_for_action(this.#action);
            wm.allowKeybinding(name, Shell.ActionMode.NONE);
            global.display.ungrab_accelerator(this.#action);
            this.#action = Meta.KeyBindingAction.NONE;
        }
        try {
            this.#controller?.stop();
        } finally {
            this.#controller = null;
            this.#windowLists?.stop();
            this.#windowLists = null;
        }
    }

    #restrictKeys(restricted) {
        for (const operation of RESTRICTED_OPERATIONS) {
            if (this.#restrictedOperations.has(operation) === restricted)
                continue;
            if (!Meta.keybindings_set_custom_handler(operation, restricted ? () => {} : null)) {
                if (restricted)
                    this.#restrictKeys(false);
                throw new Error(`Borderless Fullscreen: unknown keybinding ${operation}`);
            }
            if (restricted)
                this.#restrictedOperations.add(operation);
            else
                this.#restrictedOperations.delete(operation);
        }
    }
}
