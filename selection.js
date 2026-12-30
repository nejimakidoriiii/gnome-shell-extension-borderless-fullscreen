import Meta from 'gi://Meta';

export function matchesDedicatedWindow(window, appId) {
    return window.get_client_type() === Meta.WindowClientType.WAYLAND &&
        window.get_window_type() === Meta.WindowType.NORMAL &&
        !window.is_override_redirect() &&
        window.get_wm_class() === appId;
}
