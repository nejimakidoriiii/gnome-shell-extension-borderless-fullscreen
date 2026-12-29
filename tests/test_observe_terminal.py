import fcntl
import json
import os
from pathlib import Path
import pty
import select
import signal
import struct
import sys
import tempfile
import termios
import time
import unittest


class ObserveTerminalTest(unittest.TestCase):
    def test_sampling_input_and_resize_then_restore_on_one_terminal(self):
        with tempfile.TemporaryDirectory() as scratch:
            log = Path(scratch) / "terminal.jsonl"
            probe = Path(__file__).with_name("observe-terminal.py")

            def resize(fd, rows, columns):
                fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, columns, 0, 0))

            child, terminal = pty.fork()
            if child == 0:
                resize(sys.stdin.fileno(), 24, 80)
                os.execv(sys.executable, [sys.executable, str(probe), str(log)])
            try:
                def await_event(kind, after=0):
                    deadline = time.monotonic() + 3
                    while time.monotonic() < deadline:
                        if log.exists():
                            for line in log.read_text().splitlines(keepends=True):
                                if not line.endswith("\n"):
                                    break
                                event = json.loads(line)
                                if event["sequence"] > after and event["event"] == kind:
                                    self.assertEqual(event["pid"], child)
                                    return event
                        time.sleep(0.01)
                    output = os.read(terminal, 4096) if select.select([terminal], [], [], 0)[0] else b""
                    self.fail(f"No {kind} event after {after}; terminal output: {output!r}")

                def size(event):
                    return event["rows"], event["columns"]

                ready = await_event("ready")
                self.assertEqual(size(ready), (24, 80))
                os.write(terminal, b"k")
                received = await_event("input", ready["sequence"])
                self.assertEqual(received["bytes_hex"], "6b")
                self.assertEqual(size(received), (24, 80))

                resize(terminal, 25, 81)
                resized = await_event("resize", received["sequence"])
                self.assertEqual(size(resized), (25, 81))
                resize(terminal, 24, 80)
                restored = await_event("resize", resized["sequence"])
                self.assertEqual(size(restored), (24, 80))

                os.kill(child, signal.SIGUSR1)
                sample = await_event("sample", restored["sequence"])
                self.assertEqual(size(sample), (24, 80))
                times = [event["time_ns"] for event in [ready, received, resized, restored, sample]]
                self.assertEqual(times, sorted(set(times)))
            finally:
                os.kill(child, signal.SIGKILL)
                os.waitpid(child, 0)
                os.close(terminal)


if __name__ == "__main__":
    unittest.main()
