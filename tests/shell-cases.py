import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import time
from urllib.parse import unquote


def require(condition, detail):
    if not condition:
        raise AssertionError(detail)


def poll(label, read, accept=bool):
    deadline = time.monotonic() + 8
    while True:
        value = read()
        if accept(value):
            return value
        if time.monotonic() >= deadline:
            raise AssertionError(f"{label}: {value!r}")
        time.sleep(0.05)


def log(case, **fields):
    print(json.dumps(dict(case=case, time_ns=time.monotonic_ns(), **fields)), flush=True)


class Session:
    def __init__(self, root, uuid, resize, decoration):
        self.root = root
        self.uuid = uuid
        self.options = ["-o", f"main.resize-by-cells={resize}", "-o", f"csd.preferred={decoration}"]
        self.clients = {}
        self.serial = 0

    def command(self, *args):
        return subprocess.check_output(args, stdin=subprocess.DEVNULL, timeout=5, text=True).strip()

    def evaluate(self, expression):
        script = f"(async () => encodeURIComponent(JSON.stringify((await ({expression})) ?? null)))()"
        reply = self.command("gdbus", "call", "--timeout", "4", "--session", "--dest", "org.gnome.Shell",
                             "--object-path", "/org/gnome/Shell", "--method", "org.gnome.Shell.Eval", script)
        require(reply.startswith("(true, '") and reply.endswith("')"), (expression, reply))
        return json.loads(unquote(json.loads(reply[8:-2])))

    def shell(self, invocation):
        return self.evaluate(f"global.borderlessTest.{invocation}")

    def extension(self, enabled):
        self.command("gnome-extensions", "enable" if enabled else "disable", self.uuid)
        desired = "ACTIVE" if enabled else "INACTIVE"
        poll(desired, lambda: self.command("gnome-extensions", "info", self.uuid),
             lambda info: f"State: {desired}" in info)

    def launch(self, name, maximized=False, app="foot", options=(), mouse=False):
        self.serial += 1
        title = f"{name}-{self.serial}"
        trace = Path.home() / f"{title}.jsonl"
        flags = ["--maximized"] if maximized else []
        env = dict(os.environ, WAYLAND_DEBUG="client")
        with (Path.home() / f"{title}.foot.log").open("w") as output:
            process = subprocess.Popen(["foot", *flags, "--app-id", app, "--title", title, *self.options, *options,
                                        sys.executable, str(self.root / "observe-terminal.py"), str(trace),
                                        *(["--mouse"] if mouse else [])],
                                       stdin=subprocess.DEVNULL, stdout=output, stderr=output, env=env)
        self.clients[title] = (process, trace)
        def locate():
            require(process.poll() is None, (title, process.returncode))
            return next((w for w in self.shell("snapshot()")["windows"] if w["title"] == title), None)
        window = poll(title, locate)
        ready = poll(f"{title} PTY ready", lambda: self.terminal(title),
                     lambda entries: entries and entries[0]["event"] == "ready")
        require(window["app"] == app and min(grid(ready[0])) > 0, (window, ready))
        log("window", title=title, id=window["id"], app=app, pid=ready[0]["pid"])
        return title, window["id"]

    def terminal(self, title):
        _, trace = self.clients[title]
        if not trace.exists():
            return []
        return [json.loads(line) for line in trace.read_text().splitlines(keepends=True) if line.endswith("\n")]

    def sample(self, title):
        entries = self.terminal(title)
        os.kill(entries[0]["pid"], signal.SIGUSR1)
        return poll(f"{title} sample", lambda: next((event for event in self.terminal(title)[len(entries):]
                                                    if event["event"] == "sample"), None))

    def focus(self, client):
        self.shell(f"activate({client[1]})")
        return poll(f"input to {client[0]}", lambda: self.shell("snapshot()"),
                    lambda snapshot: snapshot["input"] == client[1])

    def press(self, client, key, peers):
        before = {title: len(self.terminal(title)) for title, _ in peers}
        self.shell(f"key({ord(key)})")
        def received():
            return {title: [e for e in self.terminal(title)[before[title]:] if e["event"] == "input"]
                    for title, _ in peers}
        events = poll(f"key {key}", received, lambda values: any(values.values()))
        actual = {title: "".join(e["bytes_hex"] for e in entries) for title, entries in events.items() if entries}
        require(actual == {client[0]: key.encode().hex()}, (client, actual))
        log("keyboard", expected=client, received=events)

    def close(self, client):
        title, wanted = client
        self.terminate(title)
        poll(f"close {title}", lambda: self.shell("snapshot()"),
             lambda snapshot: all(w["id"] != wanted for w in snapshot["windows"]))

    def terminate(self, title):
        process, _ = self.clients[title]
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=3)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=3)


