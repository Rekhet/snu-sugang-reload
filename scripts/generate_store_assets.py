#!/usr/bin/env python3
"""Render Chrome Web Store promotional tiles as opaque 24-bit RGB PNGs (no alpha)."""

from __future__ import annotations

import shutil
import struct
import subprocess
import tempfile
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "store-assets"

BG_FALLBACK = (0x0D, 0x25, 0x47)

SMALL_TILE_HTML = """<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 440px;
    height: 280px;
    overflow: hidden;
    font-family: "Liberation Sans", "NanumGothic", "Noto Sans KR", sans-serif;
    background: linear-gradient(145deg, #1a4b8c 0%, #0f2c59 55%, #091b36 100%);
    color: #ffffff;
  }
  .canvas {
    position: relative;
    width: 440px;
    height: 280px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 24px 28px;
  }
  .glow {
    position: absolute;
    width: 340px;
    height: 340px;
    border-radius: 50%;
    top: -120px;
    right: -90px;
    background: radial-gradient(circle, rgba(96, 165, 250, 0.22) 0%, rgba(96, 165, 250, 0) 70%);
  }
  .badge {
    position: relative;
    width: 72px;
    height: 72px;
    border-radius: 18px;
    background: linear-gradient(180deg, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.08) 100%);
    border: 1px solid rgba(255, 255, 255, 0.28);
    box-shadow: 0 10px 26px rgba(4, 12, 28, 0.4);
    display: flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 18px;
  }
  h1 {
    position: relative;
    font-size: 30px;
    font-weight: 700;
    letter-spacing: -0.02em;
    line-height: 1.15;
    margin-bottom: 8px;
  }
  .sub {
    position: relative;
    font-family: "NanumGothic", "Liberation Sans", "Noto Sans KR", sans-serif;
    font-size: 14px;
    font-weight: 700;
    color: rgba(255, 255, 255, 0.88);
    margin-bottom: 18px;
    letter-spacing: -0.01em;
  }
  .pill {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 12px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.12);
    border: 1px solid rgba(255, 255, 255, 0.22);
    font-size: 12px;
    font-weight: 700;
    color: #dbeafe;
    letter-spacing: 0.01em;
  }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #60a5fa;
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="glow"></div>
    <div class="badge">
      <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 12a9 9 0 1 1-3-6.7L21 8"></path>
        <path d="M21 3v5h-5"></path>
      </svg>
    </div>
    <h1>SNU Sugang Reload</h1>
    <p class="sub">서울대학교 수강신청 사이트용 새로고침 도구</p>
    <div class="pill"><span class="dot"></span>sugang.snu.ac.kr</div>
  </div>
</body>
</html>
"""

