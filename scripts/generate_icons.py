#!/usr/bin/env python3
"""Generate crisp anti-aliased RGBA PNG icons using Python stdlib only."""

from __future__ import annotations

import math
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "src" / "icons"

# (filename, canvas_size, outer_transparent_padding)
# Chrome Web Store requires 128x128 icon artwork inside the central 96x96 area (16px padding).
ICON_SPECS = [
    ("icon-16.png", 16, 0.0),
    ("icon-32.png", 32, 0.0),
    ("icon-48.png", 48, 0.0),
    ("icon-128.png", 128, 16.0),
]

SUPERSAMPLE = 4

TOP_COLOR = (0x18, 0x42, 0x7A)
BOTTOM_COLOR = (0x0D, 0x25, 0x47)
FG_COLOR = (0xFF, 0xFF, 0xFF)


def write_png(path: Path, width: int, height: int, rgba_bytes: bytes) -> None:
    def chunk(chunk_type: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)

    raw_rows = bytearray()
    stride = width * 4
    for y in range(height):
        raw_rows.append(0)  # Filter type 0 (None)
        raw_rows.extend(rgba_bytes[y * stride : (y + 1) * stride])

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw_rows), level=9)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")
    path.write_bytes(png)


def sd_rounded_box(px: float, py: float, half_w: float, half_h: float, radius: float) -> float:
    qx = abs(px) - half_w + radius
    qy = abs(py) - half_h + radius
    outside = math.hypot(max(qx, 0.0), max(qy, 0.0))
    inside = min(max(qx, qy), 0.0)
    return outside + inside - radius


