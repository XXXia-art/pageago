"""Regenerate the starter theme's placeholder scenes and sounds. Standard library only.

The art is deliberately plain: replace the files in assets/ with your own and keep the
same names (or edit manifest.json). Limits: scenes up to 256 KiB and 2048 px per side;
sounds PCM WAV, at most 1.5 s and 128 KiB.
"""
import math
import struct
import wave
import zlib
from pathlib import Path

assets = Path(__file__).resolve().parent / "assets"
assets.mkdir(exist_ok=True)
WIDTH, HEIGHT = 864, 360


def mix(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def scene(name, top, bottom, disc, disc_color, disc_center):
    cx, cy = disc_center
    rows = []
    for y in range(HEIGHT):
        sky = mix(top, bottom, y / (HEIGHT - 1))
        row = bytearray([0])  # PNG filter type 0
        for x in range(WIDTH):
            inside = (x - cx) ** 2 + (y - cy) ** 2 <= disc ** 2
            row += bytes(disc_color if inside else sky)
        rows.append(bytes(row))

    def chunk(kind, data):
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))

    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", WIDTH, HEIGHT, 8, 2, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(b"".join(rows), 9)) + chunk(b"IEND", b"")
    (assets / name).write_bytes(png)


def tone(name, parts, rate=22050):
    """parts: [(frequency Hz, seconds)], each with a short fade so the clip does not click."""
    samples = []
    for freq, seconds in parts:
        count = int(rate * seconds)
        for i in range(count):
            fade = min(1, i / 120, (count - i) / (count * 0.8))
            samples.append(int(9000 * fade * math.sin(2 * math.pi * freq * i / rate)))
    with wave.open(str(assets / name), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(rate)
        out.writeframes(struct.pack("<" + "h" * len(samples), *samples))


scene("day.png", (226, 214, 192), (239, 232, 220), 46, (214, 170, 110), (640, 96))
scene("night.png", (52, 48, 42), (92, 84, 72), 38, (240, 232, 214), (220, 96))
tone("dial.wav", [(880, 0.04)])
tone("select.wav", [(660, 0.07), (990, 0.11)])
print("wrote", ", ".join(sorted(p.name for p in assets.iterdir())))
