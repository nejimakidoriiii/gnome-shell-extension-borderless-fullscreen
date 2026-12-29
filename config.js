import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const CONFIG_DIRECTORY = 'gnome-shell-extension-borderless-fullscreen';

export function loadRegisteredAppIds() {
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

        const ids = config['app-ids'];
        if (!Object.hasOwn(config, 'app-ids') || !Array.isArray(ids) || ids.some(id => typeof id !== 'string'))
            throw new Error('Expected app-ids to be an array of strings');

        return new Set(ids);
    } catch {
        console.warn('Borderless Fullscreen: unable to load valid app-ids from config.json');
        return new Set();
    }
}