MARQUEE_TILE_HTML = """<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1400px;
    height: 560px;
    overflow: hidden;
    font-family: "Liberation Sans", "NanumGothic", "Noto Sans KR", sans-serif;
    background: linear-gradient(125deg, #1b4f94 0%, #0f2c59 52%, #081830 100%);
    color: #ffffff;
  }
  .canvas {
    position: relative;
    width: 1400px;
    height: 560px;
    padding: 0 92px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 56px;
  }
  .glow-a {
    position: absolute;
    width: 680px;
    height: 680px;
    border-radius: 50%;
    top: -260px;
    left: -140px;
    background: radial-gradient(circle, rgba(96, 165, 250, 0.2) 0%, rgba(96, 165, 250, 0) 68%);
  }
  .glow-b {
    position: absolute;
    width: 620px;
    height: 620px;
    border-radius: 50%;
    bottom: -260px;
    right: 60px;
    background: radial-gradient(circle, rgba(59, 130, 246, 0.22) 0%, rgba(59, 130, 246, 0) 70%);
  }
  .left {
    position: relative;
    width: 640px;
    flex-shrink: 0;
  }
  .brand-row {
    display: flex;
    align-items: center;
    gap: 18px;
    margin-bottom: 28px;
  }
  .badge {
    width: 78px;
    height: 78px;
    border-radius: 20px;
    background: linear-gradient(180deg, rgba(255, 255, 255, 0.18) 0%, rgba(255, 255, 255, 0.08) 100%);
    border: 1px solid rgba(255, 255, 255, 0.3);
    box-shadow: 0 14px 32px rgba(4, 12, 28, 0.42);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .eyebrow {
    font-size: 16px;
    font-weight: 700;
    color: #93c5fd;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  h1 {
    font-size: 62px;
    font-weight: 700;
    line-height: 1.08;
    letter-spacing: -0.025em;
    margin-bottom: 18px;
  }
  .sub {
    font-family: "NanumGothic", "Liberation Sans", "Noto Sans KR", sans-serif;
    font-size: 24px;
    font-weight: 700;
    color: rgba(255, 255, 255, 0.9);
    margin-bottom: 34px;
    line-height: 1.35;
  }
  .pills {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }
  .pill {
    padding: 9px 18px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.11);
    border: 1px solid rgba(255, 255, 255, 0.22);
    font-size: 15px;
    font-weight: 700;
    color: #e0f2fe;
  }
  .right {
    position: relative;
    width: 520px;
    flex-shrink: 0;
  }
  .window {
    position: relative;
    width: 520px;
    height: 360px;
    border-radius: 14px;
    background: #f8fafc;
    border: 1px solid rgba(255, 255, 255, 0.35);
    box-shadow: 0 28px 64px rgba(3, 10, 24, 0.55);
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .chrome-bar {
    height: 46px;
    background: #e9eff7;
    border-bottom: 1px solid #d5dfec;
    display: flex;
    align-items: center;
    padding: 0 16px;
    gap: 14px;
  }
  .dots {
    display: flex;
    gap: 7px;
  }
  .dots span {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: #b6c3d4;
  }
  .omnibox {
    flex: 1;
    height: 28px;
    border-radius: 999px;
    background: #ffffff;
    border: 1px solid #d3dceb;
    display: flex;
    align-items: center;
    padding: 0 14px;
    font-size: 13px;
    font-weight: 700;
    color: #0f2c59;
    gap: 7px;
  }
  .lock {
    width: 8px;
    height: 8px;
    border-radius: 2px;
    background: #16a34a;
  }
  .page {
    position: relative;
    flex: 1;
    padding: 26px 26px 24px;
    background: #f4f7fb;
  }
  .skeleton-header {
    width: 54%;
    height: 22px;
    border-radius: 6px;
    background: #cbd5e1;
    margin-bottom: 18px;
  }
  .skeleton-card {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    padding: 18px;
    margin-bottom: 14px;
  }
  .line {
    height: 12px;
    border-radius: 6px;
    background: #e2e8f0;
    margin-bottom: 10px;
  }
  .line.short { width: 62%; margin-bottom: 0; }
  .line.med { width: 84%; }
  .line.accent { width: 38%; background: #bfdbfe; height: 14px; margin-bottom: 12px; }
  .grid-row {
    display: flex;
    gap: 12px;
  }
  .grid-box {
    flex: 1;
    height: 76px;
    border-radius: 10px;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    padding: 14px;
  }
  .fab-wrap {
    position: absolute;
    right: 26px;
    bottom: 24px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
  }
  .tooltip {
    padding: 5px 11px;
    border-radius: 6px;
    background: #0f172a;
    color: #ffffff;
    font-size: 12px;
    font-weight: 700;
    box-shadow: 0 6px 16px rgba(15, 23, 42, 0.25);
  }
  .fab {
    width: 68px;
    height: 68px;
    border-radius: 50%;
    background: linear-gradient(180deg, #18427a 0%, #0d2547 100%);
    border: 2px solid rgba(255, 255, 255, 0.85);
    box-shadow: 0 12px 28px rgba(15, 44, 89, 0.42), 0 0 0 6px rgba(24, 66, 122, 0.14);
    display: flex;
    align-items: center;
    justify-content: center;
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="glow-a"></div>
    <div class="glow-b"></div>
    <div class="left">
      <div class="brand-row">
        <div class="badge">
          <svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 12a9 9 0 1 1-3-6.7L21 8"></path>
            <path d="M21 3v5h-5"></path>
          </svg>
        </div>
        <span class="eyebrow">Chrome &amp; Firefox Extension</span>
      </div>
      <h1>SNU Sugang Reload</h1>
      <p class="sub">서울대학교 수강신청 사이트용 새로고침 도구</p>
      <div class="pills">
        <span class="pill">One-click Reload</span>
        <span class="pill">sugang.snu.ac.kr</span>
        <span class="pill">Chrome &amp; Firefox</span>
      </div>
    </div>

    <div class="right">
      <div class="window">
        <div class="chrome-bar">
          <div class="dots"><span></span><span></span><span></span></div>
          <div class="omnibox"><span class="lock"></span>sugang.snu.ac.kr</div>
        </div>
        <div class="page">
          <div class="skeleton-header"></div>
          <div class="skeleton-card">
            <div class="line accent"></div>
            <div class="line med"></div>
            <div class="line short"></div>
          </div>
          <div class="grid-row">
            <div class="grid-box">
              <div class="line"></div>
              <div class="line short"></div>
            </div>
            <div class="grid-box">
              <div class="line"></div>
              <div class="line short"></div>
            </div>
          </div>
          <div class="fab-wrap">
            <div class="tooltip">Reload</div>
            <div class="fab">
              <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 12a9 9 0 1 1-3-6.7L21 8"></path>
                <path d="M21 3v5h-5"></path>
              </svg>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>
"""


