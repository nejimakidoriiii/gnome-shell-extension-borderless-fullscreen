export function hasPlacement(window, monitor) {
    const frame = window.get_frame_rect();
    return !window.is_fullscreen() && window.get_maximized() === 0 &&
        frame.x === monitor.x && frame.y === monitor.y &&
        frame.width === monitor.width && frame.height === monitor.height;
}

export function restoreNormalState(window) {
    if (window.is_fullscreen())
        window.unmake_fullscreen();
    const maximized = window.get_maximized();
    if (maximized)
        window.unmaximize(maximized);
}

export function requestPlacement(window, monitor) {
    window.move_resize_frame(true, monitor.x, monitor.y, monitor.width, monitor.height);
}
