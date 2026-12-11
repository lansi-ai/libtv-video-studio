#!/usr/bin/env python3
"""
Aspect-Ratio-Aware Contact-Sheet Visual QA Inspector for libtv-video-studio.

Samples frames from generated video clips and renders clean timestamped contact
sheets adapted to 16:9 landscape, 9:16 portrait, and 1:1 square aspect ratios
so portrait sheets stay compact and easy to inspect.

Usage:
    python inspect-clips.py <clips-dir-or-mp4> --out <qa-sheets-dir> [--step 1.5]
"""

import argparse
import glob
import json
import math
import os
import sys

try:
    import cv2
    import numpy as np
except ImportError as exc:
    sys.stderr.write(
        "ERROR: OpenCV (cv2) and numpy are required. Install with: pip install opencv-python numpy\n"
    )
    raise SystemExit(1) from exc


def choose_tile_layout(src_w: int, src_h: int, max_side: int = 384):
    """Compute balanced thumbnail dimensions and column count for 16:9, 9:16, or 1:1."""
    if src_w <= 0 or src_h <= 0:
        return 384, 216, 5
    ratio = src_w / float(src_h)
    if ratio < 0.75:
        # 9:16 portrait: limit height so grid does not grow overly tall
        tile_h = max_side
        tile_w = max(120, int(round(tile_h * ratio)))
        cols = 6
    elif ratio > 1.25:
        # 16:9 landscape
        tile_w = max_side
        tile_h = max(120, int(round(tile_w / ratio)))
        cols = 5
    else:
        # 1:1 square
        tile_w = min(320, max_side)
        tile_h = tile_w
        cols = 5
    return tile_w, tile_h, cols


def make_contact_sheet(video_path: str, out_png: str, step_sec: float = 1.5, max_side: int = 384) -> dict:
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise RuntimeError(f"Could not open video: {video_path}")

    fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    src_w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
    src_h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
    duration = total_frames / fps if fps > 0 else 0.0

    tile_w, tile_h, cols = choose_tile_layout(src_w, src_h, max_side=max_side)

    step_frames = max(1, int(round(fps * step_sec)))
    sample_indices = list(range(0, max(1, total_frames), step_frames))
    if total_frames > 1 and (total_frames - 1) not in sample_indices:
        sample_indices.append(total_frames - 1)

    tiles = []
    for fidx in sample_indices:
        cap.set(cv2.CAP_PROP_POS_FRAMES, fidx)
        ok, frame = cap.read()
        if not ok or frame is None:
            continue
        tile = cv2.resize(frame, (tile_w, tile_h), interpolation=cv2.INTER_AREA)
        t_sec = fidx / fps
        label = f"{t_sec:05.2f}s | f{fidx:04d}"
        cv2.rectangle(tile, (6, 6), (min(tile_w - 6, 180), 32), (18, 22, 28), -1)
        cv2.putText(
            tile,
            label,
            (12, 24),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.50,
            (255, 255, 255),
            1,
            cv2.LINE_AA,
        )
        tiles.append(tile)
    cap.release()

    if not tiles:
        raise RuntimeError(f"No frames decoded from {video_path}")

    rows = math.ceil(len(tiles) / cols)
    header_h = 44
    sheet = np.full((header_h + rows * tile_h, cols * tile_w, 3), 24, dtype=np.uint8)

    banner = f"{os.path.basename(video_path)} | {src_w}x{src_h} | {fps:.1f}fps | {duration:.2f}s"
    cv2.putText(sheet, banner, (14, 29), cv2.FONT_HERSHEY_SIMPLEX, 0.72, (160, 220, 255), 2, cv2.LINE_AA)

    for idx, tile in enumerate(tiles):
        r, c = divmod(idx, cols)
        y0 = header_h + r * tile_h
        x0 = c * tile_w
        sheet[y0 : y0 + tile_h, x0 : x0 + tile_w] = tile

    os.makedirs(os.path.dirname(os.path.abspath(out_png)), exist_ok=True)
    ok, encoded = cv2.imencode(".png", sheet)
    if not ok:
        raise RuntimeError(f"Failed to encode contact sheet PNG for {video_path}")
    with open(out_png, "wb") as fp:
        fp.write(encoded.tobytes())
    return {
        "clip": os.path.abspath(video_path),
        "durationSec": round(duration, 2),
        "resolution": f"{src_w}x{src_h}",
        "tileSize": f"{tile_w}x{tile_h}",
        "cols": cols,
        "framesSampled": len(tiles),
        "sheet": os.path.abspath(out_png),
    }


def main():
    parser = argparse.ArgumentParser(description="Generate aspect-ratio-aware QA contact sheets for generated clips.")
    parser.add_argument("input", help="Path to a clips directory or a single MP4 file")
    parser.add_argument("--out", "-o", required=True, help="Output directory for contact sheet PNGs")
    parser.add_argument("--step", type=float, default=1.5, help="Seconds between sampled frames (default: 1.5)")
    parser.add_argument("--max-side", type=int, default=384, help="Max thumbnail width/height in pixels (default: 384)")
    args = parser.parse_args()

    if os.path.isdir(args.input):
        clips = sorted(glob.glob(os.path.join(args.input, "*.mp4")))
    elif os.path.isfile(args.input):
        clips = [args.input]
    else:
        raise SystemExit(f"ERROR: Input path not found: {args.input}")

    if not clips:
        raise SystemExit(f"ERROR: No .mp4 files found under {args.input}")

    reports = []
    for clip in clips:
        stem = os.path.splitext(os.path.basename(clip))[0]
        out_png = os.path.join(args.out, f"{stem}_qa.png")
        reports.append(make_contact_sheet(clip, out_png, step_sec=args.step, max_side=args.max_side))

    print(json.dumps({"clips": reports}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
