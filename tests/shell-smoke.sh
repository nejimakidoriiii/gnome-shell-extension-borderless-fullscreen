#!/usr/bin/env bash
set -euo pipefail

if (( EUID == 0 )); then
    printf 'Shell integration requires an isolated non-root session\n' >&2
    exit 1
fi
project=$1
mode=${2:-single-monitor}
HOME=$(mktemp -d)
XDG_RUNTIME_DIR=$(mktemp -d)
export HOME XDG_RUNTIME_DIR
export XDG_CONFIG_HOME="$HOME/.config" XDG_DATA_HOME="$HOME/.local/share"
export XDG_CACHE_HOME="$HOME/.cache" XDG_STATE_HOME="$HOME/.local/state"
export LIBGL_ALWAYS_SOFTWARE=1 WAYLAND_DISPLAY=borderless-test LC_ALL=C
export XDG_SESSION_TYPE=wayland NO_AT_BRIDGE=1
unset DISPLAY WAYLAND_SOCKET XAUTHORITY DBUS_SESSION_BUS_ADDRESS DBUS_SYSTEM_BUS_ADDRESS
export project mode
trap 'rm -rf -- "$HOME" "$XDG_RUNTIME_DIR"' EXIT
mkdir -p "$XDG_CONFIG_HOME/foot" "$HOME/bin"
cat >"$HOME/bin/foot" <<'FOOT'
#!/usr/bin/env bash
if [[ -n ${WAYLAND_SOCKET:-} ]]; then
    export WAYLAND_DEBUG=client
    exec -a foot /usr/bin/foot "$@" 2>"$HOME/wayland-foot.$$.log"
fi
exec -a foot /usr/bin/foot "$@"
FOOT
chmod +x "$HOME/bin/foot"
export PATH="$HOME/bin:$PATH"
printf '[main]\nresize-by-cells=no\n[csd]\npreferred=none\n[colors]\nalpha=0.85\n' >"$XDG_CONFIG_HOME/foot/foot.ini"

python3 "$project/tests/watch-foot-config.py" "$XDG_CONFIG_HOME/foot/foot.ini" \
    dbus-run-session -- bash -s <<'SESSION'
set -euo pipefail
export DBUS_SYSTEM_BUS_ADDRESS="$DBUS_SESSION_BUS_ADDRESS"
uuid=borderless-fullscreen@nejimakidoriiii
extension="$XDG_DATA_HOME/gnome-shell/extensions/$uuid"
config="$XDG_CONFIG_HOME/gnome-shell-extension-borderless-fullscreen/config.json"
install -d "$extension" "${config%/*}"
touch "$XDG_DATA_HOME/gnome-shell/lock-warning-shown"
install -d "$XDG_DATA_HOME/applications"
printf '[Desktop Entry]\nType=Application\nName=Borderless Test Foot\nExec=foot\nStartupWMClass=borderless-test-dedicated\n' \
    >"$XDG_DATA_HOME/applications/borderless-test-dedicated.desktop"
printf '[Desktop Entry]\nType=Application\nName=Borderless Test Client\nExec=false\nStartupWMClass=org.example.BorderlessTest\n' \
    >"$XDG_DATA_HOME/applications/org.example.BorderlessTest.desktop"
install -m 644 "$project"/{config,controller,extension,monitors,panel,placement,selection,session,window-lists}.js \
    "$project/metadata.json" "$extension/"
[[ ! -e "$extension/schemas" && ! -e "$extension/prefs.js" ]]
printf '{"shortcut":"F1","command":["foot","--app-id=borderless-test-dedicated"],"app-id":"borderless-test-dedicated"}\n' >"$config"
gsettings set org.gnome.shell enabled-extensions "['$uuid']"

outputs=(--virtual-monitor 1280x800)
if [[ $mode == two-monitors ]]; then
    outputs+=(--virtual-monitor 1024x768)
fi
gnome-shell --headless --wayland --no-x11 "${outputs[@]}" \
    --wayland-display "$WAYLAND_DISPLAY" --unsafe-mode >"$HOME/shell.log" 2>&1 &
shell_pid=$!
export TEST_SHELL_PID=$shell_pid
cleanup() {
    kill "$shell_pid" 2>/dev/null || true
    wait "$shell_pid" 2>/dev/null || true
    cat "$HOME/shell.log"
}
trap cleanup EXIT

ready=false
for _ in {1..100}; do
    kill -0 "$shell_pid"
    if timeout 2s gnome-extensions info "$uuid" >"$HOME/info" 2>/dev/null &&
        grep -q 'State: ACTIVE' "$HOME/info" &&
        result=$(gdbus call --timeout 2 --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
            --method org.gnome.Shell.Eval '(async () => {
                const Main = await import("resource:///org/gnome/shell/ui/main.js");
                return !Main.layoutManager._startingUp;
            })()') && [[ "$result" == "(true, 'true')" ]]; then
        ready=true
        break
    fi
    sleep 0.1
done
if [[ "$ready" != true ]]; then
    cat "$HOME/info"
    exit 1
fi
timeout 240s python3 "$project/tests/shell-cases.py" "$uuid" "$mode" </dev/null
SESSION
