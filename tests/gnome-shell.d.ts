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
    display: ShellSignals & {readonly focus_window: ShellWindow | null};
    stage: ShellSignals & {
        get_key_focus(): ShellActor | null;
        get_grab_actor(): ShellActor | null;
        add_child(actor: {destroy(): void}): void;
    };
    get_window_actors(): ShellWindowActor[];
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
        SOURCE_REMOVE: boolean;
        idle_add(priority: number, callback: () => boolean): number;
        getenv(name: string): string | null;
        get_home_dir(): string;
        path_is_absolute(path: string): boolean;
        build_filenamev(parts: string[]): string;
    };
    export default GLib;
}

declare module 'gi://Gio' {
    const Gio: {
        File: {
            new_for_path(path: string): {
                load_contents(cancellable: null): [boolean, Uint8Array, string | null];
            };
        };
    };
    export default Gio;
}

declare module 'gi://Meta' {
    const Meta: {
        is_wayland_compositor(): boolean;
        WindowClientType: {WAYLAND: number};
        WindowType: {NORMAL: number};
        MaximizeFlags: {BOTH: number};
    };
    export default Meta;
}

declare module 'gi://Shell' {
    const Shell: {
        util_set_hidden_from_pick(actor: ShellActor, hidden: boolean): void;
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
        readonly primaryMonitor: ShellRectangle | null;
    };
}
