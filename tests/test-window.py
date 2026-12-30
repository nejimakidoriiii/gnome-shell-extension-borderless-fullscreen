#!/usr/bin/python3
import argparse
import array
import os
from pathlib import Path
import select
import signal
import socket
import struct
import sys
import time


def words(*values):
    return struct.pack(f"={len(values)}I", *values)


def string(value):
    raw = value.encode() + b"\0"
    return words(len(raw)) + raw.ljust((len(raw) + 3) & ~3, b"\0")


class Client:
    def __init__(self, channel, first_draw_gate, app_id_gate):
        self.channel = channel
        self.first_draw_gate = first_draw_gate
        self.app_id_gate = app_id_gate
        self.registry = {}
        self.buffer_id = 10
        self.size = (640, 480)
        self.attached_size = None

    def send(self, object_id, opcode, payload=b"", fd=None):
        message = words(object_id, (len(payload) + 8) << 16 | opcode) + payload
        ancillary = [] if fd is None else [(socket.SOL_SOCKET, socket.SCM_RIGHTS, array.array("i", [fd]))]
        sent = self.channel.sendmsg([message], ancillary)
        if sent < len(message):
            self.channel.sendall(message[sent:])

    def read(self, size):
        data = bytearray()
        while len(data) < size:
            part = self.channel.recv(size - len(data))
            if not part:
                raise EOFError("Wayland connection ended")
            data.extend(part)
        return data

    def receive(self):
        object_id, header = struct.unpack("=II", self.read(8))
        return object_id, header & 0xffff, self.read((header >> 16) - 8)

    def bind(self, name, object_id):
        global_id = self.registry[name]
        self.send(2, 0, words(global_id) + string(name) + words(1, object_id))

    def draw(self):
        width, height = self.size
        if self.attached_size != self.size:
            pool, buffer = self.buffer_id, self.buffer_id + 1
            self.buffer_id += 2
            stride = width * 4
            length = stride * height
            fd = os.memfd_create("test-window", os.MFD_CLOEXEC)
            try:
                os.ftruncate(fd, length)
                self.send(5, 0, words(pool, length), fd)
            finally:
                os.close(fd)
            self.send(pool, 0, words(buffer, 0, width, height, stride, 1))
            self.send(pool, 1)
            self.send(7, 1, words(buffer, 0, 0))
            self.send(7, 2, words(0, 0, width, height))
            self.send(8, 3, words(0, 0, width, height))
            self.send(7, 6)
            self.send(buffer, 0)
            self.attached_size = self.size
        else:
            self.send(7, 6)

    def run(self, app_id, request_log):
        self.send(1, 1, words(2))
        self.send(1, 0, words(3))
        while True:
            object_id, opcode, payload = self.receive()
            if object_id == 3:
                break
            if object_id == 2 and opcode == 0:
                name, length = struct.unpack_from("=II", payload)
                self.registry[bytes(payload[8:8 + length - 1]).decode()] = name
        self.bind("wl_compositor", 4)
        self.bind("wl_shm", 5)
        self.bind("xdg_wm_base", 6)
        self.send(4, 0, words(7))
        self.send(6, 2, words(8, 7))
        self.send(8, 1, words(9))
        self.send(9, 2, string("Dedicated test application"))
        if self.app_id_gate is not None:
            self.wait_for_release(self.app_id_gate)
        self.send(9, 3, string(app_id))
        with open(request_log, "x", encoding="utf-8") if request_log is not None else open(os.devnull, "w") as log:
            if request_log is None:
                self.run_events(log, None, None)
                return
            self.bind("wl_seat", 10)
            self.send(10, 1, words(11))
            self.buffer_id = 12
            reader, writer = os.pipe2(os.O_NONBLOCK | os.O_CLOEXEC)
            previous_fd = signal.set_wakeup_fd(writer)
            previous_handler = signal.signal(signal.SIGUSR1, lambda *_: None)
            try:
                with open(request_log + ".keys", "x", encoding="utf-8") as keys:
                    self.run_events(log, reader, keys)
            finally:
                signal.signal(signal.SIGUSR1, previous_handler)
                signal.set_wakeup_fd(previous_fd)
                os.close(writer)
                os.close(reader)

    def run_events(self, log, reader, keys):
        self.send(7, 6)
        sources = [self.channel] if reader is None else [self.channel, reader]
        pending_sync = False
        while True:
            ready, _, _ = select.select(sources, [], [])
            if reader in ready:
                for _ in os.read(reader, 4096):
                    if pending_sync:
                        raise RuntimeError("Repeated minimize request before compositor acknowledgment")
                    self.send(9, 13)
                    self.send(1, 0, words(3))
                    pending_sync = True
            if self.channel not in ready:
                continue
            object_id, opcode, payload = self.receive()
            if object_id == 6 and opcode == 0:
                self.send(6, 3, payload)
            elif object_id == 9 and opcode == 0:
                width, height = struct.unpack_from("=ii", payload)
                if width > 0 and height > 0:
                    self.size = (width, height)
            elif object_id == 9 and opcode == 1:
                return
            elif object_id == 8 and opcode == 0:
                self.send(8, 4, payload)
                if self.attached_size is None and self.first_draw_gate is not None:
                    self.wait_for_release(self.first_draw_gate)
                self.draw()
            elif object_id == 1 and opcode == 0:
                raise RuntimeError(f"Wayland protocol error: {payload!r}")
            elif object_id == 1 and opcode == 1 and pending_sync and payload == words(3):
                print("minimize acknowledged", file=log, flush=True)
                pending_sync = False
            elif object_id == 11 and opcode == 3:
                _, _, key, state = struct.unpack("=IIII", payload)
                print(key, state, file=keys, flush=True)

    def wait_for_release(self, gate):
        gate.with_suffix(".ready").write_text(str(time.monotonic_ns() // 1000))
        deadline = time.monotonic() + 12
        while not gate.exists():
            if time.monotonic() >= deadline:
                raise TimeoutError(f"Startup gate was not released: {gate.name}")
            time.sleep(0.01)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("app_id")
    parser.add_argument("request_log", nargs="?")
    parser.add_argument("--first-draw-gate", type=Path)
    parser.add_argument("--app-id-gate", type=Path)
    argv = sys.argv[1:]
    if argv:
        argv[0] = argv[0].removeprefix("--app-id=")
    args = parser.parse_args(argv)
    with socket.socket(fileno=int(os.environ["WAYLAND_SOCKET"])) as connection:
        Client(connection, args.first_draw_gate, args.app_id_gate).run(args.app_id, args.request_log)
