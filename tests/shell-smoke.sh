#!/usr/bin/env bash
set -euo pipefail

if (( EUID == 0 )); then
    printf 'Shell integration requires an isolated non-root session\n' >&2
    exit 1
fi
project=$1
resize_by_cells=${2:-no}
decoration=${3:-none}
HOME=$(mktemp -d)
XDG_RUNTIME_DIR=$(mktemp -d)
export HOME XDG_RUNTIME_DIR
export XDG_CONFIG_HOME="$HOME/.config" XDG_DATA_HOME="$HOME/.local/share"
export XDG_CACHE_HOME="$HOME/.cache" XDG_STATE_HOME="$HOME/.local/state"
export LIBGL_ALWAYS_SOFTWARE=1 WAYLAND_DISPLAY=borderless-test LC_ALL=C
export XDG_SESSION_TYPE=wayland NO_AT_BRIDGE=1
unset DISPLAY WAYLAND_SOCKET XAUTHORITY DBUS_SESSION_BUS_ADDRESS DBUS_SYSTEM_BUS_ADDRESS
export project resize_by_cells decoration
trap 'rm -rf -- "$HOME" "$XDG_RUNTIME_DIR"' EXIT
mkdir -p "$XDG_CONFIG_HOME/foot"

python3 "$project/tests/watch-foot-config.py" "$XDG_CONFIG_HOME/foot/foot.ini" \
    dbus-run-session -- bash -s <<'SESSION'
set -euo pipefail
export DBUS_SYSTEM_BUS_ADDRESS="$DBUS_SESSION_BUS_ADDRESS"
uuid=borderless-fullscreen@nejimakidoriiii
extension="$XDG_DATA_HOME/gnome-shell/extensions/$uuid"
config="$XDG_CONFIG_HOME/gnome-shell-extension-borderless-fullscreen/config.json"
install -d "$extension" "${config%/*}"
install -m 644 "$project"/{config,controller,extension,panel,placement,selection}.js \
    "$project/metadata.json" "$extension/"
[[ ! -e "$extension/schemas" && ! -e "$extension/prefs.js" ]]
printf '{"app-ids":["foot"]}\n' >"$config"
printf 'D1 isolated extension contents:\n'
find "$extension" -maxdepth 1 -type f -printf '%f\n' | sort
printf 'D1 user config %s: ' "$config"
cat "$config"
gsettings set org.gnome.shell enabled-extensions "['$uuid']"

gnome-shell --headless --wayland --no-x11 --virtual-monitor 1280x800 \
    --wayland-display "$WAYLAND_DISPLAY" --unsafe-mode >"$HOME/shell.log" 2>&1 &
shell_pid=$!
foot_pid=
cleanup() {
    if [[ -n "$foot_pid" ]]; then
        kill "$foot_pid" 2>/dev/null || true
        wait "$foot_pid" 2>/dev/null || true
        grep -E 'configure|set_window_geometry|wl_surface#[0-9]+\.(commit|attach)|wl_callback#[0-9]+\.done|^(err|warn):' \
            "$HOME"/foot*.log | tail -65 || true
    fi
    kill "$shell_pid" 2>/dev/null || true
    wait "$shell_pid" 2>/dev/null || true
    cat "$HOME/shell.log"
}
trap cleanup EXIT

active=false
for _ in {1..100}; do
    kill -0 "$shell_pid"
    if timeout 2s gnome-extensions info "$uuid" >"$HOME/info" 2>/dev/null &&
        grep -q 'State: ACTIVE' "$HOME/info"; then
        active=true
        cat "$HOME/info"
        break
    fi
    sleep 0.1
done
if [[ "$active" != true ]]; then
    cat "$HOME/info"
    exit 1
fi

eval_shell() {
    gdbus call --timeout 2 --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
        --method org.gnome.Shell.Eval "$1"
}

for _ in {1..50}; do
    ready=$(eval_shell '(async () => {
        const Main = await import("resource:///org/gnome/shell/ui/main.js");
        return !Main.layoutManager._startingUp;
    })()')
    [[ "$ready" == "(true, 'true')" ]] && break
    sleep 0.1
done
if [[ "$ready" != "(true, 'true')" ]]; then
    printf 'Shell startup status: %s\n' "$ready" >&2
    exit 1
fi

timeout 240s python3 "$project/tests/shell-cases.py" "$uuid" "$resize_by_cells" "$decoration" </dev/null

