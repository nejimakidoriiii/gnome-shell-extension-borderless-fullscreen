import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import time
from urllib.parse import unquote


F1 = 0xFFBE
F2 = 0xFFBF
FOOT_ID = "borderless-test-dedicated"
TEST_ID = "org.example.BorderlessTest"
HIDDEN = {"drawn": False, "picked": False}
STANDARD = {"drawn": True, "picked": True}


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
    session.key(F1)
    shown, dedicated = session.focused_full(title)
    wanted = dedicated["id"]
    require(dedicated["app"] == FOOT_ID and shown["work"] == before["work"], shown)
    process, actual = poll("direct foot child and arguments", lambda: launched_child(argv))
    require(actual == [os.fsencode(arg) for arg in argv], actual)
    ready = poll("dedicated terminal job ready", lambda: trace(job_trace))
    shell_pid = int(parent_trace.read_text())
    job_pid = ready[0]["pid"]
    first = sample(job_trace, job_pid)
    visible = assert_lists(session, ordinary["id"], wanted, True)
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
    session.shell("openMenu()")
    try:
        shell_modes["menu"] = poll("menu takes input", session.snapshot,
                                   lambda state: state["input"] is None and state["bar"]["drawn"])
    finally:
        session.shell("closeMenu()")
    shell_modes["menu_after_close"] = poll("menu closed", lambda: session.shell("menuState()"),
                                           lambda state: not state["open"])
    session.shell(f"focus({ordinary['id']})")
    session.shell(f"focus({wanted})")
    poll("input returns after menu", session.snapshot,
         lambda state: state["input"] == wanted and state["bar"] == HIDDEN)
    session.key(F1)
    minimized = poll("same window minimized", lambda: session.window(title),
                     lambda w: w and w["minimized"] and not w["listed"])
    require(minimized["id"] == wanted, minimized)
    hidden = assert_lists(session, ordinary["id"], wanted, False)
    session.key(F1)
    restored, window = session.focused_full(title)
    require(window["id"] == wanted and launched_child(argv)[0] == process, window)
    require(session.window(ordinary["title"]) == ordinary, session.snapshot())
    restored_lists = assert_lists(session, ordinary["id"], wanted, True)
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
    session.shell(f"minimize({wanted})")
    assert_lists(session, ordinary["id"], wanted, False)
    session.shell(f"focus({wanted})")
    session.focused_full(title)
    session.shell('superArrow("Down")')
    session.focused_full(title)
    session.shell('superArrow("Up")')
    poll("manual maximize remains after the Wayland commit", lambda: session.window(title),
         lambda w: w["maximized"] == 3 and w["frame"] == w["buffer"] == shown["work"])
    session.shell(f"focus({ordinary['id']})")
    session.key(F1)
    session.focused_full(title)
    session.shell('superArrow("Up")')
    poll("maximized before Super+Down", lambda: session.window(title),
         lambda w: w["maximized"] == 3 and w["frame"] == w["buffer"] == shown["work"])
    session.shell('superArrow("Down")')
    poll("Super+Down unmaximizes", lambda: session.window(title), lambda w: w["maximized"] == 0)
    tiled = {}
    for side in ["Left", "Right"]:
        session.shell(f"superArrow({json.dumps(side)})")
        tiled[side] = poll(f"Super+{side} tiles without immediate correction",
                           lambda: session.window(title),
                           lambda w: w["maximized"] == 2 and w["frame"] == w["buffer"] and
                           w["frame"][2] == shown["work"][2] // 2)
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
    session.extension(False)
    unfettered = session.snapshot()
    require(unfettered["bar"] == STANDARD and unfettered["input"] == wanted, unfettered)
    require(not session.window(title)["sticky"], unfettered)
    require(launched_child(argv)[0] == process, unfettered)
    session.extension(True)
    poll("same active panel suppression after re-enable", session.snapshot,
         lambda state: state["input"] == wanted and state["bar"] == HIDDEN)
    session.key(F1)
    poll("minimized before disabling", lambda: session.window(title), lambda w: w["minimized"] and not w["listed"])
    session.extension(False)
    disabled = session.snapshot()
    require(disabled["bar"] == STANDARD and
            any(w["id"] == wanted and w["listed"] and not w["sticky"] for w in disabled["windows"]), disabled)
    log("V031–032 V046–048 V051–054", shrunk=shrunk, tiled=tiled, switched=switched, on_second=on_second,
        disabled_focused=unfettered, disabled_minimized=disabled)
    return dedicated, process


def changed_command(session, dedicated, foot_process):
    title = "Dedicated test application"
    argv = [str(session.root / "test-window.py"), TEST_ID]
    session.configure("F2", argv, TEST_ID)
    session.extension(True)
    session.key(F1)
    require(session.window(dedicated["title"])["minimized"], "old key restored the window")
    session.key(F2)
    _, reused = session.focused_full(dedicated["title"])
    require(reused["id"] == dedicated["id"], reused)
    session.close(dedicated, foot_process)
    session.key(F2)
    started, window = session.focused_full(title)
    process, actual = poll("direct Wayland test client child", lambda: launched_child(argv))
    try:
        require(window["app"] == TEST_ID, window)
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


def dedicated_only(session):
    title = "Dedicated test application"
    argv = [str(session.root / "test-window.py"), f"--app-id={TEST_ID}"]
    session.configure("F2", argv, TEST_ID)
    session.extension(True)
    session.key(F2)
    _, wanted = session.focused_full(title)
    process, _ = poll("direct test client child", lambda: launched_child(argv))
    try:
        visible = poll("only the dedicated window is listed", lambda: session.shell("lists()"),
                       lambda lists: lists == {"app": [[wanted["id"]]], "window": [wanted["id"]],
                                               "overview": [wanted["id"]]})
        session.key(F2)
        hidden = poll("no windows listed", lambda: session.shell("lists()"), lambda lists: not any(lists.values()))
        session.key(F2)
        _, restored = session.focused_full(title)
        require(restored["id"] == wanted["id"], restored)
        log("V044–045 dedicated window alone", shown=visible, minimized=hidden, restored=restored)
    finally:
        session.close(wanted, process)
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
    command("gsettings", "set", "org.gnome.mutter", "dynamic-workspaces", "false")
    command("gsettings", "set", "org.gnome.desktop.wm.preferences", "num-workspaces", "2")
    ordinary_trace = Path.home() / "ordinary.jsonl"
    ordinary_command = ["foot", f"--app-id={FOOT_ID}", "--title", "Ordinary foot",
                        sys.executable, str(session.root / "observe-terminal.py"), str(ordinary_trace)]
    ordinary_process = subprocess.Popen(ordinary_command, stdin=subprocess.DEVNULL)
    try:
        ordinary = poll("ordinary foot", lambda: session.window("Ordinary foot"))
        poll("ordinary PTY", lambda: trace(ordinary_trace))
        dedicated, process = dedicated_foot(session, ordinary, ordinary_trace)
        changed_command(session, dedicated, process)
        foot_id_overrides(session)
        rejected_settings(session, ordinary, ordinary_trace)
        session.shell(f"close({ordinary['id']})")
        ordinary_process.wait(timeout=3)
        poll("ordinary foot closed", lambda: session.window("Ordinary foot"), lambda w: w is None)
        dedicated_only(session)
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
