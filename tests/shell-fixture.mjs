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
    KeyBindingAction: {NONE: 0},
    KeyBindingFlags: {NONE: 0},
    external_binding_name_for_action: action => `external-grab-${action}`,
    keybindings_set_custom_handler(name, handler) {
        if (name === activeConfig.unavailableBuiltin)
            return false;
        if (handler === null)
            activeConfig.customHandlers.delete(name);
        else
            activeConfig.customHandlers.set(name, handler);
        return true;
    },
    WaylandClient: class {
        static new(_context, _launcher) {
            return new this();
        }

        spawnv(_display, argv) {
            return activeConfig.spawn(this, argv);
        }

        owns_window(window) {
            return window.client === this;
        }

        hide_from_window_list(window) {
            if (this.owns_window(window))
                window.setSkipTaskbar(true);
        }

        show_in_window_list(window) {
            if (this.owns_window(window))
                window.setSkipTaskbar(false);
        }
    },
    is_wayland_compositor: () => true,
};

export const Shell = {
    ActionMode: {NONE: 0, NORMAL: 1, OVERVIEW: 2, ALL: -1},
    AppSystem: {get_default: () => ({
        get_running: () => overview.dash._box.get_children().flatMap(item => {
            const app = item.child?._delegate?.app;
            return app?.get_windows().some(window => !window.skip_taskbar) ? [app] : [];
        }),
    })},
    util_set_hidden_from_pick(actor, hidden) {
        actor.hiddenFromPick = hidden;
    },
};

