import ctypes
import os
from pathlib import Path
import struct
import subprocess
import sys
import time


EVENT = struct.Struct("iIII")
WRITE = 0x00000002 | 0x00000004 | 0x00000008
REPLACE = 0x00000040 | 0x00000080 | 0x00000100 | 0x00000200
WATCH_LOST = 0x00000400 | 0x00000800
OVERFLOW = 0x00004000
IGNORED = 0x00008000


def checked(result):
    if result < 0:
        errno = ctypes.get_errno()
        raise OSError(errno, os.strerror(errno))
    return result


def read_events(fd):
    events = []
    while True:
        try:
            data = os.read(fd, 65536)
        except BlockingIOError:
            return events
        offset = 0
        while offset < len(data):
            watch, mask, _, length = EVENT.unpack_from(data, offset)
            offset += EVENT.size
            name = data[offset:offset + length].split(b"\0", 1)[0]
            offset += length
            events.append((watch, mask, name))


def verify(path, command):
    libc = ctypes.CDLL(None, use_errno=True)
    fd = checked(libc.inotify_init1(os.O_NONBLOCK | os.O_CLOEXEC))
    try:
        directory = checked(libc.inotify_add_watch(
            fd, os.fsencode(path.parent), WRITE | REPLACE | WATCH_LOST))
        sample = path.parent / ".write-check"
        sample.write_bytes(b"")
        sample.rename(path)
        name = os.fsencode(path.name)
        if not any(wd == directory and mask & 0x80 and event_name == name
                   for wd, mask, event_name in read_events(fd)):
            raise RuntimeError("inotify did not record the test rename")

        original = b"[main]\n"
        path.write_bytes(original)
        file_watch = checked(libc.inotify_add_watch(fd, os.fsencode(path), WRITE | WATCH_LOST))
        path.write_bytes(original)
        if not any(wd == file_watch and mask & 0x02 for wd, mask, _ in read_events(fd)):
            raise RuntimeError("inotify did not record the test write")

        print(f"V4 config watch started: time_ns={time.monotonic_ns()} path={path}", flush=True)
        result = subprocess.run(command, check=False)
        changes = [(wd, mask, event_name) for wd, mask, event_name in read_events(fd)
                   if mask & (OVERFLOW | IGNORED | WATCH_LOST)
                   or wd == file_watch or (wd == directory and event_name == name)]
        same_content = path.is_file() and path.read_bytes() == original
        print(f"V4 config watch ended: time_ns={time.monotonic_ns()} exit={result.returncode} "
              f"events={changes} contents_unchanged={same_content}", flush=True)
        if changes or not same_content:
            raise RuntimeError("foot config changed or monitoring was interrupted")
        print("V4 inotify direct write and rename controls detected", flush=True)
        return result.returncode
    finally:
        os.close(fd)


if __name__ == "__main__":
    sys.exit(verify(Path(sys.argv[1]), sys.argv[2:]))
