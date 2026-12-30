interface ShellSignals {
    connect(signal: string, callback: (...args: never[]) => void): number;
    disconnect(id: number): void;
}

interface ShellRectangle {
    x: number;
    y: number;
    width: number;
    height: number;
}

interface ShellWindow extends ShellSignals {
    get_compositor_private(): ShellWindowActor | null;
    get_client_type(): number;
    get_window_type(): number;
    is_override_redirect(): boolean;
    get_wm_class(): string | null;
    get_monitor(): number;
    is_fullscreen(): boolean;
    unmake_fullscreen(): void;
    readonly minimized: boolean;
    readonly skip_taskbar: boolean;
    minimize(): void;
    unminimize(): void;
    activate(timestamp: number): void;
    is_on_all_workspaces(): boolean;
    stick(): void;
    unstick(): void;
    get_maximized(): number;
    get_frame_rect(): ShellRectangle;
    unmaximize(flags: number): void;
    move_resize_frame(userOperation: boolean, x: number, y: number, width: number, height: number): void;
}

interface ShellWindowActor extends ShellSignals {
    readonly meta_window: ShellWindow | null;
    readonly mapped: boolean;
}

interface ShellActor extends ShellSignals {
    opacity: number;
}

interface ShellActorTree {
    get_children(): ShellActorTree[];
}

interface SwitcherApp {
    readonly state: number;
    get_id(): string;
    get_windows(): ShellWindow[];
    can_open_new_window(): boolean;
    activate_window(window: ShellWindow, timestamp: number): void;
}

interface SwitcherItem {
    cachedWindows: ShellWindow[];
    readonly app: SwitcherApp;
    readonly window: ShellWindow;
}

interface SwitcherList extends ShellActorTree, ShellSignals {
    readonly icons: SwitcherItem[];
    readonly constructor: new (...args: unknown[]) => SwitcherList;
    _removeIcon(app: SwitcherApp): void;
    destroy(): void;
}

declare class ShellSwitcherPopup implements ShellActorTree {
    get_children(): ShellActorTree[];
    _items: SwitcherItem[];
    _selectedIndex: number;
    _currentWindow: number;
    _thumbnailsFocused: boolean;
    _thumbnails: {destroy(): void} | null;
    _switcherList: SwitcherList;
    _settings: {get_enum(key: string): number};
    thumbnailsVisible: boolean;
    _getWindowList(): ShellWindow[];
    _select(index: number, windowIndex?: number): void;
    _itemActivated(list: SwitcherList, index: number): void;
    _itemEntered(list: SwitcherList, index: number): void;
    _itemRemoved(list: SwitcherList, index: number): void;
    add_child(list: SwitcherList): void;
    destroy(): void;
}

declare const global: {
    display: ShellSignals & {
        readonly focus_window: ShellWindow | null;
        grab_accelerator(shortcut: string, flags: number): number;
        ungrab_accelerator(action: number): boolean;
        get_current_time_roundtrip(): number;
    };
    context: object;
    backend: {get_monitor_manager(): {get_monitor_for_connector(connector: string): number}};
    stage: ShellSignals & {
        peek_stage_views(): {readonly name: string | null}[] | null;
        get_key_focus(): ShellActor | null;
        get_grab_actor(): ShellActor | null;
        add_child(actor: {destroy(): void}): void;
    };
    get_window_actors(): ShellWindowActor[];
    get_pointer(): [number, number, number];
    get_current_time(): number;
};

declare module 'gi://Clutter' {
    const Clutter: {
        BUTTON_MIDDLE: number;
        ModifierType: {CONTROL_MASK: number};
        get_current_event(): {get_state(): number} | null;
        Clone: new (properties: {
            source: ShellWindowActor;
            opacity: number;
            reactive: boolean;
            width: number;
            height: number;
        }) => {destroy(): void};
    };
    export default Clutter;
}

declare module 'gi://GLib' {
    const GLib: {
        PRIORITY_DEFAULT_IDLE: number;
        PRIORITY_DEFAULT: number;
        SOURCE_REMOVE: boolean;
        idle_add(priority: number, callback: () => boolean): number;
        timeout_add_seconds(priority: number, seconds: number, callback: () => boolean): number;
        source_remove(id: number): boolean;
        getenv(name: string): string | null;
        get_home_dir(): string;
        path_is_absolute(path: string): boolean;
        build_filenamev(parts: string[]): string;
    };
    export default GLib;
}

