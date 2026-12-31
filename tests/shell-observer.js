(async () => {
    const {default: Clutter} = await import('gi://Clutter');
    const {default: GLib} = await import('gi://GLib');
    const {default: GObject} = await import('gi://GObject');
    const {default: Meta} = await import('gi://Meta');
    const {default: Shell} = await import('gi://Shell');
    const Main = await import('resource:///org/gnome/shell/ui/main.js');
    const {AppSwitcherPopup, WindowSwitcherPopup} = await import('resource:///org/gnome/shell/ui/altTab.js');
    const {Workspace} = await import('resource:///org/gnome/shell/ui/workspace.js');
    const {WorkspaceThumbnail} = await import('resource:///org/gnome/shell/ui/workspaceThumbnail.js');
    const {ExtensionState} = await import('resource:///org/gnome/shell/misc/extensionUtils.js');
    const layout = Main.layoutManager;
    const seat = global.stage.context.get_backend().get_default_seat();
    const keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    const pointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const rect = ({x, y, width, height}) => [x, y, width, height];
    const id = w => w?.get_stable_sequence() ?? null;
    const windows = () => global.get_window_actors().map(actor => actor.meta_window).filter(Boolean);
    const active = () => global.workspace_manager.get_active_workspace();
    const inputWindow = () => Main.overview.visible || global.stage.get_key_focus() || global.stage.get_grab_actor()
        ? null : id(global.display.focus_window);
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
    const keySignals = ['position-changed', 'size-changed', 'notify::maximized-horizontally',
        'notify::maximized-vertically', 'notify::fullscreen', 'notify::minimized'];
    const describe = w => ({
        id: id(w), pid: w.get_pid(), title: w.get_title(), app: w.get_wm_class(),
        frame: rect(w.get_frame_rect()), buffer: rect(w.get_buffer_rect()),
        maximized: w.get_maximized(), fullscreen: w.is_fullscreen(),
        minimized: w.minimized, listed: !w.skip_taskbar,
        workspace: w.get_workspace().index(), sticky: w.is_on_all_workspaces(), output: w.get_monitor(),
    });
    function snapshot() {
        const box = layout.panelBox;
        const picked = panelPick();
        const m = layout.primaryMonitor;
        const focus = id(global.display.focus_window);
        const [x, y] = global.get_pointer();
        return {
            monitor: rect(m), work: rect(layout.getWorkAreaForMonitor(m.index)), barFrame: rect(box),
            primary: layout.primaryIndex, outputs: layout.monitors.map(rect),
            pointer_monitor: layout.monitors.findIndex(monitor => x >= monitor.x && x < monitor.x + monitor.width &&
                y >= monitor.y && y < monitor.y + monitor.height),
            workspace: active().index(), focus,
            input: inputWindow(),
            bar: {drawn: box.visible && box.opacity > 0, picked: picked !== null && box.contains(picked)},
            windows: windows().map(describe).sort((a, b) => a.id - b.id),
        };
    }

    global.display.connect('window-created', (_display, w) => {
        for (const signal of ['shown', 'notify::fullscreen', 'notify::maximized-horizontally', 'notify::maximized-vertically'])
            w.connect(signal, () => history.push({signal, ...describe(w)}));
    });
    const keyval = (name, state) => {
        const symbol = Clutter[`KEY_${name}`];
        if (!Number.isInteger(symbol))
            throw new Error(`Unknown test key ${name}`);
        keyboard.notify_keyval(GLib.get_monotonic_time(), symbol, state);
    };
    const afterPaint = () => new Promise(resolve => {
        const signal = global.stage.connect('after-paint', () => {
            global.stage.disconnect(signal);
            resolve();
        });
        global.stage.queue_redraw();
    });
    const overviewControls = Main.overview._overview.controls;
    const painted = actor => actor.mapped && actor.get_paint_opacity() > 0;
    const descendants = function* (actor) {
        yield actor;
        for (const child of actor.get_children())
            yield* descendants(child);
    };
    const dashIcons = () => overviewControls.dash._box.get_children().map(item => item.child?._delegate)
        .filter(icon => icon?.app);
    const windowPreviews = () => [...descendants(overviewControls._workspacesDisplay)]
        .filter(actor => actor instanceof Workspace).flatMap(workspace => workspace._windows);
    function clickActor(actor) {
        const [x, y] = actor.get_transformed_position();
        const [width, height] = actor.get_transformed_size();
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + width / 2, y + height / 2);
        pointer.notify_button(GLib.get_monotonic_time(), 1, Clutter.ButtonState.PRESSED);
        pointer.notify_button(GLib.get_monotonic_time(), 1, Clutter.ButtonState.RELEASED);
        const m = layout.primaryMonitor;
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), m.x + m.width / 2, m.y + m.height / 2);
    }
    function overviewFrame() {
        const previews = windowPreviews();
        const thumbnails = overviewControls._thumbnailsBox._thumbnails.flatMap(thumbnail => thumbnail._windows);
        return {
            time_us: GLib.get_monotonic_time(),
            input: inputWindow(),
            previews: previews.filter(painted).map(preview => id(preview.metaWindow)),
            thumbnails: thumbnails.filter(painted).map(clone => id(clone.metaWindow)),
            dash: dashIcons().filter(painted).map(icon => ({app: icon.app.get_id(), running: painted(icon._dot)})),
        };
    }
    const switcherCandidates = popup => popup instanceof AppSwitcherPopup ?
        popup._items.map(item => item.cachedWindows.map(id)) : popup._items.map(item => [id(item.window)]);
    const highlightedWindow = popup => {
        const item = popup._items[popup._selectedIndex];
        return popup instanceof AppSwitcherPopup ?
            id(item?.cachedWindows[Math.max(0, popup._currentWindow)]) : id(item?.window);
    };
    function generateSwitcherCandidates() {
        const app = new AppSwitcherPopup();
        const windows = new WindowSwitcherPopup();
        try {
            return {time_us: GLib.get_monotonic_time(), input: snapshot().input,
                application: switcherCandidates(app), window: switcherCandidates(windows)};
        } finally {
            app.destroy();
            windows.destroy();
        }
    }
    let frameSignal = 0;
    let listFrames = [];
    let geometryTrace = null;
    let listSignals = [];
    let listHooks = [];
    let launchObservation = null;
    const recordListEvent = (event, values) => listFrames.push({
        event, time_us: GLib.get_monotonic_time(), input: inputWindow(), ...values,
    });
    const observeListSignal = (owner, signal, handler) => listSignals.push([owner, owner.connect(signal, handler)]);
    global.display.connect('window-created', (_display, w) => {
        if (!launchObservation)
            return;
        const {appId, clients} = launchObservation;
        const observe = signal => {
            const app = w.get_wm_class();
            const owned = w.get_client_type() === Meta.WindowClientType.WAYLAND &&
                clients.some(client => client.owns_window(w));
            recordListEvent('launch-window', {signal, window: id(w), app, owned, identifiable: owned && app === appId});
        };
        observe('window-created');
        for (const signal of ['notify::wm-class', 'shown'])
            observeListSignal(w, signal, () => observe(signal));
    });
    function observeMethod(prototype, name, record, before = false) {
        const original = prototype[name];
        const own = Object.hasOwn(prototype, name);
        prototype[name] = function (...args) {
            if (before)
                record(this);
            const result = original.apply(this, args);
            if (!before)
                record(this);
            return result;
        };
        listHooks.push(() => {
            if (own)
                prototype[name] = original;
            else
                delete prototype[name];
        });
    }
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
        pointAt(index) {
            const m = layout.monitors[index];
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), m.x + m.width / 2, m.y + m.height / 2);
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
        resize(wanted) {
            const w = windowById(wanted);
            const r = w.get_frame_rect();
            w.move_resize_frame(true, r.x + 60, r.y + 60, r.width - 200, r.height - 180);
        },
        async observeShortcut(wanted, modifier, name) {
            const w = windowById(wanted);
            const sample = () => ({time_us: GLib.get_monotonic_time(), input: snapshot().input,
                active_workspace: active().index(), ...describe(w)});
            const events = [];
            const signals = keySignals.map(signal => w.connect(signal, () => events.push({signal, ...sample()})));
            try {
                const before = sample();
                let held;
                keyval(modifier, Clutter.KeyState.PRESSED);
                keyval(name, Clutter.KeyState.PRESSED);
                try {
                    await afterPaint();
                    held = sample();
                } finally {
                    keyval(name, Clutter.KeyState.RELEASED);
                    keyval(modifier, Clutter.KeyState.RELEASED);
                }
                await afterPaint();
                return {before, held, after: sample(), events};
            } finally {
                signals.forEach(signal => w.disconnect(signal));
            }
        },
        startGeometryTrace(wanted) {
            const window = windowById(wanted);
            const events = [];
            const record = signal => events.push({signal, time_us: GLib.get_monotonic_time(), ...describe(window)});
            const signals = keySignals.map(signal => window.connect(signal, () => record(signal)));
            const frame = global.stage.connect('after-paint', () => record('after-paint'));
            geometryTrace = {window, events, signals, frame, record};
            record('begin');
        },
        stopGeometryTrace() {
            const {window, events, signals, frame, record} = geometryTrace;
            record('end');
            global.stage.disconnect(frame);
            signals.forEach(signal => window.disconnect(signal));
            geometryTrace = null;
            return events;
        },
        prepareMaximized(wanted, maximized) {
            const window = windowById(wanted);
            if (maximized)
                window.maximize(Meta.MaximizeFlags.BOTH);
            else
                window.unmaximize(Meta.MaximizeFlags.BOTH);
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
        overviewReady() { return Main.overview.visible && !Main.overview.animationInProgress; },
        overviewVisible() { return Main.overview.visible; },
        async overviewFrames(app, preview = null, workspace = null) {
            const frames = [];
            const signal = global.stage.connect('after-paint', () => frames.push(overviewFrame()));
            const wait = name => new Promise(resolve => {
                const handler = Main.overview.connect(name, () => {
                    Main.overview.disconnect(handler);
                    resolve();
                });
            });
            try {
                const shown = wait('shown');
                Main.overview.show();
                await shown;
                await afterPaint();
                const settled = overviewFrame();
                const hidden = wait('hidden');
                let thumbnail = null;
                let selectedWorkspace = null;
                if (workspace !== null) {
                    thumbnail = await this.selectWorkspaceThumbnail(workspace);
                    selectedWorkspace = active().index();
                    Main.overview.hide();
                } else if (app === null && preview === null) {
                    Main.overview.hide();
                } else {
                    try {
                        this.clickOverviewWindow(app, preview);
                    } catch (error) {
                        Main.overview.hide();
                        await hidden;
                        throw error;
                    }
                }
                await hidden;
                return {frames, settled, selected: id(global.display.focus_window), selectedWorkspace, thumbnail};
            } finally {
                global.stage.disconnect(signal);
            }
        },
        async selectWorkspaceThumbnail(index) {
            const box = overviewControls._thumbnailsBox;
            const thumbnail = box._thumbnails.find(item =>
                item.metaWorkspace.index() === index && painted(item));
            if (!thumbnail)
                throw new Error(`Missing visible workspace thumbnail: ${index}`);
            const [x, y] = thumbnail.get_transformed_position();
            const [width, height] = thumbnail.get_transformed_size();
            const point = [Math.floor(x + width / 2), Math.floor(y + height / 2)];
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), ...point);
            await afterPaint();
            const picked = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, ...point);
            const time_us = GLib.get_monotonic_time();
            const windows = thumbnail._windows.map(clone => id(clone.metaWindow));
            if (!picked || !box.contains(picked))
                throw new Error(`Workspace thumbnail pick missed: ${point}, ${picked}`);
            pointer.notify_button(time_us, 1, Clutter.ButtonState.PRESSED);
            pointer.notify_button(GLib.get_monotonic_time(), 1, Clutter.ButtonState.RELEASED);
            await afterPaint();
            return {workspace: index, windows, time_us, point, picked: picked.toString()};
        },
        openSwitcher(binding) {
            const popup = binding === 'switch-applications' ? new AppSwitcherPopup() : new WindowSwitcherPopup();
            switcher = popup;
            popup.connect('destroy', () => {
                if (switcher === popup)
                    switcher = null;
            });
            return popup.show(false, binding, 0);
        },
        switcherCandidates() { return switcherCandidates(switcher); },
        switcherDrawn() { return painted(switcher); },
        hasOpenSwitcher() { return switcher !== null; },
        overviewContent: overviewFrame,
        paintFrame: afterPaint,
        startListTrace(appId = null) {
            listFrames = [];
            const record = recordListEvent;
            const connect = observeListSignal;
            if (appId !== null) {
                const clients = [];
                launchObservation = {appId, clients};
                observeMethod(Meta.WaylandClient.prototype, 'spawnv', client => clients.push(client));
            }
            const existingSwitchers = () => Main.uiGroup.get_children()
                .filter(popup => popup instanceof AppSwitcherPopup || popup instanceof WindowSwitcherPopup)
                .map(popup => ({kind: popup instanceof AppSwitcherPopup ? 'application' : 'window',
                    drawn: painted(popup), candidates: switcherCandidates(popup)}));
            const sampleCandidates = (event, values) => {
                record(event, values);
                Object.assign(listFrames.at(-1), {generated: generateSwitcherCandidates(), switchers: existingSwitchers()});
            };
            const observeWindow = w => {
                for (const signal of ['notify::wm-class', 'shown', 'notify::minimized']) {
                    connect(w, signal, () => sampleCandidates(signal, {
                        window: id(w), app: w.get_wm_class(), title: w.get_title(),
                        minimized: w.minimized, listed: !w.skip_taskbar,
                    }));
                }
            };
            connect(global.display, 'window-created', (_display, w) => {
                sampleCandidates('window-created', {window: id(w), app: w.get_wm_class(), listed: !w.skip_taskbar});
                observeWindow(w);
            });
            connect(global.display, 'notify::focus-window', () => {
                const window = id(global.display.focus_window);
                const candidates = global.display.get_tab_list(Meta.TabList.NORMAL_ALL, null);
                const generated = candidates.every(candidate => candidate.get_compositor_private()) ?
                    generateSwitcherCandidates() : null;
                record('focus-window', {window, generated});
            });
            for (const signal of ['notify::key-focus', 'notify::is-grabbed'])
                connect(global.stage, signal, () => record(signal));
            for (const signal of ['showing', 'shown', 'hiding', 'hidden'])
                connect(Main.overview, signal, () => record(`overview-${signal}`));
            connect(Main.extensionManager, 'extension-state-changed', (_manager, extension) => {
                const active = extension.state === ExtensionState.ACTIVE;
                record('extension-state-changed', {uuid: extension.uuid, active, switchers: existingSwitchers()});
            });
            windows().forEach(observeWindow);
            for (const [prototype, area] of [[Workspace.prototype, 'preview'], [WorkspaceThumbnail.prototype, 'thumbnail']]) {
                for (const method of ['_addWindowClone', '_doRemoveWindow']) {
                    observeMethod(prototype, method, workspace =>
                        record(area, {operation: method, candidates: workspace._windows.map(item => id(item.metaWindow))}));
                }
            }
            for (const signal of ['child-added', 'child-removed']) {
                connect(overviewControls.dash._box, signal, () => record('dash', {
                    operation: signal, icons: dashIcons().map(icon => icon.app.get_id()),
                }));
            }
            connect(Shell.AppSystem.get_default(), 'app-state-changed', (_system, app) => record('dash-app-state', {
                app: app.get_id(), running: app.state === Shell.AppState.RUNNING,
            }));
            for (const Popup of [AppSwitcherPopup, WindowSwitcherPopup]) {
                for (const method of ['show', '_select']) {
                    observeMethod(Popup.prototype, method, popup => record('switcher', {
                        kind: Popup === AppSwitcherPopup ? 'application' : 'window',
                        operation: method, candidates: switcherCandidates(popup),
                    }));
                }
                observeMethod(Popup.prototype, '_finish', popup => record('switcher-selection', {
                    kind: Popup === AppSwitcherPopup ? 'application' : 'window',
                    window: highlightedWindow(popup),
                }), true);
            }
            frameSignal = global.stage.connect('after-paint', () => {
                listFrames.push({...overviewFrame(), switchers: existingSwitchers()});
            });
        },
        listMark(operation) {
            const time_us = GLib.get_monotonic_time();
            listFrames.push({operation, time_us, input: inputWindow(), focus: id(global.display.focus_window)});
            return time_us;
        },
        firstShown(title) {
            return listFrames.find(entry => entry.event === 'shown' && entry.title === title);
        },
        createdWindow() {
            return listFrames.find(entry => entry.event === 'window-created');
        },
        identifiedWindow(wanted) {
            return listFrames.find(entry => entry.event === 'launch-window' && entry.window === wanted && entry.identifiable);
        },
        async stopListTrace() {
            await afterPaint();
            global.stage.disconnect(frameSignal);
            for (const [owner, signal] of listSignals.splice(0)) {
                if (owner instanceof Meta.Window && !GObject.signal_handler_is_connected(owner, signal))
                    continue;
                owner.disconnect(signal);
            }
            for (const restore of listHooks.splice(0).reverse())
                restore();
            launchObservation = null;
            return listFrames;
        },
        async overviewOnWindowCreation(symbol, app = null) {
            const created = new Promise((resolve, reject) => {
                const handler = global.display.connect('window-created', (_display, window) => {
                    global.display.disconnect(handler);
                    GLib.source_remove(timeout);
                    resolve({id: id(window), time_us: GLib.get_monotonic_time()});
                });
                const timeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
                    global.display.disconnect(handler);
                    reject(new Error('No window was created after the dedicated shortcut'));
                    return GLib.SOURCE_REMOVE;
                });
            });
            const before = generateSwitcherCandidates();
            this.key(symbol);
            const window = await created;
            this.listMark('open Overview during launch');
            return {window, before, ...await this.overviewFrames(app)};
        },
        async overviewWithShortcut(symbol, wanted, {binding, app = null, preview = null, workspace = null} = {}) {
            const window = windowById(wanted);
            const before = window.minimized;
            const prior = generateSwitcherCandidates();
            const changed = new Promise((resolve, reject) => {
                const handler = window.connect('notify::minimized', () => {
                    window.disconnect(handler);
                    GLib.source_remove(timeout);
                    try {
                        resolve(generateSwitcherCandidates());
                    } catch (error) {
                        reject(error);
                    }
                });
                const timeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
                    window.disconnect(handler);
                    reject(new Error(`Shortcut did not change minimized state for ${wanted}`));
                    return GLib.SOURCE_REMOVE;
                });
            });
            this.key(symbol);
            const transition = await changed;
            if (window.minimized === before)
                throw new Error(`Shortcut did not change minimized state for ${wanted}`);
            const presentation = await (binding === undefined ?
                this.overviewFrames(app, preview, workspace) : this.selectFromSwitcher(binding, true));
            return {...presentation, prior, transition, settledCandidates: generateSwitcherCandidates()};
        },
        closeSwitcher() {
            if (switcher !== null)
                switcher.destroy();
            switcher = null;
        },
        async selectFromSwitcher(binding, allowEmpty, opened = null) {
            const apps = binding === 'switch-applications';
            const popup = opened ?? (apps ? new AppSwitcherPopup() : new WindowSwitcherPopup());
            let destroyed = false;
            popup.connect('destroy', () => { destroyed = true; });
            const sample = () => ({
                time_us: GLib.get_monotonic_time(),
                input: inputWindow(),
                candidates: switcherCandidates(popup),
                highlighted: highlightedWindow(popup),
                drawn: painted(popup),
            });
            const press = key => {
                keyval(key, Clutter.KeyState.PRESSED);
                keyval(key, Clutter.KeyState.RELEASED);
            };
            const frames = [];
            const signal = global.stage.connect('after-paint', () => {
                if (!destroyed)
                    frames.push(sample());
            });
            try {
                if (opened === null && !popup.show(false, binding, 0)) {
                    const initial = sample();
                    if (allowEmpty && initial.candidates.length === 0) {
                        await afterPaint();
                        return {initial, frames, selected: null};
                    }
                    throw new Error(`Switcher did not open: ${binding}`);
                }
                const initial = sample();
                if (!popup.opacity) {
                    await new Promise(resolve => {
                        const ready = popup.connect('notify::opacity', () => {
                            if (popup.opacity) {
                                popup.disconnect(ready);
                                resolve();
                            }
                        });
                    });
                }
                if (apps)
                    press('Down');
                press('Right');
                await afterPaint();
                const advanced = sample();
                press('Return');
                await afterPaint();
                return {initial, advanced, frames, selected: id(global.display.focus_window)};
            } finally {
                global.stage.disconnect(signal);
                if (!destroyed)
                    popup.destroy();
            }
        },
        async finishOpenSwitcher(binding) {
            const popup = switcher;
            switcher = null;
            return this.selectFromSwitcher(binding, false, popup);
        },
        clickOverviewWindow(app, preview) {
            const target = app === null ? windowPreviews().find(item => id(item.metaWindow) === preview && painted(item)) :
                dashIcons().find(item => item.app.get_id() === app && painted(item));
            if (!target)
                throw new Error(`Missing visible Overview target: ${app ?? preview}`);
            this.listMark('click Overview target');
            clickActor(target);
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