def _paeth(a: int, b: int, c: int) -> int:
    p = a + b - c
    pa = abs(p - a)
    pb = abs(p - b)
    pc = abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    if pb <= pc:
        return b
    return c


def decode_png_to_rgb24(path: Path) -> tuple[int, int, bytes]:
    """Decode an 8-bit RGB/RGBA PNG (all 5 scanline filters) into raw 24-bit RGB bytes."""
    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"Invalid PNG signature: {path}")

    pos = 8
    width = height = bit_depth = color_type = interlace = None
    idat = bytearray()

    while pos < len(data):
        length = struct.unpack(">I", data[pos : pos + 4])[0]
        ctype = data[pos + 4 : pos + 8]
        chunk = data[pos + 8 : pos + 8 + length]
        pos += 12 + length
        if ctype == b"IHDR":
            width, height, bit_depth, color_type, _comp, _filt, interlace = struct.unpack(
                ">IIBBBBB", chunk
            )
        elif ctype == b"IDAT":
            idat.extend(chunk)
        elif ctype == b"IEND":
            break

    if width is None or height is None:
        raise ValueError(f"Missing IHDR in {path}")
    if bit_depth != 8 or color_type not in (2, 6) or interlace != 0:
        raise ValueError(
            f"Unsupported PNG format in {path}: bit_depth={bit_depth}, color_type={color_type}, interlace={interlace}"
        )

    bpp = 3 if color_type == 2 else 4
    stride = width * bpp
    raw = zlib.decompress(bytes(idat))
    expected_len = height * (stride + 1)
    if len(raw) != expected_len:
        raise ValueError(f"Unexpected decompressed PNG size: {len(raw)} != {expected_len}")

    recon = bytearray(height * stride)
    for y in range(height):
        filt = raw[y * (stride + 1)]
        row_src = raw[y * (stride + 1) + 1 : (y + 1) * (stride + 1)]
        row_off = y * stride
        prev_off = (y - 1) * stride

        for i in range(stride):
            x_val = row_src[i]
            left = recon[row_off + i - bpp] if i >= bpp else 0
            up = recon[prev_off + i] if y > 0 else 0
            up_left = recon[prev_off + i - bpp] if (y > 0 and i >= bpp) else 0

            if filt == 0:
                val = x_val
            elif filt == 1:
                val = (x_val + left) & 0xFF
            elif filt == 2:
                val = (x_val + up) & 0xFF
            elif filt == 3:
                val = (x_val + ((left + up) >> 1)) & 0xFF
            elif filt == 4:
                val = (x_val + _paeth(left, up, up_left)) & 0xFF
            else:
                raise ValueError(f"Unsupported PNG filter {filt} at row {y}")
            recon[row_off + i] = val

    if color_type == 2:
        return width, height, bytes(recon)

    rgb = bytearray(width * height * 3)
    bg_r, bg_g, bg_b = BG_FALLBACK
    for p_idx in range(width * height):
        r = recon[p_idx * 4]
        g = recon[p_idx * 4 + 1]
        b = recon[p_idx * 4 + 2]
        a = recon[p_idx * 4 + 3]
        if a == 255:
            rgb[p_idx * 3] = r
            rgb[p_idx * 3 + 1] = g
            rgb[p_idx * 3 + 2] = b
        else:
            inv_a = 255 - a
            rgb[p_idx * 3] = (r * a + bg_r * inv_a + 127) // 255
            rgb[p_idx * 3 + 1] = (g * a + bg_g * inv_a + 127) // 255
            rgb[p_idx * 3 + 2] = (b * a + bg_b * inv_a + 127) // 255

    return width, height, bytes(rgb)


