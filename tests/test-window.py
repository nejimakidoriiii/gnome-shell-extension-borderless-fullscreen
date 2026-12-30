#!/usr/bin/python3
import array
import os
import socket
import struct
import sys


def words(*values):
    return struct.pack(f"={len(values)}I", *values)


def string(value):
    raw = value.encode() + b"\0"
    return words(len(raw)) + raw.ljust((len(raw) + 3) & ~3, b"\0")


class Client:
    def __init__(self, channel):
        self.channel = channel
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

    def run(self, app_id):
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
        self.send(9, 3, string(app_id))
        self.send(7, 6)

        while True:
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
                self.draw()
            elif object_id == 1 and opcode == 0:
                raise RuntimeError(f"Wayland protocol error: {payload!r}")


if __name__ == "__main__":
    with socket.socket(fileno=int(os.environ["WAYLAND_SOCKET"])) as connection:
        Client(connection).run(sys.argv[1].removeprefix("--app-id="))
