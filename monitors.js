import Gio from 'gi://Gio';

const displayConfig = 'org.gnome.Mutter.DisplayConfig';

export class DisplayTargets {
    #layout;
    #outputs = new Map();

    constructor(layout) {
        this.#layout = layout;
    }

    primary() {
        return this.atIndex(this.#layout.primaryIndex);
    }

    atIndex(index) {
        const monitor = this.#layout.monitors[index];
        if (!monitor)
            return null;
        return {outputs: this.#outputs, monitor};
    }

    atPointer() {
        const [x, y] = global.get_pointer();
        const monitor = this.#layout.monitors.find(m =>
            x >= m.x && x < m.x + m.width && y >= m.y && y < m.y + m.height);
        return monitor ? this.atIndex(monitor.index) : null;
    }

    resolve(target) {
        if (!target || this.#layout.monitors.length === 0)
            return this.primary();
        if (target.outputs === this.#outputs)
            return this.atIndex(target.monitor.index);
        const connectors = target.outputs.get(target.monitor.index);
        if (!connectors)
            return undefined;

        const manager = global.backend.get_monitor_manager();
        for (const connector of connectors) {
            const index = manager.get_monitor_for_connector(connector);
            if (index >= 0)
                return this.atIndex(index);
        }
        return this.primary();
    }

    refresh(changed) {
        const manager = global.backend.get_monitor_manager();
        const known = new Set([...this.#outputs.values()].flat());
        for (const {name} of global.stage.peek_stage_views() ?? []) {
            if (name)
                known.add(name);
        }
        const outputs = new Map();
        this.#outputs = outputs;
        this.#applyConnectors(known, manager);
        changed();

        Gio.DBus.session.call(displayConfig, '/org/gnome/Mutter/DisplayConfig', displayConfig,
            'GetCurrentState', null, null, Gio.DBusCallFlags.NONE, 3000, null, (connection, result) => {
                let logical;
                try {
                    [, , logical] = connection.call_finish(result).deep_unpack();
                } catch {
                    if (outputs === this.#outputs)
                        console.warn('Borderless Fullscreen: unable to read the display configuration');
                    return;
                }
                if (outputs !== this.#outputs)
                    return;
                const connectors = logical.flatMap(([, , , , , specs]) => specs.map(([name]) => name));
                this.#applyConnectors(connectors, manager);
                changed();
            });
    }

    #applyConnectors(connectors, manager) {
        for (const connector of connectors) {
            const index = manager.get_monitor_for_connector(connector);
            if (index < 0)
                continue;
            const output = this.#outputs.get(index);
            if (!output)
                this.#outputs.set(index, [connector]);
            else if (!output.includes(connector))
                output.push(connector);
        }
    }
}