def sd_segment(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
    pax, pay = px - ax, py - ay
    bax, bay = bx - ax, by - ay
    denom = bax * bax + bay * bay
    h = 0.0 if denom == 0.0 else max(0.0, min(1.0, (pax * bax + pay * bay) / denom))
    return math.hypot(pax - bax * h, pay - bay * h)


def point_in_triangle(
    px: float, py: float, ax: float, ay: float, bx: float, by: float, cx: float, cy: float
) -> bool:
    def sign(x1: float, y1: float, x2: float, y2: float, x3: float, y3: float) -> float:
        return (x1 - x3) * (y2 - y3) - (x2 - x3) * (y1 - y3)

    d1 = sign(px, py, ax, ay, bx, by)
    d2 = sign(px, py, bx, by, cx, cy)
    d3 = sign(px, py, cx, cy, ax, ay)
    has_neg = (d1 < 0) or (d2 < 0) or (d3 < 0)
    has_pos = (d1 > 0) or (d2 > 0) or (d3 > 0)
    return not (has_neg and has_pos)


def render_icon(size: int, padding: float) -> bytes:
    cx = size / 2.0
    cy = size / 2.0
    badge_size = size - 2.0 * padding
    half_badge = badge_size / 2.0
    corner_radius = badge_size * 0.22

    # Circular reset arrow geometry (clockwise arc with gap at upper-right).
    arc_radius = badge_size * 0.265
    stroke_half = badge_size * 0.072
    theta_start = math.radians(18.0)   # tail (right, slightly below middle)
    theta_end = math.radians(312.0)    # head (-48 deg, upper-right)

    # Precompute arc endpoints and arrowhead triangle.
    tail_x = cx + arc_radius * math.cos(theta_start)
    tail_y = cy + arc_radius * math.sin(theta_start)

    end_x = cx + arc_radius * math.cos(theta_end)
    end_y = cy + arc_radius * math.sin(theta_end)

    # Clockwise unit tangent at theta_end in screen coordinates (+y down).
    tx = -math.sin(theta_end)
    ty = math.cos(theta_end)
    # Outward radial unit normal.
    nx = math.cos(theta_end)
    ny = math.sin(theta_end)

    tip_x = end_x + tx * (badge_size * 0.165)
    tip_y = end_y + ty * (badge_size * 0.165)
    base_cx = end_x - tx * (badge_size * 0.025)
    base_cy = end_y - ty * (badge_size * 0.025)
    wing_half = badge_size * 0.125
    wing1_x = base_cx + nx * wing_half
    wing1_y = base_cy + ny * wing_half
    wing2_x = base_cx - nx * wing_half
    wing2_y = base_cy - ny * wing_half

    # Slight extra safety edge rounding for zero-padding icons.
    edge_inset = 0.0 if padding > 0.0 else max(0.0, size * 0.015)

    def inside_foreground(px: float, py: float) -> bool:
        dx = px - cx
        dy = py - cy
        dist = math.hypot(dx, dy)
        angle = math.atan2(dy, dx)
        if angle < 0.0:
            angle += 2.0 * math.pi

        # Arc stroke body
        if theta_start <= angle <= theta_end and abs(dist - arc_radius) <= stroke_half:
            return True

        # Round cap at tail
        if math.hypot(px - tail_x, py - tail_y) <= stroke_half:
            return True

        # Arrowhead triangle (slightly softened corners via distance would add cost; 4x4 SSAA is crisp)
        if point_in_triangle(px, py, tip_x, tip_y, wing1_x, wing1_y, wing2_x, wing2_y):
            return True

        # Small inner join bridge so arc connects cleanly to triangle base
        if sd_segment(px, py, end_x, end_y, base_cx, base_cy) <= stroke_half:
            return True

        return False

    buf = bytearray(size * size * 4)
    inv_samples = 1.0 / (SUPERSAMPLE * SUPERSAMPLE)

    for y in range(size):
        # Vertical gradient factor across badge height.
        t = (y + 0.5 - padding) / badge_size
        t = max(0.0, min(1.0, t))
        bg_r = TOP_COLOR[0] + (BOTTOM_COLOR[0] - TOP_COLOR[0]) * t
        bg_g = TOP_COLOR[1] + (BOTTOM_COLOR[1] - TOP_COLOR[1]) * t
        bg_b = TOP_COLOR[2] + (BOTTOM_COLOR[2] - TOP_COLOR[2]) * t

        for x in range(size):
            r_acc = 0.0
            g_acc = 0.0
            b_acc = 0.0
            a_acc = 0.0

            for sy in range(SUPERSAMPLE):
                py = y + (sy + 0.5) / SUPERSAMPLE
                for sx in range(SUPERSAMPLE):
                    px = x + (sx + 0.5) / SUPERSAMPLE
                    in_badge = (
                        sd_rounded_box(
                            px - cx,
                            py - cy,
                            half_badge - edge_inset,
                            half_badge - edge_inset,
                            corner_radius,
                        )
                        <= 0.0
                    )
                    if not in_badge:
                        continue

                    a_acc += 1.0
                    if inside_foreground(px, py):
                        r_acc += FG_COLOR[0]
                        g_acc += FG_COLOR[1]
                        b_acc += FG_COLOR[2]
                    else:
                        r_acc += bg_r
                        g_acc += bg_g
                        b_acc += bg_b

            idx = (y * size + x) * 4
            if a_acc == 0.0:
                buf[idx : idx + 4] = b"\x00\x00\x00\x00"
            else:
                # Straight (non-premultiplied) RGB averaged over covered samples.
                buf[idx] = max(0, min(255, int(round(r_acc / a_acc))))
                buf[idx + 1] = max(0, min(255, int(round(g_acc / a_acc))))
                buf[idx + 2] = max(0, min(255, int(round(b_acc / a_acc))))
                buf[idx + 3] = max(0, min(255, int(round(a_acc * inv_samples * 255.0))))

    return bytes(buf)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for filename, size, padding in ICON_SPECS:
        rgba = render_icon(size, padding)
        out_path = OUT_DIR / filename
        write_png(out_path, size, size, rgba)
        print(f"Generated {out_path.relative_to(ROOT)} ({size}x{size}, padding={int(padding)}px)")


if __name__ == "__main__":
    main()
