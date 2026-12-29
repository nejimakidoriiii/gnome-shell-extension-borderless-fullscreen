(async () => {
    const {default: Clutter} = await import('gi://Clutter');
    const {default: GLib} = await import('gi://GLib');
    const Main = await import('resource:///org/gnome/shell/ui/main.js');
    const layout = Main.layoutManager;
    const seat = global.stage.context.get_backend().get_default_seat();
    const keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    const pointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const rect = ({x, y, width, height}) => [x, y, width, height];
    const id = w => w?.get_stable_sequence() ?? null;
    const windows = () => global.get_window_actors().map(actor => actor.meta_window).filter(Boolean);
    const describe = w => ({
        id: id(w), title: w.get_title(), app: w.get_wm_class(),
        frame: rect(w.get_frame_rect()), buffer: rect(w.get_buffer_rect()),
        maximized: w.get_maximized(), fullscreen: w.is_fullscreen(),
    });
    const windowById = wanted => {
        const w = windows().find(w => id(w) === wanted);
        if (!w)
            throw new Error(`Missing window ${wanted}`);
        return w;
    };
    let events = [];
    let sequence = 0;
    let observer = [];
    let strut = null;
    let diversion = null;
    let diverted = [];
    const initialWindows = new Map();
    function snapshot() {
        const box = layout.panelBox;
        const picked = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE,
            Math.floor(box.x + box.width / 2), Math.floor(box.y + box.height / 2));
        const m = layout.primaryMonitor;
        return {
            monitor: rect(m), work: rect(layout.getWorkAreaForMonitor(m.index)), barFrame: rect(box),
            focus: id(global.display.focus_window),
            input: global.stage.get_key_focus() || global.stage.get_grab_actor() ? null : id(global.display.focus_window),
            bar: {drawn: box.visible && box.opacity > 0, picked: picked !== null && box.contains(picked)},
            windows: windows().map(describe).sort((a, b) => a.id - b.id),
        };
    }
    function record(event, target = null) {
        const entry = {sequence: ++sequence, time_us: GLib.get_monotonic_time(), event, target, ...snapshot()};
        events.push(entry);
        return entry;
    }
    function connect(group, owner, signal, callback) {
        group.push([owner, owner.connect(signal, callback)]);
    }
    function disconnect(group) {
        for (const [owner, handler] of group.splice(0))
            owner.disconnect(handler);
    }
    global.display.connect('window-created', (_display, w) => {
        const group = [];
        connect(group, w, 'unmanaged', () => disconnect(group));
        connect(group, w, 'shown', () => {
            initialWindows.set(id(w), describe(w));
            disconnect(group);
        });
    });
    global.borderlessTest = {
        snapshot,
        initial: wanted => initialWindows.get(wanted) ?? null,
        paint() {
            return new Promise(resolve => {
                const signal = global.stage.connect('after-paint', () => {
                    global.stage.disconnect(signal);
                    resolve(true);
                });
                global.stage.queue_redraw();
            });
        },
        activate(wanted) {
            Main.overview.hide();
            windowById(wanted).activate(global.display.get_current_time_roundtrip());
        },
        key(symbol) {
            keyboard.notify_keyval(GLib.get_monotonic_time(), symbol, Clutter.KeyState.PRESSED);
            keyboard.notify_keyval(GLib.get_monotonic_time(), symbol, Clutter.KeyState.RELEASED);
        },
        click(x, y, button) {
            pointer.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
            pointer.notify_button(GLib.get_monotonic_time(), button, Clutter.ButtonState.PRESSED);
            pointer.notify_button(GLib.get_monotonic_time(), button, Clutter.ButtonState.RELEASED);
        },
        start(geometry = true) {
            disconnect(observer);
            events = [];
            connect(observer, global.display, 'notify::focus-window', () => record('focus'));
            if (geometry) {
                connect(observer, global.display, 'workareas-changed', () => record('workareas-changed'));
                for (const w of windows()) {
                    for (const signal of ['position-changed', 'size-changed'])
                        connect(observer, w, signal, () => record(signal, id(w)));
                }
            } else {
                for (const signal of ['notify::opacity', 'notify::visible'])
                    connect(observer, layout.panelBox, signal, () => record(signal));
            }
            return record('baseline');
        },
        record,
        finish() {
            record('finish');
            disconnect(observer);
            return events;
        },
        resize(wanted) {
            const w = windowById(wanted);
            const r = w.get_frame_rect();
            w.move_resize_frame(true, r.x + 64, r.y + 64, r.width - 200, r.height - 180);
        },
        addStrut() {
            const {x, y, width, height} = layout.primaryMonitor;
            strut = new Clutter.Actor({x, y: y + height - 48, width, height: 48});
            layout.addChrome(strut, {affectsStruts: true, affectsInputRegion: false});
        },
        removeStrut() {
            layout.removeChrome(strut);
            strut.destroy();
            strut = null;
        },
        divert() {
            diverted = [];
            diversion = new Clutter.Actor({reactive: true});
            diversion.connect('key-press-event', (_actor, event) => {
                diverted.push(event.get_key_symbol());
                return Clutter.EVENT_STOP;
            });
            global.stage.add_child(diversion);
            global.stage.set_key_focus(diversion);
        },
        divertedKeys: () => diverted,
        restore() {
            global.stage.set_key_focus(null);
            diversion.destroy();
            diversion = null;
        },
        fullscreen(wanted) {
            windowById(wanted).make_fullscreen();
        },
    };
    return true;
})()
