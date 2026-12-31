import ast
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import time
from urllib.parse import unquote


F1 = 0xFFBE
F2 = 0xFFBF
ESCAPE = 0xFF1B
RETURN = 0xFF0D
FOOT_ID = "borderless-test-dedicated"
TEST_ID = "org.example.BorderlessTest"
LIST_AREAS = ["dash", "preview", "thumbnail", "switch-applications", "switch-windows"]
HIDDEN = {"drawn": False, "picked": False}
STANDARD = {"drawn": True, "picked": True}
WM_KEYS = "org.gnome.desktop.wm.keybindings"
KEYS = [
    (WM_KEYS, "maximize", [("Super", "Up", 103)], "F6", 64),
    (WM_KEYS, "unmaximize", [("Super", "Down", 108), ("Alt", "F5", 63)], "F7", 65),
    (WM_KEYS, "toggle-maximized", [("Alt", "F10", 68)], "F8", 66),
    ("org.gnome.mutter.keybindings", "toggle-tiled-left", [("Super", "Left", 105)], "F9", 67),
    ("org.gnome.mutter.keybindings", "toggle-tiled-right", [("Super", "Right", 106)], "F10", 68),
]
KEY_EVENT = re.compile(rb"wl_keyboard[#@]\d+\.key\(\d+, \d+, (\d+), (\d+)\)")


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


def command(*args):
    return subprocess.check_output(args, stdin=subprocess.DEVNULL, timeout=5, text=True).strip()


def trace(path):
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text().splitlines(keepends=True) if line.endswith("\n")]


class Session:
    def __init__(self, root, uuid):
        self.root = root
        self.uuid = uuid
        self.config = Path(os.environ["XDG_CONFIG_HOME"]) / "gnome-shell-extension-borderless-fullscreen/config.json"
        self.shell_log = Path.home() / "shell.log"

    def evaluate(self, expression):
        script = f"(async () => encodeURIComponent(JSON.stringify((await ({expression})) ?? null)))()"
        reply = command("gdbus", "call", "--timeout", "4", "--session", "--dest", "org.gnome.Shell",
                        "--object-path", "/org/gnome/Shell", "--method", "org.gnome.Shell.Eval", script)
        require(reply.startswith("(true, '") and reply.endswith("')"), (expression, reply))
        return json.loads(unquote(json.loads(reply[8:-2])))

    def shell(self, invocation):
        return self.evaluate(f"global.borderlessTest.{invocation}")

    def extension(self, enabled):
        command("gnome-extensions", "enable" if enabled else "disable", self.uuid)
        state = "ACTIVE" if enabled else "INACTIVE"
        poll(state, lambda: command("gnome-extensions", "info", self.uuid), lambda info: f"State: {state}" in info)

    def configure(self, shortcut, argv, app_id):
        contents = json.dumps({"shortcut": shortcut, "command": argv, "app-id": app_id}).encode()
        self.config.write_bytes(contents)
        return contents

    def key(self, symbol):
        self.shell(f"key({symbol})")

    def snapshot(self):
        return self.shell("snapshot()")

    def window(self, title):
        return next((w for w in self.snapshot()["windows"] if w["title"] == title), None)

    def close(self, wanted, process):
        current = self.window(wanted["title"])
        if current and current["id"] == wanted["id"]:
            self.shell(f"close({wanted['id']})")
            poll("window closed", lambda: self.window(wanted["title"]), lambda w: w is None)
        poll("process exited", lambda: Path(f"/proc/{process}").exists(), lambda exists: not exists)

    def focused_full(self, title):
        def observe():
            state = self.snapshot()
            matches = [w for w in state["windows"] if w["title"] == title]
            require(len(matches) <= 1, state)
            return state, matches[0] if matches else None

        def focused(value):
            state, w = value
            return (w and state["input"] == w["id"] and not w["minimized"] and
                    not w["maximized"] and not w["fullscreen"] and w["frame"] == state["monitor"])

        return poll(f"{title}: dedicated window focused and full size", observe, focused)


def assert_lists(session, ordinary, dedicated, listed):
    def matches(lists):
        flattened = [set(w for group in lists["app"] for w in group), set(lists["window"]), set(lists["overview"])]
        grouped = next((set(group) for group in lists["app"] if ordinary in group), set())
        return ((dedicated in grouped) == listed and
                all(ordinary in entries and (dedicated in entries) == listed for entries in flattened))

    return poll("three Shell window lists", lambda: session.shell("lists()"), matches)


def resumed_list_trace(frames, uuid):
    inactive = False
    for index, entry in enumerate(frames):
        if entry.get("event") != "extension-state-changed" or entry["uuid"] != uuid:
            continue
        if not entry["active"]:
            inactive = True
        elif inactive:
            return frames[index:]
    raise AssertionError((uuid, "Missing reactivation event", frames))


def compare_open_lists(session, ordinary, dedicated, minimized):
    for binding in ["switch-applications", "switch-windows"]:
        session.shell("startListTrace()")
        try:
            require(session.shell(f"openSwitcher({json.dumps(binding)})"), binding)
            poll("existing switcher is drawn", lambda: session.shell("switcherDrawn()"))
            before = session.shell("switcherCandidates()")
            session.extension(False)
            disabled = session.shell("switcherCandidates()")
            session.extension(True)
            resumed = session.shell("switcherCandidates()")
            for groups, listed in [(before, False), (disabled, True), (resumed, False)]:
                entries = {wid for group in groups for wid in group}
                require(ordinary in entries and (dedicated in entries) == listed,
                        (binding, minimized, before, disabled, resumed))
        finally:
            frames = session.shell("stopListTrace()")
            session.shell("closeSwitcher()")
        after = resumed_list_trace(frames, session.uuid)
        kind = "application" if binding == "switch-applications" else "window"
        painted = [entry for entry in after if "previews" in entry]
        require(painted and any(popup["kind"] == kind and popup["drawn"]
                                for entry in painted for popup in entry["switchers"]), painted)
        for entry in after:
            for popup in entry.get("switchers", []):
                require(all(dedicated not in group for group in popup["candidates"]), entry)
            if entry.get("event") in {"switcher", "switcher-selection"}:
                require(entry.get("window") != dedicated and
                        all(dedicated not in group for group in entry.get("candidates", [])), entry)
        log("L2 existing switcher", binding=binding, minimized=minimized, dedicated=dedicated,
            before=before, disabled=disabled, resumed=resumed, frames=frames)

    session.shell("startListTrace()")
    try:
        session.shell("overview(true)")
        before = poll("ordinary window in both Overview lists", lambda: session.shell("overviewContent()"),
                      lambda frame: ordinary in frame["previews"] and ordinary in frame["thumbnails"])
        require(dedicated not in before["previews"] and dedicated not in before["thumbnails"], before)
        session.extension(False)
        disabled = poll("existing Overview regained its standard contents", lambda: session.shell("overviewContent()"),
                        lambda frame: ordinary in frame["previews"] and ordinary in frame["thumbnails"] and
                        dedicated in frame["previews"] and (dedicated in frame["thumbnails"]) != minimized)
        session.extension(True)
        resumed = poll("existing Overview excluded the same window", lambda: session.shell("overviewContent()"),
                       lambda frame: ordinary in frame["previews"] and ordinary in frame["thumbnails"] and
                       dedicated not in frame["previews"] and dedicated not in frame["thumbnails"])
    finally:
        frames = session.shell("stopListTrace()")
        session.shell("overview(false)")
    painted = [frame for frame in resumed_list_trace(frames, session.uuid) if "previews" in frame]
    require(painted and any(ordinary in frame["previews"] and ordinary in frame["thumbnails"] for frame in painted) and
            all(dedicated not in frame["previews"] and dedicated not in frame["thumbnails"] for frame in painted), painted)
    log("L2 existing Overview", minimized=minimized, before=before, disabled=disabled, resumed=resumed, frames=frames)


