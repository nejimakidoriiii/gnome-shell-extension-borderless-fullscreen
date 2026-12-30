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
}

interface ShellActor extends ShellSignals {
    opacity: number;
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
};

declare module 'gi://Clutter' {
    const Clutter: {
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
    };
    export const overview: ShellSignals & {readonly visible: boolean};
    export const wm: {allowKeybinding(name: string, modes: number): void};
}
