export function hasPlacement(window, monitor) {
    const frame = window.get_frame_rect();
    return !window.is_fullscreen() && window.get_maximized() === 0 &&
        frame.x === monitor.x && frame.y === monitor.y &&
        frame.width === monitor.width && frame.height === monitor.height;
}

export function requestPlacement(window, monitor, maximizeBoth) {
    if (window.get_maximized() === maximizeBoth)
        window.unmaximize(maximizeBoth);
    window.move_resize_frame(true, monitor.x, monitor.y, monitor.width, monitor.height);
}