export let panel;
export let layoutManager;
export let overview;
export function getAppFavorites() {
    return {isFavorite: id => overview.favorites.has(id)};
}
export const uiGroup = {get_children: () => []};
export const wm = {
    allowKeybinding(name, modes) {
        activeConfig.allowedBindings.set(name, modes);
    },
};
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
    PRIORITY_DEFAULT: 0,
    PRIORITY_DEFAULT_IDLE: 200,
    SOURCE_REMOVE: false,
    idle_add(_priority, callback) {
        const config = activeConfig;
        const id = ++config.timerId;
        config.idles.set(id, setImmediate(() => {
            config.idles.delete(id);
            callback();
        }));
        return id;
    },
    timeout_add_seconds(_priority, seconds, callback) {
        const id = ++activeConfig.timerId;
        activeConfig.timers.set(id, {seconds, callback});
        return id;
    },
    source_remove(id) {
        const handle = activeConfig.idles.get(id);
        if (handle) {
            clearImmediate(handle);
            return activeConfig.idles.delete(id);
        }
        return activeConfig.timers.delete(id);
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
    DBusCallFlags: {NONE: 0},
    DBus: {
        session: {
            call(_bus, _path, _iface, _method, _parameters, _type, _flags, _timeout, _cancellable, callback) {
                const logical = layoutManager.monitors.map(({x, y, geometry_scale, connector}) =>
                    [x, y, geometry_scale, 0, false, [[connector, '', '', '']], {}]);
                queueMicrotask(() => callback({
                    call_finish: () => ({deep_unpack: () => [0, [], logical, {}]}),
                }, {}));
            },
        },
    },
    SubprocessFlags: {NONE: 0},
    SubprocessLauncher: class {
        static new() {
            const config = activeConfig;
            return {close() { config.closedLaunchers++; }};
        }
    },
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

export class AppSwitcherPopup {
    constructor() {
        this._init();
    }

    _init() {
        const app = {};
        const cachedWindows = global.get_window_actors().map(actor => actor.meta_window).filter(w => !w.skip_taskbar);
        this._items = cachedWindows.length ? [{app, cachedWindows}] : [];
        this._switcherList = {
            _removeIcon: removed => {
                const index = this._items.findIndex(item => item.app === removed);
                if (index >= 0)
                    this._items.splice(index, 1);
            },
        };
    }
}

export class WindowSwitcherPopup {
    _getWindowList() {
        return global.get_window_actors().map(actor => actor.meta_window).filter(w => !w.skip_taskbar);
    }
}

const modules = new Map([
    ['gi://Clutter', `export {Clutter as default} from ${JSON.stringify(import.meta.url)}`],
    ['gi://Gio', `export {Gio as default} from ${JSON.stringify(import.meta.url)}`],
    ['gi://GLib', `export {GLib as default} from ${JSON.stringify(import.meta.url)}`],
    ['gi://Meta', `export {Meta as default} from ${JSON.stringify(import.meta.url)}`],
    ['gi://Shell', `export {Shell as default} from ${JSON.stringify(import.meta.url)}`],
    ['resource:///org/gnome/shell/ui/main.js', `export {panel, layoutManager, overview, uiGroup, wm} from ${JSON.stringify(import.meta.url)}`],
    ['resource:///org/gnome/shell/extensions/extension.js', `export {Extension} from ${JSON.stringify(import.meta.url)}`],
    ['resource:///org/gnome/shell/ui/dash.js', 'export class DashIcon { activate(button) { this.app.activate(button); } }'],
    ['resource:///org/gnome/shell/ui/appFavorites.js', `export {getAppFavorites} from ${JSON.stringify(import.meta.url)}`],
    ['resource:///org/gnome/shell/ui/workspace.js',
        'export class Workspace { _doAddWindow(window) { this._isOverviewWindow(window); } _isOverviewWindow(window) { return !window.skip_taskbar; } }'],
    ['resource:///org/gnome/shell/ui/workspaceThumbnail.js', 'export class WorkspaceThumbnail {}'],
    ['resource:///org/gnome/shell/ui/altTab.js',
        `export {AppSwitcherPopup, WindowSwitcherPopup} from ${JSON.stringify(import.meta.url)}`],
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

    hide() { this.visible = false; }
}

class Window extends Signals {
    constructor({appId, screen, mode, frame, client, display, focus}) {
        super();
        this.appId = appId;
        this.screen = screen;
        this.frame = {...frame};
        this.client = client;
        this.display = display;
        this.focus = focus;
        this.minimized = false;
        this.skip_taskbar = false;
        this.fullscreen = mode === 'full';
        this.maximized_horizontally = mode === 'maximized';
        this.maximized_vertically = ['maximized', 'left', 'right'].includes(mode);
        this.actor = Object.assign(new Actor(frame, []), {
            meta_window: this,
        });
        this.changes = [];
    }

    get_compositor_private() { return this.actor; }
    get_wm_class() { return this.appId; }
    setAppId(appId) {
        this.appId = appId;
        this.emit('notify::wm-class', {name: 'wm-class'});
    }
    get_client_type() { return Meta.WindowClientType.WAYLAND; }
    get_window_type() { return Meta.WindowType.NORMAL; }
    get_monitor() { return this.screen; }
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
        const monitor = layoutManager.monitors.find(({x, y, width, height}) =>
            frame.x + frame.width / 2 >= x && frame.x + frame.width / 2 < x + width &&
            frame.y + frame.height / 2 >= y && frame.y + frame.height / 2 < y + height);
        if (monitor && monitor.index !== this.screen) {
            const previous = this.screen;
            this.screen = monitor.index;
            this.display.emit('window-left-monitor', previous, this);
            this.display.emit('window-entered-monitor', this.screen, this);
        }
        if (frame.x !== before.x || frame.y !== before.y)
            this.emit('position-changed');
        if (frame.width !== before.width || frame.height !== before.height)
            this.emit('size-changed');
    }

    maximize(flags) { this.setMaximized(this.get_maximized() | flags); }
    unmaximize(flags) {
        this.setMaximized(this.get_maximized() & ~flags);
        queueMicrotask(() => this.emit('size-changed'));
    }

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

    unmake_fullscreen() {
        this.fullscreen = false;
        this.changes.push(['fullscreen', false]);
        this.emit('notify::fullscreen');
        queueMicrotask(() => this.emit('size-changed'));
    }

    get workspace() { return this.sticky ? global.workspace_manager.get_active_workspace() : this.homeWorkspace; }
    is_on_all_workspaces() { return this.sticky === true; }
    stick() {
        this.sticky = true;
        this.changes.push(['sticky', true]);
        this.emit('notify::on-all-workspaces');
    }
    unstick() {
        this.homeWorkspace = this.workspace;
        this.sticky = false;
        this.changes.push(['sticky', false]);
        this.emit('notify::on-all-workspaces');
    }

    activate(timestamp) {
        this.changes.push(['activate', timestamp]);
        if (this.minimized)
            this.unminimize();
        this.focus(this, timestamp);
    }

    minimize() {
        if (this.can_minimize())
            this.setMinimized(true);
    }

    can_minimize() { return !this.skip_taskbar; }
    unminimize() { this.setMinimized(false); }

    setMinimized(minimized) {
        if (this.minimized === minimized)
            return;
        this.minimized = minimized;
        this.changes.push(['minimized', minimized]);
        this.emit('notify::minimized', {name: 'minimized'});
        if (minimized && this.display.focus_window === this)
            this.focus(null);
    }

    setSkipTaskbar(skip) {
        if (this.skip_taskbar === skip)
            return;
        this.skip_taskbar = skip;
        this.changes.push(['skip-taskbar', skip]);
        this.emit('notify::skip-taskbar', {name: 'skip-taskbar'});
    }
}

export class Extension {
    constructor(metadata) {
        this.metadata = metadata;
    }
}

export function createShell(t, {scale = 1, single = false} = {}) {
    const display = new Signals();
    const stage = new Signals();
    const stageChildren = new Set();
    const config = {
        environment: new Map([['HOME', testHome]]),
        files: new Map(),
        operations: [],
        shortcutAttempts: [],
        warnings: [],
        closedLaunchers: 0,
        timers: new Map(),
        idles: new Map(),
        timerId: 0,
        allowedBindings: new Map(),
        customHandlers: new Map(),
        spawn(client, argv) {
            if (config.spawnError)
                throw config.spawnError;
            const waiters = [];
            let result;
            const process = {
                wait_async(_cancellable, callback) {
                    if (result)
                        queueMicrotask(() => callback(process, result));
                    else
                        waiters.push(callback);
                },
                wait_finish(outcome) {
                    if (outcome instanceof Error)
                        throw outcome;
                    return true;
                },
            };
            launches.push({client, argv: [...argv], exit(status) {
                result = status instanceof Error ? status : {status};
                for (const waiter of waiters.splice(0))
                    queueMicrotask(() => waiter(process, result));
            }});
            return process;
        },
    };
    const launches = [];
    const shortcuts = new Map();
    const conflicts = new Set();
    let action = 0;
    let timestamp = 0;
    function editConfig(path, contents) {
        if (contents === undefined)
            config.files.delete(path);
        else
            config.files.set(path, contents instanceof Error ? contents : new TextEncoder().encode(contents));
    }
    const previousGlobal = globalThis.global;
    const previousConfig = activeConfig;
    const previousPanel = panel;
    const previousLayout = layoutManager;
    const previousOverview = overview;
    t.after(() => {
        globalThis.global = previousGlobal;
        activeConfig = previousConfig;
        panel = previousPanel;
        layoutManager = previousLayout;
        overview = previousOverview;
    });
    activeConfig = config;
    const windows = [];
    const panelGeometryChanges = [];
    const monitors = [
        {index: 0, x: 0, y: 0, width: 1600, height: 1000, geometry_scale: 1, connector: 'DP-1'},
        {index: 1, x: 1600, y: 0, width: 1536, height: 960, geometry_scale: scale, connector: 'DP-2'},
    ];
    if (single)
        monitors.pop();
    layoutManager = Object.assign(new Signals(), {monitors, primaryIndex: monitors.length - 1, overviewGroup: uiGroup});
    const dashItems = new Set();
    const favorites = new Set();
    overview = Object.assign(new Signals(), {
        visible: false, favorites,
        dash: {_box: {get_children: () => [...dashItems]}},
    });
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
        get_current_time_roundtrip: () => timestamp,
        grab_accelerator(shortcut) {
            config.shortcutAttempts.push(shortcut);
            if (conflicts.has(shortcut) || shortcuts.has(shortcut))
                return Meta.KeyBindingAction.NONE;
            shortcuts.set(shortcut, ++action);
            return action;
        },
        ungrab_accelerator(binding) {
            for (const [shortcut, id] of shortcuts) {
                if (id === binding)
                    return shortcuts.delete(shortcut);
            }
            return false;
        },
        focus_window: null,
        get_monitor_geometry(index) {
            const {x, y, width, height} = layoutManager.monitors[index];
            return {x, y, width, height};
        },
    });
    const context = {};
    let pointer = [layoutManager.primaryMonitor.x + 10, 10, 0];
    let keyFocus = null;
    let grabActor = null;
    Object.assign(stage, {
        peek_stage_views() {
            return layoutManager.monitors.map(({connector}) => ({name: connector})).reverse();
        },
        add_child(actor) {
            actor.parent = stageChildren;
            stageChildren.add(actor);
        },
        get_key_focus: () => keyFocus,
        get_grab_actor: () => grabActor,
    });
    const workspaces = [{index: 0}, {index: 1}];
    let workspace = workspaces[0];
    const workspaceManager = {get_active_workspace: () => workspace};
    const monitorManager = {
        get_monitor_for_connector: connector => layoutManager.monitors.findIndex(m => m.connector === connector),
    };
    globalThis.global = {
        display, stage,
        context,
        workspace_manager: workspaceManager,
        backend: {get_monitor_manager: () => monitorManager},
        get_pointer: () => [...pointer],
        get_window_actors: () => windows.map(window => window.actor),
    };

    const shell = {
        config,
        conflicts,
        launches,
        editConfig,
        fireTimers() {
            for (const [id, {callback}] of [...config.timers]) {
                if (callback() === GLib.SOURCE_REMOVE)
                    config.timers.delete(id);
            }
        },
        switchWorkspace(index) {
            workspace = workspaces[index];
        },
        currentWorkspace: () => workspace,
        setOverview(visible) {
            overview.visible = visible;
            overview.emit(visible ? 'showing' : 'hidden');
        },
        dashItems,
        favorites,
        stageChildren,
        panel,
        panelGeometryChanges,
        currentFrame,
        pointAt(screen) {
            const {x, y} = layoutManager.monitors[screen];
            pointer = [x + 10, y + 10, 0];
        },
        press(shortcut) {
            const binding = shortcuts.get(shortcut);
            if (binding !== undefined &&
                config.allowedBindings.get(Meta.external_binding_name_for_action(binding)) & Shell.ActionMode.NORMAL)
                display.emit('accelerator-activated', binding, null, ++timestamp);
        },
        maximizeFromKeyboard() {
            const handler = config.customHandlers.get('maximize');
            if (handler)
                handler();
            else
                display.focus_window.maximize(Meta.MaximizeFlags.BOTH);
        },
        add({appId = 'foot', screen = layoutManager.primaryIndex, mode = 'normal', client} = {}) {
            const monitor = layoutManager.monitors[screen];
            const width = Math.floor(monitor.width / 2);
            const tiled = mode === 'left' || mode === 'right';
            const covering = mode === 'full' || mode === 'maximized';
            const frame = covering ? display.get_monitor_geometry(screen) : tiled
                ? {x: monitor.x + (mode === 'right' ? width : 0), y: monitor.y + 29, width, height: monitor.height - 29}
                : {x: monitor.x + 60, y: monitor.y + 70, width: 700, height: 550};
            const window = new Window({appId, screen, mode, frame, client, display, focus: shell.focus});
            window.homeWorkspace = workspace;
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
            const previous = layoutManager.monitors;
            layoutManager.monitors = next;
            layoutManager.primaryIndex = primaryIndex;
            for (const window of windows) {
                const connector = previous[window.screen]?.connector;
                const index = next.findIndex(m => m.connector === connector);
                window.screen = index >= 0 ? index : primaryIndex;
            }
            layoutManager.emit('monitors-changed');
        },
        monitors,
    };
    return shell;
}
