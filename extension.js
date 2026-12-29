import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {layoutManager} from 'resource:///org/gnome/shell/ui/main.js';

import {loadRegisteredAppIds} from './config.js';
import {WindowController} from './controller.js';
import {PanelPresentation} from './panel.js';

export default class BorderlessFullscreenExtension extends Extension {
    #controller = null;

    enable() {
        if (!Meta.is_wayland_compositor())
            return;

        const registered = loadRegisteredAppIds();
        this.#controller = new WindowController({
            layout: layoutManager,
            display: global.display,
            stage: global.stage,
            panel: new PanelPresentation(layoutManager.panelBox, Shell.util_set_hidden_from_pick),
            meta: Meta,
            registered,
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
            this.#controller.start(global.get_window_actors());
        } catch (error) {
            this.disable();
            throw error;
        }
    }

    disable() {
        this.#controller?.stop();
        this.#controller = null;
    }
}
