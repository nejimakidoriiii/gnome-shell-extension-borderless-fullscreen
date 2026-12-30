import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const CONFIG_DIRECTORY = 'gnome-shell-extension-borderless-fullscreen';

const separatedValues = new Set([
    '-c', '-o', '-t', '-T', '-D', '-f', '-w', '-W', '-p', '-d',
    '--config', '--override', '--term', '--title', '--working-directory', '--font',
    '--window-size-pixels', '--window-size-chars', '--pty', '--print-pid', '--log-level',
]);

function footIdValue(raw) {
    const value = raw?.replace(/^[\t\n\v\f\r ]+|[\t\n\v\f\r ]+$/g, '');
    if (!value)
        return undefined;
    const quote = value[0];
    if ((quote !== '"' && quote !== "'") || value.at(-1) !== quote)
        return value;
    return value.slice(1, -1).replace(/\\(.)/gs, (escaped, character) =>
        character === quote || character === '\\' ? character : escaped);
}

function footOverrideId(override) {
    const match = /^[\t\n\v\f\r ]*(?:main\.)?app-id[\t\n\v\f\r ]*=([\s\S]*)$/.exec(override);
    return match ? footIdValue(match[1]) : undefined;
}

function commandAppId(args) {
    const executable = args[0].split('/').at(-1);
    const isFoot = executable === 'foot' || executable === 'footclient';
    const first = args[1];
    if (!isFoot && first !== undefined && !first.startsWith('-'))
        return first;

    let appId;
    for (let index = 1; index < args.length; index++) {
        const arg = args[index];
        if (arg === '--' || arg === '-' || !arg.startsWith('-'))
            break;
        const equals = arg.indexOf('=');
        const option = equals < 0 ? arg : arg.slice(0, equals);
        if (option === '--app-id' || (isFoot && option === '--override')) {
            const value = equals < 0 ? args[++index] : arg.slice(equals + 1);
            if (value === undefined)
                return undefined;
            if (option === '--override')
                appId = footOverrideId(value) ?? appId;
            else
                appId = isFoot ? footIdValue(value) ?? appId : value;
        } else if (arg.startsWith('--') && separatedValues.has(arg)) {
            index++;
        } else if (!arg.startsWith('--')) {
            for (let offset = 1; offset < arg.length; offset++) {
                const option = arg[offset];
                if (option === 'a' || (isFoot && option === 'o')) {
                    const value = arg.slice(offset + 1) || args[++index];
                    if (value === undefined)
                        return undefined;
                    if (option === 'o')
                        appId = footOverrideId(value) ?? appId;
                    else
                        appId = isFoot ? footIdValue(value) ?? appId : value;
                    break;
                }
                if (separatedValues.has(`-${option}`)) {
                    if (offset === arg.length - 1)
                        index++;
                    break;
                }
                if (option === 's' || option === 'l')
                    break;
            }
        }
    }
    return appId;
}

export function loadConfig() {
    const xdgConfigHome = GLib.getenv('XDG_CONFIG_HOME');
    const base = xdgConfigHome && GLib.path_is_absolute(xdgConfigHome)
        ? xdgConfigHome
        : GLib.build_filenamev([GLib.get_home_dir(), '.config']);
    const path = GLib.build_filenamev([base, CONFIG_DIRECTORY, 'config.json']);

    try {
        const [loaded, contents] = Gio.File.new_for_path(path).load_contents(null);
        if (!loaded)
            throw new Error('Configuration read failed');

        const config = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(contents));
        if (config === null || typeof config !== 'object' || Array.isArray(config))
            throw new Error('Expected a JSON object');

        const {shortcut, command, 'app-id': appId} = config;
        const nonblank = value => typeof value === 'string' && value.trim().length > 0 && !value.includes('\0');
        if (!nonblank(shortcut) || !nonblank(appId) ||
            !Array.isArray(command) || !nonblank(command[0]) ||
            command.some(arg => typeof arg !== 'string' || arg.includes('\0')) ||
            commandAppId(command) !== appId)
            throw new Error('Invalid dedicated window configuration');

        return {shortcut, command, appId};
    } catch {
        console.warn('Borderless Fullscreen: config.json must contain a shortcut, command array and matching app-id');
        return null;
    }
}