def window(snapshot, client):
    return next(w for w in snapshot["windows"] if w["id"] == client[1])


def placed(snapshot, client):
    w = window(snapshot, client)
    return w["frame"] == snapshot["monitor"] and not w["maximized"] and not w["fullscreen"]


def grid(event):
    return event["rows"], event["columns"]


HIDDEN = {"drawn": False, "picked": False}


def s1(session):
    config = Path(os.environ["XDG_CONFIG_HOME"]) / "gnome-shell-extension-borderless-fullscreen/config.json"
    registration = config.read_bytes()
    session.extension(False)
    target = session.launch("S1-foot")
    unregistered = session.launch("S1-other", app="borderless-test-unregistered")
    peers = [target, unregistered]
    session.focus(unregistered)
    session.shell("paint()")
    before = session.shell("snapshot()")
    standard_bar = before["bar"]
    log("S1 before enable", state=before)
    require(standard_bar == {"drawn": True, "picked": True}, before)
    for client in peers:
        w = window(before, client)
        require(not w["fullscreen"] and not w["maximized"] and w["frame"] != before["monitor"], w)

    def input_to(label, client, key, bar):
        session.focus(client)
        session.press(client, key, peers)
        session.shell("paint()")
        state = session.shell("snapshot()")
        log(f"S1 {label}", state=state, client=client)
        require(state["input"] == client[1] and state["bar"] == bar, state)
        actual = window(state, unregistered)
        original = window(before, unregistered)
        require(all(actual[key] == original[key] for key in ("frame", "maximized", "fullscreen")), state)
        return state

    def initial(client):
        w = poll("S1 window when shown", lambda: session.shell(f"initial({client[1]})"))
        log("S1 when shown", window=w)
        require(not w["fullscreen"] and not w["maximized"] and w["frame"] != before["monitor"], w)
        return w

    try:
        session.extension(True)
        session.focus(target)
        poll("S1 initial registered window placed", lambda: session.shell("snapshot()"),
             lambda s: placed(s, target) and s["bar"] == HIDDEN)
        for client, key in [(target, "a"), (unregistered, "b"), (target, "c")]:
            state = input_to("initial registration", client, key, HIDDEN if client == target else standard_bar)
            require(placed(state, target), state)

        config.write_text('{"app-ids":[]}\n', encoding="utf-8")
        log("S1 user edit", path=str(config), contents=config.read_text(encoding="utf-8"))
        require(placed(input_to("empty edit, original foot still controlled", target, "d", HIDDEN), target),
                "S1 original foot lost placement before re-enable")
        after_edit = session.launch("S1-foot-after-edit")
        peers.append(after_edit)
        initial(after_edit)
        session.focus(after_edit)
        poll("S1 still places new foot after edit", lambda: session.shell("snapshot()"),
             lambda s: placed(s, after_edit) and s["bar"] == HIDDEN)
        require(placed(input_to("empty edit, new foot still controlled", after_edit, "e", HIDDEN), after_edit),
                "S1 new foot lost placement before re-enable")

        session.extension(False)
        session.extension(True)
        for client, key in [(target, "f"), (after_edit, "g")]:
            state = input_to("empty re-enable, old foot no longer suppresses bar", client, key, standard_bar)
            require(placed(state, client), state)
        after_empty = session.launch("S1-foot-after-empty")
        peers.append(after_empty)
        normal = initial(after_empty)
        state = input_to("empty re-enable, new foot is excluded", after_empty, "h", standard_bar)
        require(window(state, after_empty)["frame"] == normal["frame"] and not placed(state, after_empty), state)

        config.write_bytes(registration)
        log("S1 user edit", path=str(config), contents=config.read_text(encoding="utf-8"))
        state = input_to("restored JSON, still enabled with empty registration", after_empty, "i", standard_bar)
        require(window(state, after_empty)["frame"] == normal["frame"], state)
        session.extension(False)
        session.extension(True)
        session.focus(after_empty)
        poll("S1 restored registration places existing foot", lambda: session.shell("snapshot()"),
             lambda s: all(placed(s, client) for client in (target, after_edit, after_empty)) and s["bar"] == HIDDEN)
        state = input_to("restored registration after re-enable", after_empty, "j", HIDDEN)
        require(all(placed(state, client) for client in (target, after_edit, after_empty)), state)
        input_to("unregistered after restore", unregistered, "k", standard_bar)
    finally:
        config.write_bytes(registration)
    session.extension(False)
    for client in peers:
        session.close(client)


