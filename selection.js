export function isCandidate(registered, window, primaryIndex, meta) {
    const maximized = window.get_maximized();
    return window.get_client_type() === meta.WindowClientType.WAYLAND &&
        window.get_window_type() === meta.WindowType.NORMAL &&
        !window.is_override_redirect() &&
        registered.has(window.get_wm_class()) &&
        window.get_monitor() === primaryIndex &&
        !window.is_fullscreen() &&
        (maximized === 0 || maximized === meta.MaximizeFlags.BOTH);
}