frame='(() => {
    const actor = global.get_window_actors().find(a => a.meta_window.get_wm_class() === "foot");
    if (!actor)
        return null;
    const w = actor.meta_window;
    const r = w.get_frame_rect();
    return [r.x, r.y, r.width, r.height, w.is_fullscreen(), w.get_maximized()];
})()'
activate_foot='(async () => {
    const Main = await import("resource:///org/gnome/shell/ui/main.js");
    const w = global.get_window_actors().find(a => a.meta_window.get_wm_class() === "foot")?.meta_window;
    if (!w)
        return false;
    Main.overview.hide();
    w.activate(global.get_current_time());
    return true;
})()'
gnome-extensions disable "$uuid"

WAYLAND_DEBUG=client foot --maximized -o "main.resize-by-cells=$resize_by_cells" \
    -o "csd.preferred=$decoration" sleep 25 >"$HOME/foot-maximized.log" 2>&1 &
foot_pid=$!
for _ in {1..50}; do
    kill -0 "$foot_pid"
    maximized=$(eval_shell "$frame")
    [[ "$maximized" == "(true, '["*',false,3]'"')" ]] && break
    sleep 0.1
done
printf 'before enable, maximized foot: %s\n' "$maximized"
[[ "$maximized" == *',false,3]'* ]]

v8_state='(async () => {
    const {default: Clutter} = await import("gi://Clutter");
    const Main = await import("resource:///org/gnome/shell/ui/main.js");
    const w = global.display.focus_window;
    if (w?.get_wm_class() !== "foot")
        return null;
    const {panelBox, primaryMonitor} = Main.layoutManager;
    const {x, y, width, height} = panelBox;
    const picked = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE,
        Math.floor(x + width / 2), Math.floor(y + height / 2));
    const r = w.get_frame_rect();
    const work = Main.layoutManager.getWorkAreaForMonitor(primaryMonitor.index);
    return {
        id: w.get_stable_sequence(),
        frame: [r.x, r.y, r.width, r.height, w.is_fullscreen(), w.get_maximized()],
        monitor: [primaryMonitor.x, primaryMonitor.y, primaryMonitor.width, primaryMonitor.height],
        work: [work.x, work.y, work.width, work.height],
        drawn: panelBox.visible && panelBox.opacity > 0,
        picked: picked !== null && panelBox.contains(picked),
    };
})()'
await_v8_bar() {
    local drawn=$1 picked=$2 state
    for _ in {1..50}; do
        kill -0 "$foot_pid"
        state=$(eval_shell "$v8_state")
        if [[ "$state" == *"\"drawn\":$drawn,\"picked\":$picked}"* ]]; then
            printf '%s\n' "$state"
            return
        fi
        sleep 0.1
    done
    printf 'Unexpected V8 state (drawn=%s, picked=%s): %s\n' "$drawn" "$picked" "$state" >&2
    return 1
}

eval_json() {
    local result=${1#"(true, '"}
    printf '%s\n' "${result%"')"}"
}

[[ "$(eval_shell "$activate_foot")" == "(true, 'true')" ]]
standard=$(await_v8_bar true true)
printf 'V8 initially disabled: %s\n' "$standard"
result=$(eval_shell '(async () => {
    const Main = await import("resource:///org/gnome/shell/ui/main.js");
    const {x, y, width, height} = Main.layoutManager.primaryMonitor;
    return [x, y, width, height, false, 0];
})()')
gnome-extensions enable "$uuid"
for _ in {1..80}; do
    kill -0 "$foot_pid"
    after_enable=$(eval_shell "$frame")
    [[ "$after_enable" == "$result" ]] && break
    sleep 0.1
done
printf 'after enable, formerly maximized foot: %s\n' "$after_enable"
[[ "$after_enable" == "$result" ]]
before_disable=$(await_v8_bar false false)
printf 'V8 before disable: %s\n' "$before_disable"
maximized_frame=$(eval_json "$maximized")
placed_frame=$(eval_json "$result")
[[ "$standard" == *"\"frame\":$maximized_frame,"* ]]
expected_placed=${standard/"\"frame\":$maximized_frame"/"\"frame\":$placed_frame"}
[[ "$before_disable" == "${expected_placed/\"drawn\":true,\"picked\":true/\"drawn\":false,\"picked\":false}" ]]

gnome-extensions disable "$uuid"
after_disable=$(await_v8_bar true true)
printf 'V8 after disable: %s\n' "$after_disable"
[[ "$after_disable" == "$expected_placed" ]]

gnome-extensions enable "$uuid"
after_reenable=$(await_v8_bar false false)
printf 'V8 after re-enable: %s\n' "$after_reenable"
[[ "$after_reenable" == "$before_disable" ]]
gnome-extensions disable "$uuid"
SESSION