def write_rgb24_png(path: Path, width: int, height: int, rgb_bytes: bytes) -> None:
    def chunk(chunk_type: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)

    stride = width * 3
    raw_rows = bytearray()
    for y in range(height):
        raw_rows.append(0)
        raw_rows.extend(rgb_bytes[y * stride : (y + 1) * stride])

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    idat = zlib.compress(bytes(raw_rows), level=9)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")
    path.write_bytes(png)


def verify_rgb24_png(path: Path, expected_w: int, expected_h: int) -> None:
    data = path.read_bytes()
    assert data[:8] == b"\x89PNG\r\n\x1a\n", f"Bad PNG header: {path}"
    length = struct.unpack(">I", data[8:12])[0]
    assert length == 13 and data[12:16] == b"IHDR", f"Bad IHDR in {path}"
    width, height, bit_depth, color_type = struct.unpack(">IIBB", data[16:26])
    assert (width, height) == (expected_w, expected_h), (
        f"{path.name}: expected {expected_w}x{expected_h}, got {width}x{height}"
    )
    assert bit_depth == 8 and color_type == 2, (
        f"{path.name}: expected 24-bit RGB (bit_depth=8, color_type=2), "
        f"got bit_depth={bit_depth}, color_type={color_type}"
    )


def render_tile(chrome_bin: str, html_content: str, width: int, height: int, out_path: Path) -> None:
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        html_path = tmp / "tile.html"
        raw_png = tmp / "raw.png"
        html_path.write_text(html_content, encoding="utf-8")

        cmd = [
            chrome_bin,
            "--headless=new",
            "--no-sandbox",
            "--disable-gpu",
            "--disable-dev-shm-usage",
            "--hide-scrollbars",
            "--force-device-scale-factor=1",
            f"--window-size={width},{height}",
            f"--screenshot={raw_png}",
            html_path.as_uri(),
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, check=False)
        if result.returncode != 0 or not raw_png.is_file():
            raise RuntimeError(
                f"Chrome screenshot failed (code={result.returncode}): {result.stderr.strip()}"
            )

        dec_w, dec_h, rgb = decode_png_to_rgb24(raw_png)
        if (dec_w, dec_h) != (width, height):
            raise RuntimeError(
                f"Rendered size mismatch for {out_path.name}: got {dec_w}x{dec_h}, expected {width}x{height}"
            )

        write_rgb24_png(out_path, width, height, rgb)
        verify_rgb24_png(out_path, width, height)


def main() -> None:
    chrome_bin = shutil.which("google-chrome") or shutil.which("chromium")
    if not chrome_bin:
        raise SystemExit("google-chrome or chromium binary is required to render store assets.")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    specs = [
        ("promo-small-440x280.png", SMALL_TILE_HTML, 440, 280),
        ("promo-marquee-1400x560.png", MARQUEE_TILE_HTML, 1400, 560),
    ]
    for filename, html, width, height in specs:
        out_path = OUT_DIR / filename
        render_tile(chrome_bin, html, width, height, out_path)
        print(f"Generated {out_path.relative_to(ROOT)} ({width}x{height}, 24-bit RGB, no alpha, {out_path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
