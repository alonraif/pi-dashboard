"""Ask the local DNS server for an address. Use: dnsprobe.py NAME. The exit code is 0 if there is an answer."""
import os, socket, struct, sys, time


def dns(name):
    """Returns (first IPv4 address, milliseconds) or (None, None)."""
    q = struct.pack(">HHHHHH", os.getpid() & 0xffff, 0x100, 1, 0, 0, 0)
    q += b"".join(bytes([len(p)]) + p.encode() for p in name.split(".")) + b"\0\0\1\0\1"
    t = time.monotonic()
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.settimeout(4); s.connect(("127.0.0.1", 53)); s.send(q); a = s.recv(2048)
        ms = (time.monotonic() - t) * 1000; i = len(q)
        for _ in range(struct.unpack(">H", a[6:8])[0]):
            while a[i] and a[i] < 192: i += a[i] + 1
            i += 2 if a[i] >= 192 else 1
            typ, _c, _ttl, n = struct.unpack(">HHIH", a[i:i + 10]); i += 10
            if typ == 1: return ".".join(map(str, a[i:i + 4])), round(ms, 1)
            i += n
    except (OSError, IndexError, struct.error): pass
    return None, None


if __name__ == "__main__":
    address, ms = dns(sys.argv[1])
    print("%s: %s" % (sys.argv[1], address or "no answer"))
    sys.exit(0 if address and address != "0.0.0.0" else 1)
