#!/usr/bin/env python3
"""
Game Asset Cutout, Defringing, Resizing & QA Contact-Sheet Processor.

Turns opaque Nano Banana renders on a flat chroma-key backdrop into clean,
halo-free, tightly trimmed transparent PNG sprites and renders a 3-background
QA proof sheet (checkerboard, warm cream #faf6ec, dark ink #1f1d18).

Usage:
  python3 scripts/process-game-assets.py process INPUT OUTPUT \
      [--size WxH | --width W | --max-dim N] [--square] [--pad 2] \
      [--bg auto|#RRGGBB] [--tol 38] [--feather 22] [--despill 0.85]

  python3 scripts/process-game-assets.py sheet OUT_SHEET IMG1 [IMG2 ...] \
      [--cell 220] [--labels label1,label2,...]

  python3 scripts/process-game-assets.py tile-x INPUT OUTPUT --size WxH [--blend 16]
"""

import argparse
import os
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont


def parse_hex_color(value: str) -> np.ndarray:
    h = value.lstrip("#")
    if len(h) != 6:
        raise ValueError(f"Invalid hex color: {value}")
    return np.array([int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)], dtype=np.float32)


def estimate_corner_bg(rgb: np.ndarray, patch: int = 12) -> np.ndarray:
    """Median RGB across the 4 outer corner patches."""
    h, w, _ = rgb.shape
    p = min(patch, max(2, min(h, w) // 16))
    corners = np.concatenate(
        [
            rgb[:p, :p].reshape(-1, 3),
            rgb[:p, w - p :].reshape(-1, 3),
            rgb[h - p :, :p].reshape(-1, 3),
            rgb[h - p :, w - p :].reshape(-1, 3),
        ],
        axis=0,
    )
    return np.median(corners, axis=0).astype(np.float32)


def color_distance(rgb: np.ndarray, bg: np.ndarray) -> np.ndarray:
    """Weighted Euclidean RGB distance (approximates perceptual sensitivity)."""
    diff = rgb - bg[None, None, :]
    r_mean = 0.5 * (rgb[:, :, 0] + bg[0])
    wr = 2.0 + r_mean / 256.0
    wg = 4.0
    wb = 2.0 + (255.0 - r_mean) / 256.0
    return np.sqrt((wr * diff[:, :, 0] ** 2 + wg * diff[:, :, 1] ** 2 + wb * diff[:, :, 2] ** 2) / 9.0)


def border_flood_fill(mask: np.ndarray) -> np.ndarray:
    """Return boolean mask of True pixels connected to the outer image border."""
    h, w = mask.shape
    visited = np.zeros((h, w), dtype=bool)
    q = deque()

    for x in range(w):
        if mask[0, x] and not visited[0, x]:
            visited[0, x] = True
            q.append((0, x))
        if mask[h - 1, x] and not visited[h - 1, x]:
            visited[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if mask[y, 0] and not visited[y, 0]:
            visited[y, 0] = True
            q.append((y, 0))
        if mask[y, w - 1] and not visited[y, w - 1]:
            visited[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not visited[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    return visited


def dilate_bool(mask: np.ndarray, radius: int) -> np.ndarray:
    """Fast 2D binary dilation using shifted slices (square structuring element)."""
    out = mask.copy()
    for _ in range(radius):
        padded = np.pad(out, 1, mode="constant", constant_values=False)
        out = (
            padded[0:-2, 0:-2]
            | padded[0:-2, 1:-1]
            | padded[0:-2, 2:]
            | padded[1:-1, 0:-2]
            | padded[1:-1, 1:-1]
            | padded[1:-1, 2:]
            | padded[2:, 0:-2]
            | padded[2:, 1:-1]
            | padded[2:, 2:]
        )
    return out


def extract_clean_alpha(
    img: Image.Image,
    bg_spec: str = "auto",
    tol: float = 42.0,
    feather: float = 28.0,
    despill: float = 0.85,
    key_holes: bool = True,
) -> Image.Image:
    """
    Border-seeded chroma-key extraction + optional interior chroma-hole keying
    + edge alpha feathering + spill decontamination.
    """
    rgba = img.convert("RGBA")
    arr = np.array(rgba, dtype=np.float32)
    rgb = arr[:, :, :3]
    orig_alpha = arr[:, :, 3] / 255.0

    bg = estimate_corner_bg(rgb) if bg_spec == "auto" else parse_hex_color(bg_spec)
    dist = color_distance(rgb, bg)

    # 1. Border-connected definite + soft background region
    soft_thresh = tol + feather
    bg_candidate = dist <= soft_thresh
    connected_bg = border_flood_fill(bg_candidate)

    # Optionally include enclosed interior holes matching a vivid chroma-key backdrop
    # (e.g. gaps between carrot leaves or fork tines & herb leaves)
    if key_holes:
        # Check if bg is a saturated chroma-key color (high max-min channel spread)
        bg_spread = float(bg.max() - bg.min())
        if bg_spread > 140.0:
            hole_thresh = tol + feather * 0.75
            connected_bg = connected_bg | (dist <= hole_thresh)

    # 2. Compute smooth alpha ONLY inside the border-connected background band
    alpha = orig_alpha.copy()
    hard_bg = connected_bg & (dist <= tol)
    alpha[hard_bg] = 0.0

    transition = connected_bg & (dist > tol) & (dist <= soft_thresh)
    if feather > 0:
        t = np.clip((dist[transition] - tol) / feather, 0.0, 1.0)
        # Smoothstep for clean anti-aliased edge
        t = t * t * (3.0 - 2.0 * t)
        alpha[transition] = np.minimum(alpha[transition], t)

    # 3. Color-spill decontamination on boundary pixels (removes chroma fringe)
    out_rgb = rgb.copy()
    if despill > 0:
        # Target both semi-transparent edge pixels and a 2px inner rim touching bg
        rim = dilate_bool(connected_bg, 2) & (~hard_bg) & (alpha > 0.01)

        # Un-premultiply background contribution: C_fg = (C_obs - (1 - a) * C_bg) / a
        safe_a = np.maximum(alpha, 0.15)
        unmixed = (rgb - (1.0 - alpha[:, :, None]) * bg[None, None, :]) / safe_a[:, :, None]
        unmixed = np.clip(unmixed, 0.0, 255.0)

        # Pull residual chroma tint on rim pixels toward local opaque interior average
        opaque = (alpha >= 0.96) & (~dilate_bool(connected_bg, 2))
        interior_rgb = np.zeros_like(rgb)
        interior_rgb[opaque] = rgb[opaque]
        interior_w = opaque.astype(np.float32)

        # 4-pass neighbor propagation to fill rim with nearest clean interior color
        prop_rgb = interior_rgb.copy()
        prop_w = interior_w.copy()
        for _ in range(5):
            p_rgb = np.pad(prop_rgb, ((1, 1), (1, 1), (0, 0)), mode="edge")
            p_w = np.pad(prop_w, ((1, 1), (1, 1)), mode="edge")
            sum_rgb = (
                p_rgb[0:-2, 1:-1]
                + p_rgb[2:, 1:-1]
                + p_rgb[1:-1, 0:-2]
                + p_rgb[1:-1, 2:]
                + p_rgb[0:-2, 0:-2]
                + p_rgb[0:-2, 2:]
                + p_rgb[2:, 0:-2]
                + p_rgb[2:, 2:]
            )
            sum_w = (
                p_w[0:-2, 1:-1]
                + p_w[2:, 1:-1]
                + p_w[1:-1, 0:-2]
                + p_w[1:-1, 2:]
                + p_w[0:-2, 0:-2]
                + p_w[0:-2, 2:]
                + p_w[2:, 0:-2]
                + p_w[2:, 2:]
            )
            need = (prop_w < 0.5) & (sum_w > 0.01)
            prop_rgb[need] = sum_rgb[need] / sum_w[need, None]
            prop_w[need] = 1.0

        # Blend rim pixels: stronger replacement where closer to background color
        bg_closeness = np.clip(1.0 - (dist / (soft_thresh * 1.8)), 0.0, 1.0)
        blend_w = np.clip((1.0 - alpha) + 0.65 * bg_closeness, 0.0, 1.0) * despill
        has_prop = prop_w > 0.5
        apply_mask = rim & has_prop

        # First unmix semi-transparent pixels, then pull remaining spill toward interior
        out_rgb[transition] = unmixed[transition]
        bw = blend_w[apply_mask, None]
        out_rgb[apply_mask] = out_rgb[apply_mask] * (1.0 - bw) + prop_rgb[apply_mask] * bw

    # Zero out fully transparent RGB to improve PNG compression
    out_rgb[alpha < 0.004] = 0.0
    alpha[alpha < 0.004] = 0.0

    result = np.dstack([np.clip(out_rgb, 0, 255), np.clip(alpha * 255.0, 0, 255)]).astype(np.uint8)
    return Image.fromarray(result, mode="RGBA")


def trim_and_resize(
    img: Image.Image,
    pad: int = 2,
    square: bool = False,
    size: tuple[int, int] | None = None,
    width: int | None = None,
    max_dim: int | None = None,
) -> Image.Image:
    """Trim to tight alpha bbox, optionally center in square canvas, and resize."""
    alpha = np.array(img.split()[3])
    ys, xs = np.where(alpha > 8)
    if len(xs) == 0 or len(ys) == 0:
        return img

    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    cropped = img.crop((x0, y0, x1, y1))

    if pad > 0:
        padded = Image.new("RGBA", (cropped.width + 2 * pad, cropped.height + 2 * pad), (0, 0, 0, 0))
        padded.paste(cropped, (pad, pad))
        cropped = padded

    if square:
        side = max(cropped.width, cropped.height)
        sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        sq.paste(cropped, ((side - cropped.width) // 2, (side - cropped.height) // 2))
        cropped = sq

    if size is not None:
        tw, th = size
        cropped.thumbnail((tw, th), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
        canvas.paste(cropped, ((tw - cropped.width) // 2, (th - cropped.height) // 2))
        return canvas

    if width is not None:
        scale = width / cropped.width
        th = max(1, round(cropped.height * scale))
        return cropped.resize((width, th), Image.Resampling.LANCZOS)

    if max_dim is not None:
        scale = max_dim / max(cropped.width, cropped.height)
        tw = max(1, round(cropped.width * scale))
        th = max(1, round(cropped.height * scale))
        return cropped.resize((tw, th), Image.Resampling.LANCZOS)

    return cropped


def make_seamless_tile_x(img: Image.Image, size: tuple[int, int], blend_px: int = 24) -> Image.Image:
    """Create a horizontally seamless repeating texture (e.g. conveyor belt)."""
    rgb = img.convert("RGB").resize(size, Image.Resampling.LANCZOS)
    arr = np.array(rgb, dtype=np.float32)
    h, w, _ = arr.shape

    # Shift by w // 2 so the old left/right seam sits in the center
    half = w // 2
    shifted = np.roll(arr, half, axis=1)

    # Cross-fade a narrow band around the center seam using original edge context
    b = min(blend_px, half // 2)
    if b > 1:
        t = np.linspace(0.0, 1.0, 2 * b, dtype=np.float32)
        t = t * t * (3.0 - 2.0 * t)
        left_src = arr[:, w - 2 * b : w]
        right_src = arr[:, 0 : 2 * b]
        blended = left_src * (1.0 - t[None, :, None]) + right_src * t[None, :, None]
        shifted[:, half - b : half + b] = blended

    out = np.roll(shifted, -half, axis=1)
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), mode="RGB")


def build_checkerboard(w: int, h: int, sq: int = 12) -> Image.Image:
    yy, xx = np.mgrid[0:h, 0:w]
    pat = ((xx // sq) + (yy // sq)) % 2
    img = np.where(pat[:, :, None] == 0, 235, 200).astype(np.uint8)
    return Image.fromarray(np.repeat(img, 3, axis=2), mode="RGB")


def render_contact_sheet(
    image_paths: list[str],
    out_path: str,
    cell: int = 220,
    labels: list[str] | None = None,
) -> None:
    """Render each transparent PNG over 3 backgrounds: checkerboard, cream #faf6ec, dark #1f1d18."""
    cols = len(image_paths)
    rows = 3
    header_h = 34
    pad = 16
    w = cols * cell
    h = header_h + rows * cell

    sheet = Image.new("RGB", (w, h), (245, 242, 235))
    draw = ImageDraw.Draw(sheet)

    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 14)
    except Exception:
        font = ImageFont.load_default()

    bgs = [
        ("checker", build_checkerboard(cell, cell, 12)),
        ("cream", Image.new("RGB", (cell, cell), (250, 246, 236))),
        ("dark", Image.new("RGB", (cell, cell), (31, 29, 24))),
    ]

    for c, p in enumerate(image_paths):
        label = labels[c] if labels and c < len(labels) else Path(p).stem
        draw.text((c * cell + 10, 9), label, fill=(31, 29, 24), font=font)

        sprite = Image.open(p).convert("RGBA")
        max_inner = cell - 2 * pad
        sprite.thumbnail((max_inner, max_inner), Image.Resampling.LANCZOS)

        for r, (_name, bg_tile) in enumerate(bgs):
            tile = bg_tile.copy().convert("RGBA")
            ox = (cell - sprite.width) // 2
            oy = (cell - sprite.height) // 2
            tile.alpha_composite(sprite, (ox, oy))
            sheet.paste(tile.convert("RGB"), (c * cell, header_h + r * cell))

    # Subtle grid dividers
    for c in range(1, cols):
        draw.line([(c * cell, 0), (c * cell, h)], fill=(180, 176, 168), width=1)
    for r in range(rows):
        y = header_h + r * cell
        draw.line([(0, y), (w, y)], fill=(180, 176, 168), width=1)

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    sheet.save(out_path, "PNG", optimize=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="Cookbook game asset cutout & QA processor")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_proc = sub.add_parser("process", help="Key out background, defringe, trim, and resize a sprite")
    p_proc.add_argument("input")
    p_proc.add_argument("output")
    p_proc.add_argument("--bg", default="auto", help="'auto' or #RRGGBB")
    p_proc.add_argument("--tol", type=float, default=42.0)
    p_proc.add_argument("--feather", type=float, default=28.0)
    p_proc.add_argument("--despill", type=float, default=0.85)
    p_proc.add_argument("--pad", type=int, default=2)
    p_proc.add_argument("--square", action="store_true")
    p_proc.add_argument("--size", help="Exact WxH (e.g. 256x256)")
    p_proc.add_argument("--width", type=int, help="Target width preserving aspect ratio")
    p_proc.add_argument("--max-dim", type=int, help="Max width or height preserving aspect ratio")

    p_tile = sub.add_parser("tile-x", help="Create seamless horizontally repeating texture")
    p_tile.add_argument("input")
    p_tile.add_argument("output")
    p_tile.add_argument("--size", required=True, help="Exact WxH (e.g. 256x160)")
    p_tile.add_argument("--blend", type=int, default=24)

    p_sheet = sub.add_parser("sheet", help="Render 3-background QA contact sheet")
    p_sheet.add_argument("output")
    p_sheet.add_argument("images", nargs="+")
    p_sheet.add_argument("--cell", type=int, default=220)
    p_sheet.add_argument("--labels", help="Comma-separated labels")

    args = parser.parse_args()

    if args.cmd == "process":
        img = Image.open(args.input)
        cutout = extract_clean_alpha(
            img,
            bg_spec=args.bg,
            tol=args.tol,
            feather=args.feather,
            despill=args.despill,
        )
        size = None
        if args.size:
            w_s, h_s = args.size.lower().split("x")
            size = (int(w_s), int(h_s))
        final = trim_and_resize(
            cutout,
            pad=args.pad,
            square=args.square,
            size=size,
            width=args.width,
            max_dim=args.max_dim,
        )
        os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
        final.save(args.output, "PNG", optimize=True)
        print(f"Processed {args.input} -> {args.output} ({final.width}x{final.height}, {os.path.getsize(args.output)//1024}KB)")
        return 0

    if args.cmd == "tile-x":
        w_s, h_s = args.size.lower().split("x")
        img = Image.open(args.input)
        tiled = make_seamless_tile_x(img, (int(w_s), int(h_s)), blend_px=args.blend)
        os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
        tiled.save(args.output, "PNG", optimize=True)
        print(f"Tiled {args.input} -> {args.output} ({tiled.width}x{tiled.height})")
        return 0

    if args.cmd == "sheet":
        labels = [s.strip() for s in args.labels.split(",")] if args.labels else None
        render_contact_sheet(args.images, args.output, cell=args.cell, labels=labels)
        print(f"Rendered QA contact sheet -> {args.output}")
        return 0

    return 1


if __name__ == "__main__":
    sys.exit(main())
