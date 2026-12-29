import {registerHooks} from 'node:module';
import {posix} from 'node:path';

class Signals {
    #nextId = 0;
    #handlers = new Map();

    connect(signal, callback) {
        const id = ++this.#nextId;
        this.#handlers.set(id, {signal, callback});
        return id;
    }

    disconnect(id) {
        this.#handlers.delete(id);
    }

    emit(signal, ...args) {
        for (const [id, handler] of [...this.#handlers]) {
            if (this.#handlers.has(id) && handler.signal === signal)
                handler.callback(this, ...args);
        }
    }
}

export const Meta = {
    MaximizeFlags: {HORIZONTAL: 1, VERTICAL: 2, BOTH: 3},
    WindowType: {NORMAL: 0},
    WindowClientType: {WAYLAND: 0, X11: 1},
    GrabOp: {MOVING: 1, RESIZING_SE: 0x6001},
    is_wayland_compositor: () => true,
};

export const Shell = {
    util_set_hidden_from_pick(actor, hidden) {
        actor.hiddenFromPick = hidden;
    },
};

export let panel;
export let layoutManager;
let activeSettings;
let activeConfig;

export const configSuffix = 'gnome-shell-extension-borderless-fullscreen/config.json';
const testHome = '/home/test';
export const homeConfigPath = `${testHome}/.config/${configSuffix}`;

export const Clutter = {
    Clone: class {
        constructor(properties) {
            Object.assign(this, properties);
        }
        destroy() {
            this.parent.delete(this);
        }
    },
};

export const GLib = {
    PRIORITY_DEFAULT_IDLE: 200,
    SOURCE_REMOVE: false,
    idle_add(_priority, callback) {
        setImmediate(callback);
    },
    getenv(name) {
        return activeConfig.environment.get(name) ?? null;
    },
    get_home_dir() {
        return testHome;
    },
    path_is_absolute: posix.isAbsolute,
    build_filenamev: parts => posix.join(...parts),
};

export const Gio = {
    File: {
        new_for_path(path) {
            const record = operation => activeConfig.operations.push([operation, path]);
            const reject = operation => () => {
                record(operation);
                throw new Error(`Unexpected ${operation} on ${path}`);
            };
            return {
                load_contents() {
                    record('read');
                    const value = activeConfig.files.get(path);
                    if (value === undefined)
                        throw new Error(`File not found: ${path}`);
                    if (value instanceof Error)
                        throw value;
                    return [true, Uint8Array.from(value), 'test-etag'];
                },
                create: reject('create'),
                replace: reject('replace'),
                replace_contents: reject('replace contents'),
                make_directory_with_parents: reject('mkdir'),
                monitor: reject('monitor'),
                monitor_file: reject('monitor file'),
                monitor_directory: reject('monitor directory'),
            };
        },
    },
};

const modules = new Map([
    ['gi://Clutter', `export {Clutter as default} from ${JSON.stringify(import.meta.url)}`],
    ['gi://Gio', `export {Gio as default} from ${JSON.stringify(import.meta.url)}`],
    ['gi://GLib', `export {GLib as default} from ${JSON.stringify(import.meta.url)}`],
    ['gi://Meta', `export {Meta as default} from ${JSON.stringify(import.meta.url)}`],
    ['gi://Shell', `export {Shell as default} from ${JSON.stringify(import.meta.url)}`],
    ['resource:///org/gnome/shell/ui/main.js', `export {panel, layoutManager} from ${JSON.stringify(import.meta.url)}`],
    ['resource:///org/gnome/shell/extensions/extension.js', `export {Extension} from ${JSON.stringify(import.meta.url)}`],
]);

export function loadExtension(t) {
    const hooks = registerHooks({
        resolve(specifier, context, nextResolve) {
            const source = modules.get(specifier);
            if (source !== undefined)
                return {url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true};
            return nextResolve(specifier, context);
        },
    });
    t.after(() => hooks.deregister());
    return import('../extension.js');
}

class Actor extends Signals {
    #geometry;

    constructor(geometry, changes) {
        super();
        this.#geometry = {...geometry};
        this.changes = changes;
        this.opacity = 255;
        this.reactive = true;
        this.visible = true;
        this.hiddenFromPick = false;
    }

    get x() { return this.#geometry.x; }
    set x(value) { this.set_position(value, this.y); }
    get y() { return this.#geometry.y; }
    set y(value) { this.set_position(this.x, value); }
    get width() { return this.#geometry.width; }
    set width(value) { this.set_size(value, this.height); }
    get height() { return this.#geometry.height; }
    set height(value) { this.set_size(this.width, value); }

    set_position(x, y) {
        if (x !== this.x || y !== this.y)
            this.changes.push(['position', x, y]);
        Object.assign(this.#geometry, {x, y});
    }

    set_size(width, height) {
        if (width !== this.width || height !== this.height)
            this.changes.push(['size', width, height]);
        Object.assign(this.#geometry, {width, height});
    }

    set_opacity(value) { this.opacity = value; }
    get_opacity() { return this.opacity; }
    set_reactive(value) { this.reactive = value; }
    get_reactive() { return this.reactive; }
    show() { this.visible = true; }
    hide() { this.visible = false; }
    get_transformed_position() { return [this.x, this.y]; }
    get_transformed_size() { return [this.width, this.height]; }
}

class Window extends Signals {
    constructor({appId, screen, mode, frame}) {
        super();
        this.appId = appId;
        this.screen = screen;
        this.frame = {...frame};
        this.fullscreen = mode === 'full';
        this.maximized_horizontally = mode === 'maximized';
        this.maximized_vertically = ['maximized', 'left', 'right'].includes(mode);
        this.actor = Object.assign(new Actor(frame, []), {
            meta_window: this,
            get_meta_window: () => this,
        });
        this.changes = [];
    }

    get_compositor_private() { return this.actor; }
    get_wm_class() { return this.appId; }
    get_client_type() { return Meta.WindowClientType.WAYLAND; }
    get_window_type() { return Meta.WindowType.NORMAL; }
    get_monitor() { return this.screen; }
    is_on_primary_monitor() { return this.screen === layoutManager.primaryIndex; }
    is_override_redirect() { return false; }
    is_fullscreen() { return this.fullscreen; }
    get_frame_rect() { return {...this.frame}; }
    get_maximized() {
        return Number(this.maximized_horizontally) | (Number(this.maximized_vertically) << 1);
    }

    move_resize_frame(_userOp, x, y, width, height) {
        const frame = {x, y, width, height};
        this.changes.push(['placement', frame]);
        if (!this.deferPlacement)
            this.setFrame(frame);
    }

    setFrame(frame) {
        const before = this.frame;
        this.frame = {...frame};
        if (frame.x !== before.x || frame.y !== before.y)
            this.emit('position-changed');
        if (frame.width !== before.width || frame.height !== before.height)
            this.emit('size-changed');
    }

    maximize(flags) { this.setMaximized(this.get_maximized() | flags); }
    unmaximize(flags) { this.setMaximized(this.get_maximized() & ~flags); }

    setMaximized(flags) {
        const horizontal = Boolean(flags & Meta.MaximizeFlags.HORIZONTAL);
        const vertical = Boolean(flags & Meta.MaximizeFlags.VERTICAL);
        const changedH = horizontal !== this.maximized_horizontally;
        const changedV = vertical !== this.maximized_vertically;
        this.maximized_horizontally = horizontal;
        this.maximized_vertically = vertical;
        this.changes.push(['maximization', flags]);
        if (changedH)
            this.emit('notify::maximized-horizontally');
        if (changedV)
            this.emit('notify::maximized-vertically');
    }

    make_fullscreen() {
        this.fullscreen = true;
        this.changes.push(['fullscreen', true]);
        this.emit('notify::fullscreen');
    }
}

export class Extension {
    constructor(metadata) {
        this.metadata = metadata;
    }

    getSettings() {
        activeConfig.oldSettingsOperations.push('getSettings');
        return activeSettings;
    }
}

export function createShell(t, {apps = ['foot'], scale = 1} = {}) {
    const display = new Signals();
    const stage = new Signals();
    const stageChildren = new Set();
    const config = {
        environment: new Map([['HOME', testHome]]),
        files: new Map(),
        operations: [],
        oldSettingsOperations: [],
        warnings: [],
    };
    const settings = {
        get_strv() {
            config.oldSettingsOperations.push('get_strv');
            return ['foot'];
        },
        reset() {
            config.oldSettingsOperations.push('reset');
        },
    };
    function editConfig(path, contents) {
        if (contents === undefined)
            config.files.delete(path);
        else
            config.files.set(path, contents instanceof Error ? contents : new TextEncoder().encode(contents));
    }
    editConfig(homeConfigPath, JSON.stringify({'app-ids': apps}));
    const previousGlobal = globalThis.global;
    const previousSettings = activeSettings;
    const previousConfig = activeConfig;
    const previousPanel = panel;
    const previousLayout = layoutManager;
    t.after(() => {
        globalThis.global = previousGlobal;
        activeSettings = previousSettings;
        activeConfig = previousConfig;
        panel = previousPanel;
        layoutManager = previousLayout;
    });
    activeSettings = settings;
    activeConfig = config;
    const windows = [];
    const panelGeometryChanges = [];
    const monitors = [
        {index: 0, x: 0, y: 0, width: 1600, height: 1000, geometry_scale: 1},
        {index: 1, x: 1600, y: 0, width: 1536, height: 960, geometry_scale: scale},
    ];
    layoutManager = Object.assign(new Signals(), {monitors, primaryIndex: 1});
    Object.defineProperty(layoutManager, 'primaryMonitor', {
        get: () => layoutManager.monitors[layoutManager.primaryIndex],
    });
    const currentFrame = () => {
        const {x, y, width, height} = layoutManager.primaryMonitor;
        return {x, y, width, height};
    };
    const barFrame = {...currentFrame(), height: 29};
    panel = new Actor({...barFrame, x: 0, y: 0}, panelGeometryChanges);
    layoutManager.panelBox = new Actor(barFrame, panelGeometryChanges);
    Object.assign(display, {
        focus_window: null,
        get_focus_window: () => display.focus_window,
        get_primary_monitor: () => layoutManager.primaryIndex,
        get_monitor_geometry(index) {
            const {x, y, width, height} = layoutManager.monitors[index];
            return {x, y, width, height};
        },
        get_monitor_scale: index => layoutManager.monitors[index].geometry_scale,
    });
    let keyFocus = null;
    let grabActor = null;
    Object.assign(stage, {
        add_child(actor) {
            actor.parent = stageChildren;
            stageChildren.add(actor);
        },
        get_key_focus: () => keyFocus,
        get_grab_actor: () => grabActor,
    });
    Object.defineProperty(stage, 'key_focus', {get: () => keyFocus});
    globalThis.global = {
        display, stage,
        get_window_actors: () => windows.map(window => window.actor),
    };

    const shell = {
        config,
        editConfig,
        stageChildren,
        panel,
        panelGeometryChanges,
        currentFrame,
        add({appId = 'foot', screen = layoutManager.primaryIndex, mode = 'normal'} = {}) {
            const monitor = layoutManager.monitors[screen];
            const width = Math.floor(monitor.width / 2);
            const tiled = mode === 'left' || mode === 'right';
            const covering = mode === 'full' || mode === 'maximized';
            const frame = covering ? display.get_monitor_geometry(screen) : tiled
                ? {x: monitor.x + (mode === 'right' ? width : 0), y: monitor.y + 29, width, height: monitor.height - 29}
                : {x: monitor.x + 60, y: monitor.y + 70, width: 700, height: 550};
            const window = new Window({appId, screen, mode, frame});
            windows.push(window);
            return window;
        },
        open(options) {
            const window = shell.add(options);
            shell.map(window);
            return window;
        },
        map(window) {
            display.emit('window-created', window);
            window.emit('shown');
        },
        createBeforeShown(options) {
            const window = shell.add(options);
            display.emit('window-created', window);
            return window;
        },
        focus(window, timestamp = 0) {
            display.focus_window = window;
            display.emit('notify::focus-window', {name: 'focus-window'});
            display.emit('focus-window', window, timestamp);
        },
        divertKeys(actor) {
            keyFocus = actor;
            stage.emit('notify::key-focus', {name: 'key-focus'});
        },
        grabStage(actor) {
            grabActor = actor;
            stage.emit('notify::is-grabbed', {name: 'is-grabbed'});
        },
        close(window) {
            windows.splice(windows.indexOf(window), 1);
            const wasFocused = display.focus_window === window;
            if (wasFocused)
                display.focus_window = null;
            window.emit('unmanaged');
            if (wasFocused)
                shell.focus(null);
        },
        setApps(next) {
            editConfig(homeConfigPath, JSON.stringify({'app-ids': next}));
        },
        manual(window, frame, maximize) {
            const op = frame.width !== window.frame.width || frame.height !== window.frame.height
                ? Meta.GrabOp.RESIZING_SE : Meta.GrabOp.MOVING;
            if (maximize) {
                window.maximize(Meta.MaximizeFlags.BOTH);
            } else {
                display.emit('grab-op-begin', window, op);
                window.setFrame(frame);
                display.emit('grab-op-end', window, op);
            }
        },
        changeMonitors(next, primaryIndex) {
            layoutManager.monitors = next;
            layoutManager.primaryIndex = primaryIndex;
            layoutManager.emit('monitors-changed');
        },
        monitors,
    };
    return shell;
}
