import fcntl
import json
import os
import selectors
import signal
import struct
import sys
import termios
import time
import tty


def observe(log, mouse):
    terminal = sys.stdin.fileno()
    original = termios.tcgetattr(terminal)
    reader, writer = os.pipe2(os.O_NONBLOCK | os.O_CLOEXEC)
    handlers = {signal.SIGWINCH: "resize", signal.SIGUSR1: "sample"}
    previous = signal.set_wakeup_fd(writer)
    previous_handlers = {sig: signal.signal(sig, lambda *_: None) for sig in handlers}
    sequence = 0

    def record(event, **fields):
        nonlocal sequence
        rows, columns, _, _ = struct.unpack("HHHH", fcntl.ioctl(terminal, termios.TIOCGWINSZ, bytes(8)))
        sequence += 1
        print(json.dumps(dict(sequence=sequence, time_ns=time.monotonic_ns(), pid=os.getpid(),
                              event=event, rows=rows, columns=columns, **fields)), file=log, flush=True)

    try:
        tty.setraw(terminal)
        if mouse:
            os.write(sys.stdout.fileno(), b"\x1b[?1000h\x1b[?1006h")
        with selectors.DefaultSelector() as selector:
            selector.register(reader, selectors.EVENT_READ)
            selector.register(terminal, selectors.EVENT_READ)
            record("ready")
            while True:
                for key, _ in selector.select():
                    data = os.read(key.fd, 4096)
                    if key.fd == reader:
                        for sig in data:
                            record(handlers[sig])
                    elif data:
                        record("input", bytes_hex=data.hex())
                    else:
                        return
    finally:
        if mouse:
            os.write(sys.stdout.fileno(), b"\x1b[?1006l\x1b[?1000l")
        termios.tcsetattr(terminal, termios.TCSANOW, original)
        for sig, handler in previous_handlers.items():
            signal.signal(sig, handler)
        signal.set_wakeup_fd(previous)
        os.close(reader)
        os.close(writer)


if __name__ == "__main__":
    with open(sys.argv[1], "x", encoding="utf-8") as events:
        observe(events, sys.argv[2:] == ["--mouse"])