def v2(session):
    session.extension(False)
    standard = session.shell("snapshot()")
    for existing, maximized in [(True, False), (True, True), (False, False), (False, True)]:
        if not existing:
            session.extension(True)
        client = session.launch("V2", maximized)
        if existing:
            before = window(session.focus(client), client)
        else:
            before = poll("state when shown", lambda: session.shell(f"initial({client[1]})"))
        require(before["maximized"] == (3 if maximized else 0) and not before["fullscreen"], before)
        require(before["frame"] != standard["monitor"], (before, standard))
        if existing:
            session.extension(True)
        session.focus(client)
        after = poll("V2 placed and hidden", lambda: session.shell("snapshot()"),
                     lambda s: placed(s, client) and s["bar"] == HIDDEN)
        log("V2", existing=existing, maximized=maximized, before=before, after=after, standard_work=standard["work"])
        require(after["work"] == standard["work"], after)
        session.close(client)
        session.extension(False)


def v5(session):
    x = session.launch("X", True, "borderless-test-unregistered")
    standard = session.focus(x)
    session.extension(True)
    a, b = session.launch("A"), session.launch("B")
    peers = [x, a, b]
    session.focus(x)
    ready = poll("all initial placements", lambda: session.shell("snapshot()"),
                 lambda s: all(placed(s, client) for client in (a, b)) and window(s, x)["maximized"] == 3)
    require({w["id"] for w in ready["windows"]} == {client[1] for client in peers}, ready)
    session.shell("paint()")
    baseline = session.shell("start()")
    require(baseline["work"] == standard["work"], (baseline, standard))
    starts = {title: session.sample(title) for title, _ in peers}
    expected_keys = {title: "" for title, _ in peers}
    for key, client in zip("qwertyu", [x, a, b, x, b, a, x]):
        log("V5 before", key=key, terminal={title: session.sample(title) for title, _ in peers})
        session.shell(f'record("before-{key}", {client[1]})')
        session.focus(client)
        session.shell(f'record("during-{key}", {client[1]})')
        log("V5 during", key=key, terminal={title: session.sample(title) for title, _ in peers})
        session.press(client, key, peers)
        expected_keys[client[0]] += key.encode().hex()
        session.shell("paint()")
        after = session.shell(f'record("after-{key}", {client[1]})')
        require(after["input"] == client[1] and after["bar"] == (standard["bar"] if client == x else HIDDEN), after)
        log("V5 after", key=key, terminal={title: session.sample(title) for title, _ in peers})
    history = session.shell("finish()")
    log("V5 Shell", history=history)
    previous = baseline
    for entry in history:
        for field in ("work", "windows"):
            require(entry[field] == previous[field] == baseline[field], (field, entry))
        previous = entry
    for title, _ in peers:
        history = [e for e in session.terminal(title) if e["sequence"] >= starts[title]["sequence"]]
        log("V5 terminal", title=title, history=history)
        require("".join(e["bytes_hex"] for e in history if e["event"] == "input") == expected_keys[title], history)
        previous = starts[title]
        for event in history:
            require(grid(event) == grid(previous) == grid(starts[title]), (title, event))
            previous = event

    session.extension(False)
    before = session.shell("start()")
    initial = session.sample(a[0])
    session.shell(f"resize({a[1]})")
    poll("resize frame", lambda: session.shell("snapshot()"),
         lambda s: window(s, a)["frame"][2:] != window(before, a)["frame"][2:])
    resize_event = poll("PTY resize notification", lambda: next((e for e in session.terminal(a[0])
                        if e["sequence"] > initial["sequence"] and e["event"] == "resize" and grid(e) != grid(initial)), None))
    resized = session.shell("finish()")
    log("V5 resize control", initial=initial, terminal=resize_event, history=resized)
    require(any(e["target"] == a[1] and e["event"] == "size-changed"
                and window(e, a)["frame"][2:] != window(before, a)["frame"][2:] for e in resized), resized)
    require(any(e["target"] == a[1] and e["event"] == "position-changed"
                and window(e, a)["frame"][:2] != window(before, a)["frame"][:2] for e in resized), resized)

    before = session.shell("start()")
    session.shell("addStrut()")
    poll("changed work area", lambda: session.shell("snapshot()"), lambda s: s["work"] != before["work"])
    work = session.shell("finish()")
    log("V5 work-area control", history=work)
    require(any(e["event"] == "workareas-changed" and e["work"] != before["work"] for e in work), work)
    session.shell("removeStrut()")
    poll("restored work area", lambda: session.shell("snapshot()"), lambda s: s["work"] == before["work"])
    for client in peers:
        session.close(client)