declare module 'gi://Gio' {
    interface Subprocess {
        wait_async(cancellable: null, callback: (process: Subprocess, result: object) => void): void;
        wait_finish(result: object): boolean;
    }

    interface DBusConnection {
        call(bus: string, path: string, iface: string, method: string, parameters: null, replyType: null,
            flags: number, timeout: number, cancellable: null,
            callback: (connection: DBusConnection, result: object) => void): void;
        call_finish(result: object): {
            deep_unpack(): [number, unknown, [
                number, number, number, number, boolean, [string, string, string, string][], object,
            ][], object];
        };
    }

    const Gio: {
        SubprocessFlags: {NONE: number};
        SubprocessLauncher: {new: (flags: number) => {close(): void}};
        DBus: {session: DBusConnection};
        DBusCallFlags: {NONE: number};
        File: {
            new_for_path(path: string): {
                load_contents(cancellable: null): [boolean, Uint8Array, string | null];
            };
        };
    };
    export default Gio;
    export type {Subprocess};
}

declare module 'gi://Meta' {
    const Meta: {
        is_wayland_compositor(): boolean;
        WindowClientType: {WAYLAND: number};
        WindowType: {NORMAL: number};
        KeyBindingAction: {NONE: number};
        KeyBindingFlags: {NONE: number};
        external_binding_name_for_action(action: number): string;
        keybindings_set_custom_handler(name: string, handler: (() => void) | null): boolean;
        WaylandClient: {
            new: (context: object, launcher: object) => {
                spawnv(display: typeof global.display, argv: string[]): import('gi://Gio').Subprocess;
                owns_window(window: ShellWindow): boolean;
                hide_from_window_list(window: ShellWindow): void;
                show_in_window_list(window: ShellWindow): void;
            };
        };
    };
    export default Meta;
}

declare module 'gi://Shell' {
    const Shell: {
        util_set_hidden_from_pick(actor: ShellActor, hidden: boolean): void;
        ActionMode: {NONE: number; NORMAL: number};
        AppState: {RUNNING: number};
        AppSystem: {get_default(): {get_running(): SwitcherApp[]}};
    };
    export default Shell;
}

declare module 'resource:///org/gnome/shell/extensions/extension.js' {
    export class Extension {}
}

declare module 'resource:///org/gnome/shell/ui/main.js' {
    export const layoutManager: ShellSignals & {
        readonly panelBox: ShellActor;
        readonly primaryIndex: number;
        readonly monitors: (ShellRectangle & {index: number; geometry_scale: number})[];
        readonly overviewGroup: ShellActorTree;
    };
    export const overview: ShellSignals & {
        readonly visible: boolean;
        readonly dash: {
            readonly _box: {
                get_children(): {child?: {_delegate?: {app?: SwitcherApp}}; destroy(): void}[];
            };
        };
        hide(): void;
    };
    export const wm: {allowKeybinding(name: string, modes: number): void};
    export const uiGroup: ShellActorTree;
}

declare module 'resource:///org/gnome/shell/ui/dash.js' {
    export class DashIcon {
        readonly app: SwitcherApp;
        activate(button: number): void;
    }
}

declare module 'resource:///org/gnome/shell/ui/appFavorites.js' {
    export function getAppFavorites(): {isFavorite(appId: string): boolean};
}

declare module 'resource:///org/gnome/shell/ui/workspaceThumbnail.js' {
    export class WorkspaceThumbnail {
        _isOverviewWindow(actor: {get_meta_window(): ShellWindow}): boolean;
        _doAddWindow(window: ShellWindow): void;
        _doRemoveWindow(window: ShellWindow): void;
    }
}

declare module 'resource:///org/gnome/shell/ui/altTab.js' {
    export class AppSwitcherPopup extends ShellSwitcherPopup {
        _init(): void;
    }
    export class WindowSwitcherPopup extends ShellSwitcherPopup {}
}

declare module 'resource:///org/gnome/shell/ui/workspace.js' {
    export class Workspace {
        readonly _skipTaskbarSignals: Map<ShellWindow, number>;
        _doAddWindow(window: ShellWindow): void;
        _isOverviewWindow(window: ShellWindow): boolean;
    }
}
