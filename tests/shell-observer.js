(async () => {
    const {default: Clutter} = await import('gi://Clutter');
    const {default: GLib} = await import('gi://GLib');
    const {default: Meta} = await import('gi://Meta');
    const Main = await import('resource:///org/gnome/shell/ui/main.js');
    const {AppSwitcherPopup, WindowSwitcherPopup} = await import('resource:///org/gnome/shell/ui/altTab.js');
    const {Workspace} = await import('resource:///org/gnome/shell/ui/workspace.js');
    const layout = Main.layoutManager;
    const seat = global.stage.context.get_backend().get_default_seat();
    const keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    const pointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const rect = ({x, y, width, height}) => [x, y, width, height];
    const id = w => w?.get_stable_sequence() ?? null;
    const windows = () => global.get_window_actors().map(actor => actor.meta_window).filter(Boolean);
    const active = () => global.workspace_manager.get_active_workspace();
    const windowById = wanted => {
        const w = windows().find(w => id(w) === wanted);
        if (!w)
            throw new Error(`Missing observed window ${wanted}`);
        return w;
    };
    const panelPick = () => {
        const box = layout.panelBox;
        return global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE,
            Math.floor(box.x + box.width / 2), Math.floor(box.y + box.height / 2));
    };
    const history = [];
    const describe = w => ({
        id: id(w), pid: w.get_pid(), title: w.get_title(), app: w.get_wm_class(),
        frame: rect(w.get_frame_rect()), buffer: rect(w.get_buffer_rect()),
        maximized: w.get_maximized(), fullscreen: w.is_fullscreen(),
        minimized: w.minimized, listed: !w.skip_taskbar,
        workspace: w.get_workspace().index(), sticky: w.is_on_all_workspaces(),
    });
    function snapshot() {
        const box = layout.panelBox;
        const picked = panelPick();
        const m = layout.primaryMonitor;
        const focus = id(global.display.focus_window);
        return {
            monitor: rect(m), work: rect(layout.getWorkAreaForMonitor(m.index)), barFrame: rect(box),
            workspace: active().index(), focus,
            input: Main.overview.visible || global.stage.get_key_focus() || global.stage.get_grab_actor() ? null : focus,
            bar: {drawn: box.visible && box.opacity > 0, picked: picked !== null && box.contains(picked)},
            windows: windows().map(describe).sort((a, b) => a.id - b.id),
        };
    }

    global.display.connect('window-created', (_display, w) => {
        for (const signal of ['shown', 'notify::fullscreen', 'notify::maximized-horizontally', 'notify::maximized-vertically'])
            w.connect(signal, () => history.push({signal, ...describe(w)}));
    });
    let conflict = Meta.KeyBindingAction.NONE;
    let switcher = null;
    global.borderlessTest = {
        snapshot,
        async displayIdentification() {
            const {default: Gio} = await import('gi://Gio');
            const service = 'org.gnome.Mutter.DisplayConfig';
            const state = await new Promise((resolve, reject) => {
                Gio.DBus.session.call(service, '/org/gnome/Mutter/DisplayConfig', service,
                    'GetCurrentState', null, null, Gio.DBusCallFlags.NONE, 3000, null, (connection, result) => {
                        try {
                            resolve(connection.call_finish(result).deep_unpack());
                        } catch (error) {
                            reject(error);
                        }
                    });
            });
            const manager = global.backend.get_monitor_manager();
            const locate = name => ({name, index: manager.get_monitor_for_connector(name)});
            return {
                stage: global.stage.peek_stage_views().map(view => locate(view.name)),
                dbus: state[2].flatMap(([, , , , , specs]) => specs.map(([name]) => locate(name))),
                monitors: layout.monitors.map(monitor => monitor.index),
            };
        },
        history: wanted => history.filter(entry => entry.id === wanted),
        lists() {
            const app = new AppSwitcherPopup();
            const window = new WindowSwitcherPopup();
            const workspace = new Workspace(active(), layout.primaryIndex, Main.overview._overview.controls._stateAdjustment);
            try {
                return {
                    app: app._items.map(item => item.cachedWindows.map(id)),
                    window: window._items.map(item => id(item.window)),
                    overview: workspace._windows.map(preview => id(preview.metaWindow)),
                };
            } finally {
                app.destroy();
                window.destroy();
                workspace.destroy();
            }
        },
        focus(wanted) { windowById(wanted).activate(global.display.get_current_time_roundtrip()); },
        close(wanted) { windowById(wanted).delete(global.display.get_current_time_roundtrip()); },
        minimize(wanted) { windowById(wanted).minimize(); },
        resize(wanted) {
            const w = windowById(wanted);
            const r = w.get_frame_rect();
            w.move_resize_frame(true, r.x + 60, r.y + 60, r.width - 200, r.height - 180);
        },
        superArrow(arrow) {
            const symbol = Clutter[`KEY_${arrow}`];
            keyboard.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Super_L, Clutter.KeyState.PRESSED);
            keyboard.notify_keyval(GLib.get_monotonic_time(), symbol, Clutter.KeyState.PRESSED);
            keyboard.notify_keyval(GLib.get_monotonic_time(), symbol, Clutter.KeyState.RELEASED);
            keyboard.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Super_L, Clutter.KeyState.RELEASED);
        },
        workspace(index) {
            global.workspace_manager.get_workspace_by_index(index).activate(global.display.get_current_time_roundtrip());
        },
        overview(visible) {
            if (visible)
                Main.overview.show();
            else
                Main.overview.hide();
        },
        openSwitcher(binding) {
            switcher = binding === 'switch-applications' ? new AppSwitcherPopup() : new WindowSwitcherPopup();
            return switcher.show(false, binding, 0);
        },
        closeSwitcher() {
            switcher.destroy();
            switcher = null;
        },
        openMenu() { Main.panel.toggleCalendar(); },
        closeMenu() { Main.panel.statusArea.dateMenu.menu.close(); },
        menuState() {
            return {
                open: Main.panel.statusArea.dateMenu.menu.isOpen,
                keyFocus: global.stage.get_key_focus()?.toString() ?? null,
                grab: global.stage.get_grab_actor()?.toString() ?? null,
            };
        },
        key(symbol) {
            keyboard.notify_keyval(GLib.get_monotonic_time(), symbol, Clutter.KeyState.PRESSED);
            keyboard.notify_keyval(GLib.get_monotonic_time(), symbol, Clutter.KeyState.RELEASED);
        },
        clickPanel() {
            const {x, y, width, height} = layout.panelBox;
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + width / 2, y + height / 2);
            pointer.notify_button(GLib.get_monotonic_time(), 1, Clutter.ButtonState.PRESSED);
            pointer.notify_button(GLib.get_monotonic_time(), 1, Clutter.ButtonState.RELEASED);
        },
        conflict(shortcut) {
            conflict = global.display.grab_accelerator(shortcut, Meta.KeyBindingFlags.NONE);
            return conflict !== Meta.KeyBindingAction.NONE;
        },
        releaseConflict() {
            global.display.ungrab_accelerator(conflict);
            conflict = Meta.KeyBindingAction.NONE;
        },
    };
    return true;
})()