def compare_existing_dash(session, desktop, wanted, pinned, minimized):
    hidden_icons = [{"app": desktop, "running": False}] if pinned else []
    listed_icons = [{"app": desktop, "running": True}]

    def icons():
        return [item for item in session.shell("overviewContent()")["dash"] if item["app"] == desktop]

    force_animations = session.evaluate("global.force_animations")
    session.evaluate("global.force_animations = true")
    try:
        session.shell("startListTrace()")
        try:
            session.shell("overview(true)")
            poll("Overview is stable before the Dash comparison", lambda: session.shell("overviewReady()"))
            session.shell("paintFrame()")
            require(icons() == hidden_icons, (pinned, minimized, hidden_icons))
            session.extension(False)
            disabled = poll("existing Dash shows the standard running indicator", icons,
                            lambda actual: actual == listed_icons)
            session.shell("paintFrame()")
            session.extension(True)
            resumed = poll("existing Dash no longer shows a running indicator", icons,
                           lambda actual: actual == hidden_icons)
        finally:
            frames = session.shell("stopListTrace()")
            session.shell("overview(false)")
            poll("Overview hidden after the Dash comparison", lambda: not session.shell("overviewVisible()"))
    finally:
        session.evaluate(f"global.force_animations = {json.dumps(force_animations)}")
    after = resumed_list_trace(frames, session.uuid)
    active = after[0]["time_us"]
    painted = [(frame["time_us"], [item for item in frame["dash"] if item["app"] == desktop])
               for frame in after if "dash" in frame]
    mismatches = [(time, items) for time, items in painted if items != hidden_icons]
    legacy_passed = not any(item["running"] for _, items in painted for item in items)
    log("L2 existing Dash", dedicated=wanted, minimized=minimized, pinned=pinned,
        disabled=disabled, resumed=resumed, active=active, painted=painted,
        mismatches=mismatches, legacy_passed=legacy_passed, frames=frames)
    return [] if painted and not mismatches else [(wanted, minimized, pinned, active, painted, mismatches)]


def sample(path, pid):
    start = len(trace(path))
    os.kill(pid, signal.SIGUSR1)
    return poll("terminal job sampled", lambda: next((event for event in trace(path)[start:]
                                                       if event["event"] == "sample"), None))

def launched_child(argv):
    expected = [os.fsencode(arg) for arg in argv]
    parent = os.environ["TEST_SHELL_PID"]
    for proc in Path("/proc").iterdir():
        if not proc.name.isdecimal():
            continue
        try:
            if f"PPid:\t{parent}\n" not in (proc / "status").read_text():
                continue
            actual = (proc / "cmdline").read_bytes().split(b"\0")[:-1]
            if actual == expected or actual == [b"/usr/bin/python3", *expected]:
                return int(proc.name), actual
        except (FileNotFoundError, ProcessLookupError, PermissionError):
            continue
    return None