def compare_foot_settings(session):
    session.extension(True)
    for setting, flags in [
        ("test baseline", ()),
        ("resize-by-cells=yes", ("-o", "main.resize-by-cells=yes")),
        ("preferred=server", ("-o", "csd.preferred=server")),
    ]:
        client = session.launch("V4-settings", options=flags)
        session.focus(client)
        trace = Path.home() / f"{client[0]}.foot.log"
        protocol = poll(f"{setting}: committed geometry", trace.read_text,
                        lambda text: text.count("set_window_geometry(") >= 2)
        session.shell("paint()")
        state = session.shell("snapshot()")
        log("V4 settings comparison", setting=setting, state=state, terminal=session.sample(client[0]),
            geometry=[line for line in protocol.splitlines() if "set_window_geometry(" in line])
        session.close(client)
    session.extension(False)


def v3_clicks(session):
    session.extension(True)
    client = session.launch("V3-clicks", mouse=True)
    session.focus(client)
    state = poll("V3 terminal placed", lambda: session.shell("snapshot()"),
                 lambda s: placed(s, client) and s["bar"] == HIDDEN)
    session.shell("paint()")
    x, y, width, height = state["barFrame"]
    for row in (y, y + height // 2, y + height - 1, y + height):
        for button in (1, 2, 3):
            before = len(session.terminal(client[0]))
            session.shell(f"click({x + width // 2}, {row}, {button})")

            def received():
                return b"".join(bytes.fromhex(event["bytes_hex"]) for event in session.terminal(client[0])[before:]
                                if event["event"] == "input")

            code = str(button - 1).encode()
            data = poll("V3 click received", received,
                        lambda data: re.fullmatch(rb"\x1b\[<" + code + rb";(\d+);(\d+)M\x1b\[<" +
                                                  code + rb";\1;\2m", data))
            require(session.shell("snapshot()")["bar"] == HIDDEN, (row, button))
            log("V3 click", x=x + width // 2, y=row, button=button, terminal_bytes=data.hex())
    session.close(client)
    session.extension(False)


FOCUS_PREFERENCE = ("org.gnome.desktop.wm.preferences", "focus-new-windows")


def v6_trial(session, enabled, standard):
    session.extension(enabled)
    x = session.launch("V6-X", True, "borderless-test-unregistered")
    session.focus(x)
    result = {}

    def check(label, client=None, key=None, peers=(), target=False):
        if client:
            session.press(client, key, peers)
        state = session.shell("snapshot()")
        result[label] = state["bar"]
        log("V6", enabled=enabled, step=label, state=state)
        if enabled:
            require(state["bar"] == (HIDDEN if target else standard[label]), (label, state))
        if client:
            require(state["input"] == client[1], (label, state))

    def background(owner, label, target):
        session.shell("start(false)")
        background = session.launch(label)
        if enabled:
            log("V6 background initial", window=session.shell(f"initial({background[1]})"))
            _, _, width, height = session.shell("snapshot()")["monitor"]
            requested = f".configure({width}, {height}, "
            trace = Path.home() / f"{background[0]}.foot.log"
            protocol = poll(f"{label} configured", trace.read_text, lambda text: requested in text)
            log("V6 background configure", title=background[0],
                events=[line for line in protocol.splitlines() if requested in line])
        peers = (owner, background) if owner == x else (x, owner, background)
        check(f"{label} open", owner, "f", peers, target)
        session.close(background)
        peers = tuple(client for client in peers if client != background)
        check(f"{label} closed", owner, "g", peers, target)
        history = session.shell("finish()")
        log("V6 background focus", enabled=enabled, history=history)
        require(all(entry["focus"] == owner[1] and entry["input"] == owner[1] for entry in history), history)
        require(all(entry["bar"]["drawn"] == history[0]["bar"]["drawn"] for entry in history), history)

    check("X", x, "d", (x,))
    background(x, "A behind X", False)
    session.command("gsettings", "set", *FOCUS_PREFERENCE, "smart")
    a = session.launch("V6-A")
    session.focus(a)
    if enabled:
        poll("A placed", lambda: session.shell("snapshot()"), lambda s: placed(s, a))
    check("A", a, "h", (a, x), True)
    session.command("gsettings", "set", *FOCUS_PREFERENCE, "strict")
    background(a, "B behind A", True)
    session.shell("divert()")
    poll("input diverted to stage", lambda: session.shell("snapshot()"), lambda s: s["input"] is None)
    counts = {title: len(session.terminal(title)) for title, _ in (a, x)}
    session.shell(f"key({ord('n')})")
    poll("key received by stage", lambda: session.shell("divertedKeys()"), lambda keys: keys == [ord("n")])
    for title, _ in (a, x):
        require(not any(e["event"] == "input" for e in session.terminal(title)[counts[title]:]), title)
    check("no window input")
    session.shell("restore()")
    session.shell(f"fullscreen({x[1]})")
    session.focus(x)
    poll("fullscreen and panel not drawn", lambda: session.shell("snapshot()"),
         lambda s: window(s, x)["fullscreen"] and not s["bar"]["drawn"])
    check("fullscreen X", x, "j", (x, a))
    session.focus(a)
    check("A again", a, "k", (x, a), True)
    session.close(a)
    poll("X receives input after closing last A", lambda: session.shell("snapshot()"),
         lambda s: s["input"] == x[1] and not s["bar"]["drawn"])
    check("last A closed", x, "l", (x,))
    session.close(x)
    session.extension(False)
    return result


def trace_background_placement(session):
    session.extension(True)
    x = session.launch("trace-X", True, "borderless-test-unregistered")
    session.focus(x)
    failures = []
    for mode, wait_for_configure in (("smart", False), ("strict", False), ("strict", True)):
        session.command("gsettings", "set", *FOCUS_PREFERENCE, mode)
        reference = session.shell("snapshot()")
        a = session.launch("trace-A")
        trace = Path.home() / f"{a[0]}.foot.log"
        state = session.shell("snapshot()")
        if mode == "strict":
            require(state["input"] == x[1], state)
            require(state["work"] == reference["work"] and state["bar"] == reference["bar"]
                    and window(state, x) == window(reference, x), (reference, state))
        _, _, width, height = state["monitor"]
        if wait_for_configure:
            poll("background configure", trace.read_text,
                 lambda text: f".configure({width}, {height}, " in text)
        log("background before focus", mode=mode, wait_for_configure=wait_for_configure, client=a,
            state=session.shell("snapshot()"), protocol=trace.read_text().splitlines()[-25:])
        session.shell("start()")
        try:
            session.focus(a)
            session.press(a, "t", (a, x))
            poll("background placement after focus", lambda: session.shell("snapshot()"),
                 lambda state: placed(state, a) and state["bar"] == HIDDEN)
        except AssertionError as error:
            failures.append({"mode": mode, "wait_for_configure": wait_for_configure, "failure": str(error)})
        finally:
            log("background after focus", mode=mode, wait_for_configure=wait_for_configure, client=a,
                history=session.shell("finish()"), state=session.shell("snapshot()"),
                protocol=[line for line in trace.read_text().splitlines() if any(token in line for token in (
                    "configure(", "set_window_geometry(", ".commit(", ".attach(", ".create_buffer(", ".frame(",
                    ".done(", "set_destination(", "set_buffer_scale(", "get_viewport(", "get_xdg_surface("))])
        session.close(a)
        session.focus(x)
    require(not failures, failures)
    session.close(x)
    session.extension(False)


def main():
    def stop(sig, _frame):
        raise SystemExit(128 + sig)

    signal.signal(signal.SIGTERM, stop)
    root = Path(__file__).resolve().parent
    session = Session(root, *sys.argv[1:])
    try:
        session.evaluate((root / "shell-observer.js").read_text())
        session.extension(False)
        s1(session)
        v5(session)
        v2(session)
        original = session.command("gsettings", "get", *FOCUS_PREFERENCE)
        try:
            session.command("gsettings", "set", *FOCUS_PREFERENCE, "strict")
            v6_trial(session, True, v6_trial(session, False, {}))
            if os.environ.get("TRACE_BACKGROUND_PLACEMENT") == "1":
                trace_background_placement(session)
        finally:
            session.command("gsettings", "set", *FOCUS_PREFERENCE, original)
        if os.environ.get("COMPARE_FOOT_SETTINGS") == "1":
            compare_foot_settings(session)
        if os.environ.get("CHECK_FOOT_CLICKS") == "1":
            v3_clicks(session)
    finally:
        for title in session.clients:
            session.terminate(title)
            log("terminal trace", title=title, history=session.terminal(title))
            protocol = (Path.home() / f"{title}.foot.log").read_text().splitlines()
            log("foot configure", title=title, events=[line for line in protocol
                if any(event in line for event in ("configure(", "set_window_geometry(", ".done("))][-30:])


if __name__ == "__main__":
    main()