def check_shortcuts(session, dedicated, ordinary, job_trace, wire_trace):
    wanted = dedicated["id"]
    problems = []
    geometry_recording = False

    def bindings():
        return {operation: command("gsettings", "get", schema, operation)
                for schema, operation, *_ in KEYS}

    def text_probe(symbol, expected, keycode):
        byte_offset = len(trace(job_trace))
        wire_offset = wire_trace.stat().st_size
        session.key(ord(symbol))
        poll("ordinary character reaches the terminal", lambda: trace(job_trace)[byte_offset:],
             lambda events: any(e["event"] == "input" and expected in e["bytes_hex"] for e in events))
        wire_events = KEY_EVENT.findall(wire_trace.read_bytes()[wire_offset:])
        require((str(keycode).encode(), b"1") in wire_events, ("Wayland character control", wire_events))

    def exercise(case, window, remapped, blocked):
        nonlocal geometry_recording
        actual = bindings()
        wid = window["id"]
        for schema, operation, defaults, changed, changed_code in KEYS:
            variants = [("Control", changed, changed_code)] if remapped else defaults
            require(set(ast.literal_eval(actual[operation])) == {f"<{mod}>{name}" for mod, name, _ in variants},
                    (case, schema, operation, actual))
            for mod, name, keycode in variants:
                for maximized in ([False, True] if operation == "toggle-maximized" else [operation == "unmaximize"]):
                    if case == "K6":
                        session.shell(f"startGeometryTrace({wid})")
                        geometry_recording = True
                        log("K6 geometry trace started", window=wid, operation=operation, key=f"{mod}+{name}",
                            initially_maximized=maximized)
                    session.shell(f"focus({wid})")
                    session.shell(f"prepareMaximized({wid}, {str(maximized).lower()})")
                    poll("shortcut precondition", session.snapshot, lambda state: state["input"] == wid and
                         any(w["id"] == wid and w["maximized"] == (3 if maximized else 0) and w["frame"] == w["buffer"]
                             for w in state["windows"]))
                    if blocked:
                        text_probe("a", "61", 30)
                        byte_offset = len(trace(job_trace))
                        wire_offset = wire_trace.stat().st_size
                    sample = session.shell(f"observeShortcut({wid}, {json.dumps(mod + '_L')}, {json.dumps(name)})")
                    require(all(sample[p]["input"] == wid for p in ["before", "held", "after"]), sample)
                    wire_presses = []
                    terminal_bytes = ""
                    checks = {}
                    committed = None
                    if blocked:
                        text_probe("b", "62", 48)
                        wire_presses = [int(key) for key, state in
                                        KEY_EVENT.findall(wire_trace.read_bytes()[wire_offset:]) if state == b"1"]
                        terminal_bytes = "".join(e["bytes_hex"] for e in trace(job_trace)[byte_offset:]
                                                 if e["event"] == "input")
                        fields = ["frame", "maximized", "fullscreen", "minimized"]
                        committed = session.window(window["title"])
                        unchanged = not sample["events"] and all(
                            state[field] == sample["before"][field]
                            for state in [sample["held"], sample["after"], committed] for field in fields)
                        checks = {"window_unchanged": unchanged, "no_operation_press": keycode not in wire_presses,
                                  "no_operation_bytes": terminal_bytes == "62"}
                        passed = all(checks.values())
                    else:
                        if operation.startswith("toggle-tiled-"):
                            work = session.snapshot()["work"]
                            x = work[0] if operation.endswith("left") else work[0] + work[2] // 2
                            frame = [x, work[1], work[2] // 2, work[3]]
                            committed = poll("standard tiling committed", lambda: session.window(window["title"]),
                                             lambda w: w and w["id"] == wid and w["maximized"] == 2 and
                                             w["frame"] == w["buffer"] == frame)
                        else:
                            expected = 0 if operation == "unmaximize" or maximized else 3
                            committed = poll("standard maximization committed", lambda: session.window(window["title"]),
                                             lambda w: w and w["id"] == wid and w["maximized"] == expected and
                                             w["frame"] == w["buffer"])
                        passed = True
                    log(case, binding=actual, operation=operation, key=f"{mod}+{name}", sample=sample,
                         committed=committed, wire_presses=wire_presses, terminal_bytes=terminal_bytes,
                         checks=checks, passed=passed)
                    if geometry_recording:
                        log("K6 geometry outcome", window=wid, result="committed",
                            events=session.shell("stopGeometryTrace()"))
                        geometry_recording = False
                    if not passed:
                        problems.append((case, operation, mod, name, maximized))

    def install_remapped():
        for schema, operation, _, changed, _ in KEYS:
            command("gsettings", "set", schema, operation, f"['<Control>{changed}']")

    def reset_bindings():
        for schema, operation, *_ in KEYS:
            command("gsettings", "reset", schema, operation)

    def exercise_other(case, window):
        operation = "switch-to-workspace-2"
        command("gsettings", "set", WM_KEYS, operation, "['<Super>Left']")
        try:
            session.shell("workspace(0)")
            session.shell(f"focus({window['id']})")
            poll("initial workspace and input", session.snapshot, lambda s: s["workspace"] == 0 and
                 s["input"] == window["id"])
            actual = command("gsettings", "get", WM_KEYS, operation)
            require(ast.literal_eval(actual) == ["<Super>Left"], actual)
            sample = session.shell(f'observeShortcut({window["id"]}, "Super_L", "Left")')
            log(case, binding=actual, operation=operation, sample=sample)
            if sample["after"]["active_workspace"] != 1:
                problems.append((case, operation))
        finally:
            command("gsettings", "reset", WM_KEYS, operation)
            session.shell("workspace(0)")

    try:
        exercise("K3", dedicated, False, True)
        exercise("K8", ordinary, False, False)
        exercise("K3 after input returns", dedicated, False, True)
        install_remapped()
        exercise("K7", dedicated, True, True)
        exercise_other("K1", dedicated)
        exercise("K2", ordinary, True, False)
        session.extension(False)
        exercise_other("K4", ordinary)
        exercise("K5", dedicated, True, False)
        reset_bindings()
        exercise("K9", dedicated, False, False)
        exercise("K6", ordinary, False, False)
        session.shell(f"focus({wanted})")
        session.extension(True)
        exercise("K3 after re-enable", dedicated, False, True)
        install_remapped()
        exercise("K7 after re-enable", dedicated, True, True)
    finally:
        if geometry_recording:
            log("K6 geometry outcome", window=ordinary["id"], result="not committed",
                events=session.shell("stopGeometryTrace()"))
        reset_bindings()
        session.shell(f"prepareMaximized({ordinary['id']}, false)")
        poll("ordinary window reset settled", lambda: session.window(ordinary["title"]), lambda w:
             w and not w["maximized"] and w["frame"] == w["buffer"])
    return problems


def check_transition_candidates(observed, wanted):
    for phase in ["prior", "transition", "settledCandidates"]:
        candidates = observed[phase]
        require(all(wanted not in group for kind in ["application", "window"] for group in candidates[kind]),
                (wanted, phase, candidates))


def identification_boundary(frames, wanted, app_id):
    observations = [entry for entry in frames if entry.get("event") == "launch-window" and
                    entry["window"] == wanted]
    require(observations and observations[0]["signal"] == "window-created" and
            observations[0]["owned"], (wanted, observations))
    identified = next((entry for entry in observations if entry["owned"] and entry["app"] == app_id), None)
    require(identified is not None, (wanted, observations))
    after = frames[frames.index(identified):]
    require(any(entry.get("window") == wanted and entry.get("event") == identified["signal"] and
                entry.get("generated") is not None for entry in after), (identified, after))
    return identified, after


def observe_list_operation(session, area, ordinary, during, *, starting=False, cancel=False, across_identification=False):
    begin = session.shell(f'listMark("{area}:open")')
    if area.startswith("switch-"):
        binding = json.dumps(area)
        opened = session.shell(f"openSwitcher({binding})")
        try:
            initial = session.shell("switcherCandidates()")
            if opened:
                poll(f"{area} drawn", lambda: session.shell("switcherDrawn()"))
            else:
                require(ordinary is None and initial == [], (area, initial))
                session.shell("closeSwitcher()")
            if ordinary is not None:
                require(opened and any(ordinary in group for group in initial), (area, initial))
            during()
            if across_identification and ordinary is None:
                require(not session.shell("hasOpenSwitcher()"), (area, initial))
                require(not session.shell(f"openSwitcher({binding})"), area)
                after = session.shell("switcherCandidates()")
                require(after == [], (area, after))
                result = {"initial": {"candidates": initial}, "ended": opened, "after": {"candidates": after},
                          "selected": None}
            elif opened and cancel:
                session.key(ESCAPE)
                poll("Switcher released input after Escape", session.snapshot, lambda state: state["input"] is not None)
                result = {"initial": {"candidates": initial}}
            elif opened:
                result = session.shell(f"finishOpenSwitcher({binding})")
            else:
                session.shell("closeSwitcher()")
                require(not session.shell(f"openSwitcher({binding})"), area)
                after = session.shell("switcherCandidates()")
                require(after == [], (area, after))
                result = {"initial": {"candidates": initial}, "after": {"candidates": after}, "selected": None}
        finally:
            session.shell("closeSwitcher()")
        if not starting and not cancel:
            require(result["selected"] == ordinary, result)
    else:
        session.shell("overview(true)")
        try:
            poll("Overview shown", lambda: session.shell("overviewReady()"))
            before = session.shell("overviewContent()")
            during()
            session.shell("paintFrame()")
            settled = session.shell("overviewContent()")
            result = {"before": before, "settled": settled}
            if cancel:
                session.key(ESCAPE)
                poll("Overview hidden by Escape", lambda: not session.shell("overviewVisible()"))
            elif area == "thumbnail":
                result["thumbnail"] = session.shell("selectWorkspaceThumbnail(1)")
                result["selectedWorkspace"] = poll("thumbnail selection", session.snapshot,
                                                   lambda state: state["workspace"] == 1)["workspace"]
            elif ordinary is not None:
                require(ordinary in settled["previews"], settled)
                app = json.dumps(f"{FOOT_ID}.desktop") if area == "dash" else "null"
                session.shell(f"clickOverviewWindow({app}, {ordinary})")
                poll("Overview hidden by selection", lambda: not session.shell("overviewVisible()"))
        finally:
            if session.shell("overviewVisible()"):
                session.shell("overview(false)")
            poll("Overview hidden", lambda: not session.shell("overviewVisible()"))
        if ordinary is not None and area != "thumbnail" and not cancel:
            focus = session.snapshot()["input"]
            result["focus_after_close"] = focus
            if not starting:
                require(focus == ordinary, result)
    end = session.shell(f'listMark("{area}:close")')
    return {"begin": begin, "end": end, **result}


def verify_list_operation(frames, area, observed, wanted, ordinary, desktop, pinned):
    steps = [entry for entry in frames if observed["begin"] <= entry["time_us"] <= observed["end"]]
    drawn = [entry for entry in steps if "previews" in entry]
    require(drawn, (area, observed, steps))
    for entry in steps:
        require(wanted not in entry.get("previews", []) and wanted not in entry.get("thumbnails", []), entry)
        if entry.get("event") in {"preview", "thumbnail"}:
            require(wanted not in entry["candidates"], entry)
        if entry.get("event") == "switcher":
            require(all(wanted not in group for group in entry["candidates"]), entry)
        if entry.get("event") == "switcher-selection":
            require(entry["window"] != wanted, entry)
        for popup in entry.get("switchers", []):
            require(all(wanted not in group for group in popup["candidates"]), entry)
        if ordinary is None or desktop != f"{FOOT_ID}.desktop":
            require(not any(icon["app"] == desktop and (icon["running"] or not pinned)
                            for icon in entry.get("dash", [])), entry)
        require(not any(icon["app"] == f"window:{wanted}" for icon in entry.get("dash", [])), entry)
    if "thumbnail" in observed:
        require(wanted not in observed["thumbnail"]["windows"], observed)
    return steps


def observe_input_round_trip(session, area, wanted, ordinary):
    before = session.snapshot()["input"]
    require(before == wanted, (area, before, wanted))
    observed = observe_list_operation(session, area, ordinary, lambda: session.shell("paintFrame()"))
    if area == "thumbnail":
        session.shell("workspace(0)")
    if ordinary is not None:
        session.shell(f"focus({wanted})")
    poll("dedicated input resumed", session.snapshot, lambda state: state["input"] == wanted)
    return {**observed, "resumed": session.shell(f'listMark("{area}:input resumed")')}


def check_input_round_trip(frames, area, observed, wanted, ordinary, desktop, pinned):
    steps = verify_list_operation(frames, area, observed, wanted, ordinary, desktop, pinned)
    require(steps[0]["input"] == wanted, steps)
    if ordinary is not None or not area.startswith("switch-"):
        require(any(step.get("input") is None for step in steps if "input" in step), steps)
    resume_steps = [entry for entry in frames if observed["end"] < entry["time_us"] <= observed["resumed"]]
    resumed = resume_steps[-1]
    require(resumed["input"] == wanted, resumed)
    log("L1 list input round trip", area=area, dedicated=wanted, ordinary=ordinary,
        result=observed, observations=steps, resume=resume_steps)


def select_unconfirmed_window(session, area, wanted):
    result = {"begin": session.shell(f'listMark("{area}:before ID selection")'), "attempted": False}
    if area.startswith("switch-"):
        opened = session.shell(f"openSwitcher({json.dumps(area)})")
        try:
            if opened:
                poll("pre-ID switcher drawn", lambda: session.shell("switcherDrawn()"))
                candidates = session.shell("switcherCandidates()")
                result["candidates"] = candidates
                if any(wanted in group for group in candidates):
                    session.key(RETURN)
                    session.shell("paintFrame()")
                    result["attempted"] = True
        finally:
            session.shell("closeSwitcher()")
    else:
        session.shell("overview(true)")
        try:
            poll("Overview shown before ID", lambda: session.shell("overviewReady()"))
            frame = session.shell("overviewContent()")
            result["overview"] = frame
            if area == "thumbnail" and wanted in frame["thumbnails"]:
                session.shell("workspace(1)")
                poll("workspace selected before thumbnail click", session.snapshot,
                     lambda state: state["workspace"] == 1)
                result["thumbnail"] = session.shell("selectWorkspaceThumbnail(0)")
                poll("thumbnail returned to the startup workspace", session.snapshot,
                     lambda state: state["workspace"] == 0)
                result["attempted"] = True
            elif area in {"dash", "preview"}:
                app = json.dumps(f"window:{wanted}") if area == "dash" else "null"
                target_visible = (any(icon["app"] == f"window:{wanted}" for icon in frame["dash"])
                                  if area == "dash" else wanted in frame["previews"])
                if target_visible:
                    session.shell(f"clickOverviewWindow({app}, {wanted})")
                    session.shell("paintFrame()")
                    result["attempted"] = True
        finally:
            session.shell("overview(false)")
            poll("Overview hidden before ID release", lambda: not session.shell("overviewVisible()"))
    return {**result, "focus": session.snapshot()["focus"],
            "end": session.shell(f'listMark("{area}:before ID selection ended")')}


def controlled_launch(session, area, ordinary, pinned, *, across_identification=False, select_before_id=False):
    across_identification = across_identification or select_before_id
    title = "Dedicated test application"
    app_id = TEST_ID if ordinary is None else FOOT_ID
    suffix = f"{area}-{ordinary}-{pinned}-{across_identification}-{select_before_id}"
    gate = Path.home() / f"first-draw-{suffix}"
    app_id_gate = Path.home() / f"app-id-{suffix}" if across_identification else None
    ready = gate.with_suffix(".ready")
    argv = [str(session.root / "test-window.py"), f"--app-id={app_id}", f"--first-draw-gate={gate}"]
    if app_id_gate is not None:
        argv.append(f"--app-id-gate={app_id_gate}")
    session.configure("F2", argv, app_id)
    session.extension(True)
    session.shell(f"startListTrace({json.dumps(app_id)})")
    try:
        if across_identification:
            log("L1 before dedicated startup", area=area, ordinary=ordinary, pinned=pinned,
                lists=session.shell("lists()"), state=session.snapshot(),
                favorites=command("gsettings", "get", "org.gnome.shell", "favorite-apps"))
        start = session.shell('listMark("controlled launch")')
        session.key(F2)
        process, _ = poll("direct test client child", lambda: launched_child(argv))
        created_before_id = None
        if app_id_gate is not None:
            created_before_id = poll("toplevel created before ID", lambda: session.shell("createdWindow()"))
            require(created_before_id["app"] is None, created_before_id)

        def release_first_draw():
            if app_id_gate is not None:
                session.shell('listMark("release app ID")')
                app_id_gate.touch(exist_ok=False)
                identified = poll("toplevel identified", lambda: session.shell(
                    f"identifiedWindow({created_before_id['window']})"))
                require(identified["app"] == app_id and identified["owned"], identified)
            poll("first configure reached before first draw", lambda: ready.read_text() if ready.exists() else None)
            session.shell('listMark("release first draw")')
            gate.touch(exist_ok=False)
            poll("test client mapped", lambda: session.shell(f"firstShown({json.dumps(title)})"))

        if app_id_gate is None:
            poll("first configure reached before opening the list", ready.exists)
        if select_before_id:
            pre_id_selection = select_unconfirmed_window(session, area, created_before_id["window"])
        observed = observe_list_operation(session, area, ordinary, release_first_draw,
                                          starting=True, across_identification=across_identification)
        configured = int(ready.read_text())
        if area == "thumbnail":
            session.shell("workspace(0)")
        wanted = poll("controlled launch window", lambda: session.window(title))
    finally:
        if app_id_gate is not None:
            app_id_gate.touch()
        gate.touch()
        frames = session.shell("stopListTrace()")
        log("L1 controlled launch trace", area=area, ordinary=ordinary, pinned=pinned, observations=frames)
    try:
        if select_before_id:
            steps = [entry for entry in frames if pre_id_selection["begin"] <= entry["time_us"] <= pre_id_selection["end"]]
            release_id = next(entry["time_us"] for entry in frames if entry.get("operation") == "release app ID")
            require(pre_id_selection["end"] < release_id and wanted["id"] == created_before_id["window"],
                    (pre_id_selection, wanted))
            log("L1 selection before management", area=area, dedicated=wanted["id"],
                result=pre_id_selection, observations=steps)
        desktop = f"{app_id}.desktop"
        created = [entry for entry in frames if entry.get("event") == "window-created" and entry["window"] == wanted["id"]]
        identified, after = identification_boundary(frames, wanted["id"], app_id)
        require(len(created) == 1, (created, identified))
        steps = verify_list_operation(after, area, observed, wanted["id"], ordinary, desktop, pinned)
        shown = [entry for entry in steps if entry.get("event") == "shown" and entry["window"] == wanted["id"]]
        release = next(entry for entry in steps if entry.get("operation") == "release first draw")
        require(len(shown) == 1 and identified["time_us"] <= configured <=
                release["time_us"] <= shown[0]["time_us"] <= observed["end"], (configured, frames, observed))
        if across_identification:
            id_release = next(entry["time_us"] for entry in frames if entry.get("operation") == "release app ID")
            before = [entry for entry in frames if observed["begin"] <= entry["time_us"] < id_release]
            require(start <= created[0]["time_us"] <= observed["begin"] < id_release <= identified["time_us"] and
                    any("previews" in entry for entry in before), (created, identified, observed, before))
            if area.startswith("switch-") and observed["initial"]["candidates"]:
                kind = "application" if area == "switch-applications" else "window"
                require(any(popup["kind"] == kind and popup["drawn"] for entry in before
                            for popup in entry.get("switchers", [])), before)
            log("L1 management boundary", area=area, dedicated=wanted["id"], ordinary=ordinary,
                 created=created[0], identified=identified, before=before, after=steps, result=observed)
        else:
            require(start <= identified["time_us"] <= configured <= observed["begin"],
                     (created, identified, configured, observed))
        generated = [entry["generated"] for entry in after if entry.get("generated") is not None]
        require(generated and all(wanted["id"] not in group for entry in generated
                                  for kind in ["application", "window"] for group in entry[kind]), generated)
        if area.startswith("switch-") and ordinary is not None:
            kind = "application" if area == "switch-applications" else "window"
            painted = [entry["time_us"] for entry in frames if observed["begin"] <= entry["time_us"] <= observed["end"] and any(
                popup["drawn"] and popup["kind"] == kind for popup in entry.get("switchers", []))]
            require(painted and painted[0] < release["time_us"] < shown[0]["time_us"] < painted[-1], steps)
        elif not area.startswith("switch-"):
            require(observed["before"]["time_us"] < release["time_us"] < shown[0]["time_us"] <
                    observed["settled"]["time_us"], observed)
        if ordinary is not None and area != "thumbnail":
            commit = next(entry for entry in steps if entry.get("operation") == "click Overview target" or
                          entry.get("event") == "switcher-selection")
            require(commit["time_us"] >= shown[0]["time_us"], (commit, shown))
            if area.startswith("switch-"):
                require(commit["window"] == ordinary, (commit, ordinary))
                selection_end = observed["end"]
            else:
                selection_end = next(entry["time_us"] for entry in steps
                                     if entry.get("event") == "overview-hiding" and entry["time_us"] >= commit["time_us"])
            selection = [entry for entry in steps if entry.get("event") == "focus-window" and
                         commit["time_us"] <= entry["time_us"] <= selection_end]
            require(selection and selection[0]["window"] == ordinary, (area, observed, steps))
        else:
            selection = []
        log("L1 controlled launch", area=area, dedicated=wanted["id"], ordinary=ordinary, pinned=pinned,
            configured=configured, result=observed, selection=selection)
        if across_identification:
            return
        session.shell(f"focus({wanted['id']})")
        session.focused_full(title)
        session.shell("startListTrace()")
        try:
            canceled = (observe_list_operation(session, area, ordinary, lambda: session.shell("paintFrame()"), cancel=True)
                        if ordinary is not None else None)
            if canceled is not None:
                require(session.snapshot()["input"] == wanted["id"], (area, canceled))
            round_trip = observe_input_round_trip(session, area, wanted["id"], ordinary)
            session.key(F2)
            minimized = poll("launch window minimized", lambda: session.window(title),
                             lambda window: window and window["minimized"])
            session.key(F2)
            _, restored = session.focused_full(title)
            require(minimized["id"] == restored["id"] == wanted["id"], (wanted, minimized, restored))
        finally:
            transitions = session.shell("stopListTrace()")
        if canceled is not None:
            steps = verify_list_operation(transitions, area, canceled, wanted["id"], ordinary, desktop, pinned)
            require(steps[0]["input"] == steps[-1]["input"] == wanted["id"] and
                    any(step.get("input") is None for step in steps if "input" in step), steps)
            require(not any(step.get("event") == "switcher-selection" for step in steps), steps)
            log("L1 list cancellation", area=area, dedicated=wanted["id"], ordinary=ordinary, observations=steps)
        check_input_round_trip(transitions, area, round_trip, wanted["id"], ordinary, desktop, pinned)
        log("L1 controlled launch cycle", area=area, dedicated=wanted["id"], ordinary=ordinary, pinned=pinned,
            minimized=minimized, restored=restored)
    finally:
        session.close(wanted, process)
        session.extension(False)


def dedicated_foot(session, ordinary, ordinary_trace):
    title = "Dedicated foot $HOME"
    job_trace = Path.home() / "dedicated.jsonl"
    parent_trace = Path.home() / "shell.pid"
    shell_script = 'printf "%s\\n" "$$" > "$1"; shift; exec 3<&0; "$@" <&3 & wait "$!"'
    argv = ["foot", f"--app-id={FOOT_ID}", "--title", title, "sh", "-c", shell_script, "session",
            str(parent_trace), sys.executable, str(session.root / "observe-terminal.py"), str(job_trace), "--mouse"]
    config = session.configure("F1", argv, FOOT_ID)
    foot_config = Path(os.environ["XDG_CONFIG_HOME"]) / "foot/foot.ini"
    original_foot_config = foot_config.read_bytes()
    require(b"alpha=0.85" in original_foot_config, original_foot_config)
    before = session.snapshot()
    session.extension(True)
    require(session.window(title) is None, "launched without a key notification")
    session.shell(f"startListTrace({json.dumps(FOOT_ID)})")
    session.shell('listMark("launch")')
    dash_foot = f"{FOOT_ID}.desktop"
    launch = session.shell(f"overviewOnWindowCreation({F1}, {json.dumps(dash_foot)})")
    session.shell(f"focus({launch['window']['id']})")
    shown, dedicated = session.focused_full(title)
    wanted = dedicated["id"]
    require(launch["window"]["id"] == wanted and launch["frames"], launch)
    log("L1 Overview at launch", dedicated=wanted, **launch)
    require(dedicated["app"] == FOOT_ID and shown["work"] == before["work"], shown)
    process, actual = poll("direct foot child and arguments", lambda: launched_child(argv))
    require(actual == [os.fsencode(arg) for arg in argv], actual)
    ready = poll("dedicated terminal job ready", lambda: trace(job_trace))
    shell_pid = int(parent_trace.read_text())
    job_pid = ready[0]["pid"]
    first = sample(job_trace, job_pid)
    listed_failures = []

    def observe_exclusion(stage):
        lists = session.shell("lists()")
        ordinary_id = ordinary["id"]
        entries = [set(w for group in lists["app"] for w in group), set(lists["window"]), set(lists["overview"])]
        if not all(ordinary_id in group and wanted not in group for group in entries):
            listed_failures.append((stage, lists))
        return lists

    visible = observe_exclusion("shown")
    require(shown["bar"] == HIDDEN, shown)
    session.shell("clickPanel()")
    mouse = poll("dedicated terminal received click", lambda: next((event for event in trace(job_trace)
                  if event["event"] == "input" and event["bytes_hex"].startswith("1b5b3c")), None))
    require(not any(event["event"] == "input" for event in trace(ordinary_trace)), trace(ordinary_trace))

    session.shell("overview(true)")
    overview = poll("Overview takes input with standard panel", session.snapshot,
                    lambda state: state["input"] is None and state["bar"]["drawn"])
    session.shell("overview(false)")
    poll("panel suppressed again", session.snapshot, lambda state: state["input"] == wanted and state["bar"] == HIDDEN)
    shell_modes = {"overview": overview}
    for binding in ["switch-applications", "switch-windows"]:
        require(session.shell(f"openSwitcher({json.dumps(binding)})"), binding)
        try:
            shell_modes[binding] = poll("Switcher takes input", session.snapshot,
                                       lambda state: state["input"] is None and state["bar"]["drawn"])
        finally:
            session.shell("closeSwitcher()")
        poll("input returns after Switcher", session.snapshot,
             lambda state: state["input"] == wanted and state["bar"] == HIDDEN)
        selection = session.shell(f"selectFromSwitcher({json.dumps(binding)})")
        require(selection["frames"] and selection["advanced"]["drawn"] and
                any(ordinary["id"] in group for group in selection["initial"]["candidates"]), selection)
        if (selection["selected"] != ordinary["id"] or
                any(wanted in group for step in [selection["initial"], selection["advanced"], *selection["frames"]]
                    for group in step["candidates"])):
            listed_failures.append((binding, selection["selected"], selection["initial"]["candidates"]))
        log("L1 switcher selection", binding=binding, dedicated=wanted, ordinary=ordinary["id"], **selection)
        session.shell(f"focus({wanted})")
    session.shell("openMenu()")
    try:
        shell_modes["menu"] = poll("menu takes input", session.snapshot,
                                   lambda state: state["input"] is None and state["bar"]["drawn"])
    finally:
        session.shell("closeMenu()")
    shell_modes["menu_after_close"] = poll("menu closed", lambda: session.shell("menuState()"),
                                           lambda state: not state["open"])
    session.shell('listMark("ordinary input")')
    session.shell(f"focus({ordinary['id']})")
    poll("ordinary window has input", session.snapshot, lambda state: state["input"] == ordinary["id"])
    session.shell('listMark("dedicated input resumes")')
    session.shell(f"focus({wanted})")
    poll("input returns after menu", session.snapshot,
         lambda state: state["input"] == wanted and state["bar"] == HIDDEN)
    overview_frames = session.shell(f"overviewFrames({json.dumps(dash_foot)})")
    require(overview_frames["frames"] and ordinary["id"] in overview_frames["settled"]["previews"] and
            ordinary["id"] in overview_frames["settled"]["thumbnails"] and
            {"app": dash_foot, "running": True} in overview_frames["settled"]["dash"], overview_frames)
    if any(wanted in frame["previews"] or wanted in frame["thumbnails"] for frame in overview_frames["frames"]):
        listed_failures.append(("coexisting overview frames", wanted))
    if overview_frames["selected"] != ordinary["id"]:
        listed_failures.append(("Dash click selected", overview_frames["selected"]))
    log("L1 coexisting overview frames and Dash click", dedicated=wanted, ordinary=ordinary["id"], **overview_frames)
    session.shell(f"focus({wanted})")
    preview = session.shell(f"overviewFrames(null, {ordinary['id']})")
    require(preview["selected"] == ordinary["id"] and ordinary["id"] in preview["settled"]["previews"], preview)
    log("L1 Overview preview click", dedicated=wanted, ordinary=ordinary["id"], **preview)
    session.shell("overview(true)")
    poll("Overview shown before selecting a thumbnail", lambda: session.shell("overviewReady()"))
    thumbnail = session.shell("selectWorkspaceThumbnail(1)")
    target = poll("workspace thumbnail activates its workspace", session.snapshot, lambda state: state["workspace"] == 1)
    require(wanted not in thumbnail["windows"], thumbnail)
    log("L1 workspace thumbnail click", dedicated=wanted, candidate=thumbnail, selected=target["workspace"])
    session.shell("workspace(0)")
    session.shell("overview(false)")
    session.shell(f"focus({wanted})")
    session.focused_full(title)
    input_operations = [(area, observe_input_round_trip(session, area, wanted, ordinary["id"])) for area in LIST_AREAS]
    session.shell('listMark("minimize")')
    session.key(F1)
    minimized = poll("same window minimized", lambda: session.window(title),
                     lambda w: w and w["minimized"] and not w["listed"])
    require(minimized["id"] == wanted, minimized)
    hidden = assert_lists(session, ordinary["id"], wanted, False)
    session.shell('listMark("restore")')
    session.key(F1)
    restored, window = session.focused_full(title)
    require(window["id"] == wanted and launched_child(argv)[0] == process, window)
    ordinary_after = session.window(ordinary["title"])
    require(ordinary_after == ordinary, {"before": ordinary, "after": ordinary_after})
    restored_lists = observe_exclusion("restored")
    frames = session.shell("stopListTrace()")
    require(any("previews" in frame for frame in frames), frames)
    focus_samples = {entry["window"] for entry in frames if entry.get("event") == "focus-window" and
                     entry.get("generated")}
    require({ordinary["id"], wanted} <= focus_samples, focus_samples)
    for area, observed in input_operations:
        check_input_round_trip(frames, area, observed, wanted, ordinary["id"], dash_foot, False)
    identified, after = identification_boundary(frames, wanted, FOOT_ID)
    rejected = [entry for entry in after
                if wanted in entry.get("previews", []) or wanted in entry.get("thumbnails", []) or
                (entry.get("event") in {"preview", "thumbnail"} and wanted in entry["candidates"]) or
                (entry.get("event") == "switcher" and any(wanted in group for group in entry["candidates"])) or
                (entry.get("event") == "switcher-selection" and entry["window"] == wanted) or
                 any(wanted in group for groups in [
                     (entry.get("generated") or {}).get("application", []),
                     (entry.get("generated") or {}).get("window", [])
                 ] for group in groups) or
                any(wanted in group for popup in entry.get("switchers", []) for group in popup["candidates"])]
    if rejected:
        listed_failures.append(("L1 transition frames", rejected))
    log("L1 displayed transitions", dedicated=wanted, identified=identified, frames=frames)
    for target in [{"app": dash_foot}, {"preview": ordinary["id"]}, {"workspace": 1}]:
        for minimizing in [True, False]:
            if minimizing:
                session.shell(f"focus({wanted})")
                session.focused_full(title)
            observed = session.shell(f"overviewWithShortcut({F1}, {wanted}, {json.dumps(target)})")
            check_transition_candidates(observed, wanted)
            state = session.window(title)
            require(state["id"] == wanted and state["minimized"] == minimizing and observed["frames"],
                    (target, state, observed))
            if "workspace" in target:
                require(observed["selectedWorkspace"] == target["workspace"] and
                        wanted not in observed["thumbnail"]["windows"], observed)
                session.shell("workspace(0)")
            else:
                require(observed["selected"] == ordinary["id"] and
                        ordinary["id"] in observed["settled"]["previews"], observed)
            if any(wanted in frame["previews"] or wanted in frame["thumbnails"] for frame in observed["frames"]):
                listed_failures.append(("Overview during shortcut transition", target, minimizing, observed))
            log("L1 Overview during shortcut", dedicated=wanted, target=target, minimized=minimizing, **observed)
    for binding in ["switch-applications", "switch-windows"]:
        for minimized in [True, False]:
            if minimized:
                session.shell(f"focus({wanted})")
                session.focused_full(title)
            options = json.dumps({"binding": binding})
            observed = session.shell(f"overviewWithShortcut({F1}, {wanted}, {options})")
            check_transition_candidates(observed, wanted)
            state = session.window(title)
            require(state["id"] == wanted and state["minimized"] == minimized and
                    observed["selected"] == ordinary["id"], (binding, state, observed))
            log("L1 switcher at shortcut transition", binding=binding, dedicated=wanted,
                minimized=minimized, **observed)
    session.shell(f"focus({wanted})")
    session.focused_full(title)
    after = sample(job_trace, job_pid)
    require(after["pid"] == job_pid and after["sequence"] > first["sequence"] and
            int(parent_trace.read_text()) == shell_pid and Path(f"/proc/{shell_pid}").exists(), (first, after))
    history = session.shell(f"history({wanted})")
    require(all(not event["fullscreen"] and not event["maximized"] for event in history), history)
    require(session.config.read_bytes() == config and restored["work"] == before["work"], restored)
    require(foot_config.read_bytes() == original_foot_config, "foot configuration changed")
    log("V010 V013 V016–021 V034–036 V039–045", before=before, shown=shown, minimized=minimized,
        restored=restored, cmdline=[os.fsdecode(arg) for arg in actual], first=first, after=after,
        shell_pid=shell_pid, foot_pid=process, shown_lists=visible, hidden_lists=hidden, restored_lists=restored_lists,
        shell_modes=shell_modes, click=mouse, ordinary_input=trace(ordinary_trace), placement_history=history,
        foot_config_unchanged=True, alpha=0.85)

    session.shell(f"resize({wanted})")
    shrunk = poll("manual size remains after the Wayland commit", session.snapshot, lambda state:
                  any(w["id"] == wanted and w["frame"] == w["buffer"] == [60, 60, 1080, 620]
                      for w in state["windows"]))
    require(shrunk["bar"] == HIDDEN, shrunk)
    session.key(F1)
    assert_lists(session, ordinary["id"], wanted, False)
    session.shell(f"focus({wanted})")
    session.focused_full(title)
    session.shell(f"prepareMaximized({wanted}, true)")
    poll("manual maximize remains after the Wayland commit", lambda: session.window(title),
         lambda w: w["maximized"] == 3 and w["frame"] == w["buffer"] == shown["work"])
    session.shell(f"focus({ordinary['id']})")
    session.key(F1)
    session.focused_full(title)
    session.shell("workspace(1)")
    switched = poll("same window follows current workspace", session.snapshot, lambda state:
                    state["workspace"] == 1 and any(w["id"] == wanted and w["workspace"] == 1 and
                                                    w["frame"] == state["monitor"] for w in state["windows"]))
    session.shell(f"focus({wanted})")
    session.key(F1)
    poll("minimized on workspace 1", lambda: session.window(title), lambda w: w["minimized"] and w["workspace"] == 1)
    session.key(F1)
    on_second, same = session.focused_full(title)
    require(on_second["workspace"] == same["workspace"] == 1 and same["id"] == wanted, on_second)
    session.shell("workspace(0)")
    poll("workspace round trip", session.snapshot, lambda state:
         state["workspace"] == 0 and any(w["id"] == wanted and w["workspace"] == 0 for w in state["windows"]))
    session.shell(f"focus({wanted})")
    compare_open_lists(session, ordinary["id"], wanted, False)
    poll("input returns after enabled-state switches", session.snapshot, lambda state: state["input"] == wanted)
    session.extension(False)
    unfettered = session.snapshot()
    require(unfettered["bar"] == STANDARD and unfettered["input"] == wanted, unfettered)
    require(not session.window(title)["sticky"], unfettered)
    assert_lists(session, ordinary["id"], wanted, True)
    require(launched_child(argv)[0] == process, unfettered)
    session.extension(True)
    poll("same active panel suppression after re-enable", session.snapshot,
         lambda state: state["input"] == wanted and state["bar"] == HIDDEN)
    observe_exclusion("re-enabled while visible")
    session.key(F1)
    poll("minimized before disabling", lambda: session.window(title), lambda w: w["minimized"] and not w["listed"])
    compare_open_lists(session, ordinary["id"], wanted, True)
    session.extension(False)
    disabled = session.snapshot()
    require(disabled["bar"] == STANDARD and
            any(w["id"] == wanted and w["listed"] and not w["sticky"] for w in disabled["windows"]), disabled)
    log("V031–032 V046–048 V051–054", shrunk=shrunk, switched=switched, on_second=on_second,
        disabled_focused=unfettered, disabled_minimized=disabled)
    session.extension(True)
    kept = session.window(title)
    require(kept["id"] == wanted and kept["minimized"], kept)
    assert_lists(session, ordinary["id"], wanted, False)
    session.key(F1)
    session.focused_full(title)
    observe_exclusion("restored after re-enable while minimized")
    session.key(F1)
    poll("same window minimized before configuration change", lambda: session.window(title),
         lambda w: w and w["id"] == wanted and w["minimized"])
    session.extension(False)
    return dedicated, process, listed_failures, job_trace


def changed_command(session, dedicated, foot_process, ordinary, job_trace):
    title = "Dedicated test application"
    request_log = Path.home() / "minimize-requests.log"
    argv = [str(session.root / "test-window.py"), TEST_ID, str(request_log)]
    session.configure("F2", argv, TEST_ID)
    session.extension(True)
    session.key(F1)
    require(session.window(dedicated["title"])["minimized"], "old key restored the window")
    session.key(F2)
    _, reused = session.focused_full(dedicated["title"])
    require(reused["id"] == dedicated["id"], reused)
    keys = check_shortcuts(session, dedicated, ordinary, job_trace, Path.home() / f"wayland-foot.{foot_process}.log")
    session.close(dedicated, foot_process)
    session.key(F2)
    started, window = session.focused_full(title)
    process, actual = poll("direct Wayland test client child", lambda: launched_child(argv))
    try:
        require(window["app"] == TEST_ID, window)
        compare_minimize_paths(session, window, process, request_log, ordinary["id"])
        check_alternate_shortcut(session, window["id"], request_log.with_suffix(request_log.suffix + ".keys"))
        session.key(F2)
        poll("test window minimized", lambda: session.window(title), lambda w: w and w["minimized"])
        session.key(F2)
        restored, same = session.focused_full(title)
        require(same["id"] == window["id"], same)
        log("V005 V023 V048–050 alternate application", reused=reused, started=started, restored=restored,
            cmdline=[os.fsdecode(arg) for arg in actual])
    finally:
        session.close(window, process)
    session.extension(False)
    return keys


def check_alternate_shortcut(session, wanted, path):
    def read():
        return [tuple(map(int, line.split())) for line in path.read_text().splitlines()]

    session.key(ord("a"))
    poll("alternate client receives ordinary key press", read, lambda events: (30, 1) in events)
    before = len(read())
    sample = session.shell(f'observeShortcut({wanted}, "Super_L", "Up")')
    session.key(ord("b"))
    observed = poll("alternate client receives following ordinary key press", lambda: read()[before:],
                    lambda events: (48, 1) in events)
    require((103, 1) not in observed and not sample["events"] and
            all(sample[phase]["input"] == wanted for phase in ["before", "held", "after"]), (observed, sample))
    log("K3 alternate Wayland client", wire_events=observed, sample=sample)


def compare_minimize_paths(session, window, process, request_log, ordinary):
    wanted = window["id"]

    def read():
        return session.window(window["title"])

    def request_app():
        offset = request_log.stat().st_size
        os.kill(process, signal.SIGUSR1)
        poll("compositor acknowledged the XDG minimize request",
             lambda: request_log.stat().st_size, lambda size: size > offset)

    command("gsettings", "set", WM_KEYS, "minimize", "['<Super>h']")
    try:
        for enabled in [False, True]:
            session.extension(enabled)
            for route in ["GNOME minimize binding", "XDG toplevel minimize request"]:
                session.shell(f"focus({wanted})")
                poll("minimize precondition", session.snapshot, lambda state: state["input"] == wanted)
                before = read()
                if route == "GNOME minimize binding":
                    session.shell(f'observeShortcut({wanted}, "Super_L", "h")')
                else:
                    request_app()
                after = read()
                if not enabled:
                    after = poll("standard minimize succeeds", read, lambda w: w and w["minimized"])
                require(after["id"] == before["id"] == wanted, (before, after))
                if enabled:
                    require(not after["minimized"] and not after["listed"], (route, before, after))
                if after["minimized"]:
                    session.shell(f"focus({wanted})")
                restored = poll("same window is visible after GNOME activation", read,
                                lambda w: w and w["id"] == wanted and not w["minimized"])
                log("M1", route=route, enabled=enabled, before=before, after=after, restored=restored)
        session.key(F2)
        poll("dedicated key minimizes before external activation", read, lambda w: w and w["minimized"])
        session.shell("startListTrace()")
        try:
            session.shell(f"focus({wanted})")
            _, restored = session.focused_full(window["title"])
            require(restored["id"] == wanted, restored)
            operations = [(area, observe_input_round_trip(session, area, wanted, ordinary)) for area in LIST_AREAS]
        finally:
            frames = session.shell("stopListTrace()")
        generated = [entry["generated"] for entry in frames if entry.get("generated") is not None]
        require(any(entry.get("event") == "notify::minimized" and entry["window"] == wanted and
                    not entry["minimized"] and entry.get("generated") is not None for entry in frames), frames)
        require(all(wanted not in group for entries in generated
                    for kind in ["application", "window"] for group in entries[kind]), generated)
        for area, observed in operations:
            check_input_round_trip(frames, area, observed, wanted, ordinary, f"{window['app']}.desktop", False)
        log("M1", route="GNOME activation after the dedicated shortcut", restored=restored, observations=frames)
    finally:
        command("gsettings", "reset", WM_KEYS, "minimize")


def foot_id_overrides(session):
    for label, options in [
        ("override-only", ["-o", f"app-id={FOOT_ID}"]),
        ("direct-last", ["-o", "app-id=other", f"--app-id={FOOT_ID}"]),
        ("override-last", ["--app-id=other", f"--override=main.app-id = '{FOOT_ID}'"]),
    ]:
        title = f"Dedicated foot ID override: {label}"
        argv = ["foot", *options, "--title", title, "sleep", "30"]
        raw = session.configure("F1", argv, FOOT_ID)
        before = session.snapshot()
        session.extension(True)
        try:
            require(session.window(title) is None and launched_child(argv) is None, before)
            offset = session.shell_log.stat().st_size
            session.key(F1)
            notified = session.snapshot()
            shown, window = session.focused_full(title)
            process, actual = poll("direct foot child with ID override", lambda: launched_child(argv))
            try:
                require(window["app"] == FOOT_ID, window)
                session.key(F1)
                hidden = poll("override window minimized", lambda: session.window(title),
                              lambda w: w and w["minimized"] and not w["listed"])
                session.key(F1)
                restored, same = session.focused_full(title)
                require(hidden["id"] == same["id"] == window["id"], (hidden, same, window))
                require(launched_child(argv) == (process, actual), restored)
                require(session.config.read_bytes() == raw, "extension configuration changed")
                warnings = session.shell_log.read_bytes()[offset:].decode(errors="replace").splitlines()
                require(not any("WARNING" in line and "Borderless Fullscreen:" in line for line in warnings),
                        warnings)
                log("V005 V009 V010 V016 foot ID override", condition=label, before=before, notified=notified,
                    shown=shown, minimized=hidden, restored=restored, cmdline=[os.fsdecode(arg) for arg in actual],
                    launches=1, contents_unchanged=True)
            finally:
                session.close(window, process)
        finally:
            session.extension(False)


def rejected_settings(session, ordinary, ordinary_trace):
    valid = json.dumps({"shortcut": "F1", "command": ["foot", f"--app-id={FOOT_ID}"], "app-id": FOOT_ID})
    mismatch = ["foot", f"--app-id={FOOT_ID}", "-o", "app-id=other",
                "--title", "Rejected foot ID override", "sleep", "30"]
    invalid = json.dumps({"shortcut": "F1", "command": mismatch, "app-id": FOOT_ID})
    for case, contents in [("old", '{"app-ids":["foot"]}'), ("malformed", "{"),
                           ("conflict", valid), ("override-mismatch", invalid)]:
        raw = contents.encode()
        session.config.write_bytes(raw)
        if case == "conflict":
            require(session.shell('conflict("F1")'), "could not pre-register F1")
        if case == "override-mismatch":
            session.shell(f"focus({ordinary['id']})")
            poll("ordinary foot focused before rejected shortcut", session.snapshot,
                 lambda state: state["input"] == ordinary["id"])
            trace_offset = len(trace(ordinary_trace))
        baseline = session.snapshot()["windows"]
        offset = session.shell_log.stat().st_size
        try:
            session.extension(True)
            session.key(F1)
            notified = session.snapshot()
            if case == "override-mismatch":
                require(launched_child(mismatch) is None, notified)
                poll("rejected F1 reached the ordinary terminal", lambda: next(
                    (event for event in trace(ordinary_trace)[trace_offset:]
                     if event["event"] == "input" and "1b4f50" in event["bytes_hex"]), None))
                require(launched_child(mismatch) is None, session.snapshot())
            warning = poll("configuration warning", lambda: next(
                (line for line in session.shell_log.read_bytes()[offset:].decode(errors="replace").splitlines()
                 if "WARNING" in line and "Borderless Fullscreen:" in line), None))
            windows = session.snapshot()["windows"]
            require(windows == baseline and session.config.read_bytes() == raw, (case, baseline, windows))
            log("V005 V006–009", condition=case, warning=warning, before=baseline, notified=notified,
                after=windows, launches=0, contents_unchanged=True)
        finally:
            session.extension(False)
            if case == "conflict":
                session.shell("releaseConflict()")


def dedicated_only(session, pinned):
    title = "Dedicated test application"
    argv = [str(session.root / "test-window.py"), f"--app-id={TEST_ID}"]
    desktop = f"{TEST_ID}.desktop"
    shell_settings = "org.gnome.shell"
    command("gsettings", "set", shell_settings, "favorite-apps", f"['{desktop}']" if pinned else "[]")
    favorites = command("gsettings", "get", shell_settings, "favorite-apps")
    session.configure("F2", argv, TEST_ID)
    session.extension(True)
    session.shell(f"startListTrace({json.dumps(TEST_ID)})")
    session.shell('listMark("dedicated-only launch")')
    try:
        launch = session.shell(f"overviewOnWindowCreation({F2})")
        _, wanted = session.focused_full(title)
        require(launch["window"]["id"] == wanted["id"] and launch["frames"], launch)
        log("L1 Overview at solitary launch", dedicated=wanted["id"], pinned=pinned, **launch)
        process, _ = poll("direct test client child", lambda: launched_child(argv))
    except BaseException:
        session.shell("stopListTrace()")
        raise
    try:
        try:
            visible = session.shell("lists()")
            input_operations = [(area, observe_input_round_trip(session, area, wanted["id"], None)) for area in LIST_AREAS]
            minimizing = session.shell(f"overviewWithShortcut({F2}, {wanted['id']})")
            check_transition_candidates(minimizing, wanted["id"])
            poll("dedicated window actually minimized", lambda: session.window(title),
                 lambda w: w and w["id"] == wanted["id"] and w["minimized"])
            hidden = poll("no windows listed", lambda: session.shell("lists()"), lambda lists: not any(lists.values()))
            restoring = session.shell(f"overviewWithShortcut({F2}, {wanted['id']})")
            check_transition_candidates(restoring, wanted["id"])
            _, restored = session.focused_full(title)
            require(restored["id"] == wanted["id"], restored)
            restored_lists = session.shell("lists()")
            frames = session.shell("overviewFrames(null)")
            for binding in ["switch-applications", "switch-windows"]:
                for minimized in [True, False]:
                    if minimized:
                        session.focused_full(title)
                    options = json.dumps({"binding": binding})
                    observed = session.shell(f"overviewWithShortcut({F2}, {wanted['id']}, {options})")
                    check_transition_candidates(observed, wanted["id"])
                    state = session.window(title)
                    require(state["id"] == wanted["id"] and state["minimized"] == minimized and
                            observed["initial"]["candidates"] == [] and observed["selected"] is None,
                            (binding, state, observed))
                    log("L1 empty switcher at shortcut transition", binding=binding,
                        dedicated=wanted["id"], minimized=minimized, pinned=pinned, **observed)
        finally:
            transition_trace = session.shell("stopListTrace()")
        for area, observed in input_operations:
            check_input_round_trip(transition_trace, area, observed, wanted["id"], None, desktop, pinned)
        require(frames["frames"], frames)
        actual_favorites = command("gsettings", "get", shell_settings, "favorite-apps")
        require(actual_favorites == favorites, (favorites, actual_favorites))
        expected_icon = [{"app": desktop, "running": False}] if pinned else []
        icons = [icon for icon in frames["settled"]["dash"] if icon["app"] == desktop]
        failures = [("dedicated alone", lists) for lists in [visible, restored_lists] if any(lists.values())]
        identified, after = identification_boundary(transition_trace, wanted["id"], TEST_ID)
        drawn_frames = [frame for frame in after if "previews" in frame]
        require(drawn_frames and minimizing["frames"] and restoring["frames"], transition_trace)
        if icons != expected_icon or any(icon["app"] == desktop and (icon["running"] or not pinned)
                                         or icon["app"] == f"window:{wanted['id']}"
                                         for frame in drawn_frames for icon in frame["dash"]):
            failures.append(("dedicated-only Dash icon", pinned, icons))
        if any(wanted["id"] in frame["previews"] or wanted["id"] in frame["thumbnails"] for frame in drawn_frames):
            failures.append(("dedicated-only Overview leak", pinned))
        for entry in after:
            if entry.get("generated") and entry.get("window") == wanted["id"]:
                require(entry["generated"]["application"] == entry["generated"]["window"] == [], entry)
        log("L1 dedicated window alone", shown=visible, minimized=hidden, restored=restored,
            restored_lists=restored_lists, pinned=pinned, favorites=actual_favorites, identified=identified, **frames,
            transitions=transition_trace)
        for minimized in [False, True]:
            failures += compare_existing_dash(session, desktop, wanted["id"], pinned, minimized)
            poll("same dedicated window persists across the Dash test", lambda: session.window(title),
                 lambda w: w and w["id"] == wanted["id"] and w["minimized"] == minimized)
            if not minimized:
                poll("dedicated input returns after Dash observation", session.snapshot,
                     lambda state: state["input"] == wanted["id"])
                session.key(F2)
                poll("same dedicated window minimized before next Dash test", lambda: session.window(title),
                     lambda w: w and w["id"] == wanted["id"] and w["minimized"])
        return failures
    finally:
        session.close(wanted, process)
        session.extension(False)
        command("gsettings", "reset", shell_settings, "favorite-apps")


def compare_displays(session, outputs):
    title = "Dedicated two-monitor foot"
    events = Path.home() / "two-monitor-input.jsonl"
    argv = ["foot", f"--app-id={FOOT_ID}", "--title", title, sys.executable,
            str(session.root / "observe-terminal.py"), str(events), "--mouse"]
    session.configure("F1", argv, FOOT_ID)
    state = session.snapshot()
    primary = state["primary"]
    secondary, = [index for index in outputs["monitors"] if index != primary]
    session.extension(True)
    session.shell(f"pointAt({primary})")
    poll("pointer reached primary", session.snapshot, lambda s: s["pointer_monitor"] == primary)
    session.key(F1)
    focused, window = session.focused_full(title)
    wanted = window["id"]
    process, _ = poll("two-monitor child", lambda: launched_child(argv))
    try:
        require(focused["bar"] == HIDDEN, focused)
        poll("two-monitor terminal ready", lambda: trace(events))
        session.key(ord("a"))
        poll("two-monitor terminal received text", lambda: trace(events),
             lambda records: any(e.get("bytes_hex") == "61" for e in records))
        session.shell("clickPanel()")
        poll("two-monitor terminal received click", lambda: trace(events),
             lambda records: any(e.get("bytes_hex", "").startswith("1b5b3c") for e in records))
        session.shell("overview(true)")
        overview = poll("Shell input on primary", session.snapshot,
                        lambda s: s["input"] is None and s["bar"] == STANDARD)
        session.shell("overview(false)")
        session.focused_full(title)
        session.key(F1)
        minimized = poll("primary window minimized", lambda: session.window(title),
                         lambda w: w["id"] == wanted and w["minimized"])
        session.shell(f"pointAt({secondary})")
        poll("pointer reached secondary", session.snapshot, lambda s: s["pointer_monitor"] == secondary)
        session.key(F1)
        second = poll("same window restored on secondary", session.snapshot, lambda s: s["input"] == wanted and
                      any(w["id"] == wanted and w["output"] == secondary and not w["minimized"] and
                          w["frame"] == s["outputs"][secondary] for w in s["windows"]))
        require(second["bar"] == STANDARD, second)
        session.key(ord("b"))
        poll("same terminal receives text on secondary", lambda: trace(events),
             lambda records: any(e.get("bytes_hex") == "62" for e in records))
        session.key(F1)
        poll("secondary window minimized", lambda: session.window(title), lambda w: w["minimized"])
        session.shell(f"pointAt({primary})")
        poll("pointer returned to primary", session.snapshot, lambda s: s["pointer_monitor"] == primary)
        session.shell(f"focus({wanted})")
        external = poll("GNOME restored the same window on secondary", session.snapshot,
                        lambda s: s["input"] == wanted and any(w["id"] == wanted and w["output"] == secondary and
                                                               not w["minimized"] for w in s["windows"]))
        log("R1/M1 two monitors", primary=focused, shell_input=overview, minimized=minimized,
            secondary=second, external=external, terminal=trace(events))
    finally:
        session.close(window, process)
        session.extension(False)


def main():
    def stop(sig, _frame):
        raise SystemExit(128 + sig)

    signal.signal(signal.SIGTERM, stop)
    session = Session(Path(__file__).resolve().parent, sys.argv[1])
    session.evaluate((session.root / "shell-observer.js").read_text())
    outputs = session.shell("displayIdentification()")
    stage_outputs = {(view["name"], view["index"]) for view in outputs["stage"]}
    dbus_outputs = {(view["name"], view["index"]) for view in outputs["dbus"]}
    require(stage_outputs == dbus_outputs and {index for _, index in stage_outputs} == set(outputs["monitors"])
            and outputs["monitors"], outputs)
    log("V028 V057 stage output identification", **outputs)
    session.extension(False)
    session.shell("overview(false)")
    if sys.argv[2:] == ["two-monitors"]:
        compare_displays(session, outputs)
        return
    command("gsettings", "set", "org.gnome.mutter", "dynamic-workspaces", "false")
    command("gsettings", "set", "org.gnome.desktop.wm.preferences", "num-workspaces", "2")
    ordinary_trace = Path.home() / "ordinary.jsonl"
    ordinary_command = ["foot", f"--app-id={FOOT_ID}", "--title", "Ordinary foot",
                        sys.executable, str(session.root / "observe-terminal.py"), str(ordinary_trace)]
    ordinary_process = subprocess.Popen(ordinary_command, stdin=subprocess.DEVNULL)
    try:
        poll("ordinary PTY", lambda: trace(ordinary_trace))
        ordinary = poll("ordinary foot with committed geometry", lambda: session.window("Ordinary foot"),
                        lambda w: w and w["frame"] == w["buffer"] and all(size > 0 for size in w["frame"][2:]))
        dedicated, process, listed, job_trace = dedicated_foot(session, ordinary, ordinary_trace)
        keys = changed_command(session, dedicated, process, ordinary, job_trace)
        foot_id_overrides(session)
        rejected_settings(session, ordinary, ordinary_trace)
        for area in LIST_AREAS:
            controlled_launch(session, area, ordinary["id"], False)
            controlled_launch(session, area, ordinary["id"], False, across_identification=True)
        command("gsettings", "set", "org.gnome.shell", "favorite-apps", f"['{FOOT_ID}.desktop']")
        try:
            favorites = command("gsettings", "get", "org.gnome.shell", "favorite-apps")
            controlled_launch(session, "dash", ordinary["id"], True)
            require(command("gsettings", "get", "org.gnome.shell", "favorite-apps") == favorites, favorites)
        finally:
            command("gsettings", "reset", "org.gnome.shell", "favorite-apps")
        session.shell(f"close({ordinary['id']})")
        ordinary_process.wait(timeout=3)
        poll("ordinary foot closed", lambda: session.window("Ordinary foot"), lambda w: w is None)
        for pinned in [False, True]:
            listed += dedicated_only(session, pinned)
            command("gsettings", "set", "org.gnome.shell", "favorite-apps", f"['{TEST_ID}.desktop']" if pinned else "[]")
            try:
                favorites = command("gsettings", "get", "org.gnome.shell", "favorite-apps")
                for area in LIST_AREAS:
                    controlled_launch(session, area, None, pinned)
                    controlled_launch(session, area, None, pinned, across_identification=True)
                require(command("gsettings", "get", "org.gnome.shell", "favorite-apps") == favorites, favorites)
            finally:
                command("gsettings", "reset", "org.gnome.shell", "favorite-apps")
        for area in LIST_AREAS:
            controlled_launch(session, area, None, False, select_before_id=True)
        require(not (listed or keys), {"lists": listed, "shortcuts": keys})
    finally:
        if ordinary_process.poll() is None:
            ordinary_process.terminate()
            try:
                ordinary_process.wait(timeout=3)
            except subprocess.TimeoutExpired:
                ordinary_process.kill()
                ordinary_process.wait(timeout=3)


if __name__ == "__main__":
    main()
