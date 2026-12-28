#!/usr/bin/env python3
"""
CraftOS Local Computer Vision & Rotoscopy Engine (OpenCV + NumPy + FFmpeg).
Subcommands (JSON via stdin -> JSON via stdout):
  - analyze : Detect shots (scene cuts), probe metadata, extract keyframes + annotated contact sheet
  - frame   : Extract a single clean high-res frame at timestamp `t`
  - track   : Sub-pixel forward+backward Pyramidal LK + RANSAC affine optical tracking
  - matte   : Propagate an anchor RGBA/alpha mask (from Nano Banana 3 Segment or GrabCut)
              across [startTime, endTime] using Dense DIS Optical Flow and encode an Alpha Matte MP4
"""

import base64
import json
import math
import os
import shutil
import subprocess
import sys
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np


def find_ffmpeg(binary: str = "ffmpeg") -> str:
    for candidate in [f"/opt/homebrew/bin/{binary}", f"/usr/local/bin/{binary}", shutil.which(binary) or ""]:
        if candidate and os.path.exists(candidate):
            return candidate
    return binary


FFMPEG_BIN = find_ffmpeg("ffmpeg")
FFPROBE_BIN = find_ffmpeg("ffprobe")


def probe_video(video_path: str) -> Dict[str, Any]:
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise RuntimeError(f"Impossible d'ouvrir la vidéo: {video_path}")

    fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
    if fps <= 1.0 or fps > 240.0 or math.isnan(fps):
        fps = 30.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 1920)
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 1080)
    frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    duration = frame_count / fps if frame_count > 0 else 0.0
    cap.release()

    has_audio = False
    try:
        proc = subprocess.run(
            [
                FFPROBE_BIN,
                "-v",
                "error",
                "-show_entries",
                "format=duration:stream=codec_type",
                "-of",
                "json",
                video_path,
            ],
            capture_output=True,
            text=True,
            timeout=10,
        )
        if proc.returncode == 0:
            info = json.loads(proc.stdout)
            fmt_dur = float(info.get("format", {}).get("duration") or 0.0)
            if fmt_dur > 0:
                duration = fmt_dur
            streams = info.get("streams", [])
            has_audio = any(s.get("codec_type") == "audio" for s in streams)
    except Exception:
        pass

    if frame_count <= 0 and duration > 0:
        frame_count = int(round(duration * fps))

    return {
        "width": width,
        "height": height,
        "fps": round(fps, 3),
        "frameCount": frame_count,
        "duration": round(duration, 3),
        "hasAudio": has_audio,
    }


def draw_ruler_overlay(img: np.ndarray, label: str) -> np.ndarray:
    """Draws subtle normalized [0..1000] coordinate ticks + timestamp pill for accurate VLM grounding."""
    out = img.copy()
    h, w = out.shape[:2]

    # Subtle grid lines at 250, 500, 750 (normalized 0..1000)
    for frac in (0.25, 0.5, 0.75):
        x = int(round(w * frac))
        y = int(round(h * frac))
        cv2.line(out, (x, 0), (x, h), (255, 255, 255), 1, cv2.LINE_AA)
        cv2.line(out, (0, y), (w, y), (255, 255, 255), 1, cv2.LINE_AA)
    out = cv2.addWeighted(img, 0.84, out, 0.16, 0)

    # Coordinate ticks along top & left
    font = cv2.FONT_HERSHEY_SIMPLEX
    for val in (250, 500, 750):
        tx = int(round(w * (val / 1000.0)))
        ty = int(round(h * (val / 1000.0)))
        cv2.putText(out, str(val), (tx - 14, 14), font, 0.36, (0, 0, 0), 2, cv2.LINE_AA)
        cv2.putText(out, str(val), (tx - 14, 14), font, 0.36, (235, 240, 255), 1, cv2.LINE_AA)
        cv2.putText(out, str(val), (4, ty + 4), font, 0.36, (0, 0, 0), 2, cv2.LINE_AA)
        cv2.putText(out, str(val), (4, ty + 4), font, 0.36, (235, 240, 255), 1, cv2.LINE_AA)

    # Timestamp & Shot badge
    (tw, th), _ = cv2.getTextSize(label, font, 0.46, 1)
    cv2.rectangle(out, (8, h - th - 16), (18 + tw, h - 6), (14, 16, 20), -1)
    cv2.putText(out, label, (13, h - 11), font, 0.46, (240, 244, 255), 1, cv2.LINE_AA)
    return out


def cmd_analyze(payload: Dict[str, Any]) -> Dict[str, Any]:
    video_path = payload["videoPath"]
    out_dir = payload["outDir"]
    media_id = payload["mediaId"]
    os.makedirs(out_dir, exist_ok=True)

    meta = probe_video(video_path)
    duration = max(0.1, meta["duration"])
    fps = meta["fps"]

    # 0. For 4K / 8K footage, build a fast 720p CV proxy once via FFmpeg so cut detection, tracking & roto fly!
    proxy_path = os.path.join(out_dir, f"{media_id}_cvproxy.mp4")
    cv_source_path = video_path
    if max(meta["width"], meta["height"]) > 1440:
        if not os.path.exists(proxy_path):
            scale_expr = "scale=720:-2" if meta["width"] >= meta["height"] else "scale=-2:720"
            subprocess.run(
                [
                    FFMPEG_BIN,
                    "-y",
                    "-hwaccel",
                    "auto",
                    "-i",
                    video_path,
                    "-an",
                    "-vf",
                    scale_expr,
                    "-c:v",
                    "libx264",
                    "-preset",
                    "ultrafast",
                    "-crf",
                    "23",
                    proxy_path,
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )
        if os.path.exists(proxy_path) and os.path.getsize(proxy_path) > 1024:
            cv_source_path = proxy_path

    # 1. Fast scene cut detection by sampling ~6 fps HSV histograms (using grab() on skipped frames)
    cap = cv2.VideoCapture(cv_source_path)
    sample_step = max(1, int(round(fps / 6.0)))
    prev_hist = None
    cut_times: List[float] = [0.0]
    frame_idx = 0

    while True:
        if frame_idx % sample_step != 0:
            if not cap.grab():
                break
            frame_idx += 1
            continue
        ok, frame = cap.read()
        if not ok:
            break
        small = cv2.resize(frame, (160, 90), interpolation=cv2.INTER_AREA)
        hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
        hist = cv2.calcHist([hsv], [0, 1, 2], None, [8, 8, 8], [0, 180, 0, 256, 0, 256])
        cv2.normalize(hist, hist)
        if prev_hist is not None:
            diff = cv2.compareHist(prev_hist, hist, cv2.HISTCMP_BHATTACHARYYA)
            t = frame_idx / fps
            if diff > 0.48 and (t - cut_times[-1]) >= 0.75 and (duration - t) >= 0.4:
                cut_times.append(round(t, 3))
        prev_hist = hist
        frame_idx += 1

    shots: List[Dict[str, Any]] = []
    for i, start_t in enumerate(cut_times):
        end_t = cut_times[i + 1] if i + 1 < len(cut_times) else duration
        shots.append(
            {
                "id": f"shot-{i + 1}",
                "index": i + 1,
                "startTime": round(start_t, 3),
                "endTime": round(end_t, 3),
                "midTime": round((start_t + end_t) * 0.5, 3),
            }
        )

    # 2. Choose up to 8 representative timestamps covering shots & motion
    key_timestamps: List[Tuple[float, int]] = []
    if len(shots) >= 2:
        for s in shots[:8]:
            span = s["endTime"] - s["startTime"]
            if span > 3.5 and len(shots) <= 3:
                key_timestamps.append((round(s["startTime"] + span * 0.25, 2), s["index"]))
                key_timestamps.append((round(s["startTime"] + span * 0.75, 2), s["index"]))
            else:
                key_timestamps.append((s["midTime"], s["index"]))
    else:
        count = min(6, max(3, int(math.ceil(duration / 2.5))))
        for k in range(count):
            t = round(duration * ((k + 0.5) / count), 2)
            key_timestamps.append((t, 1))

    key_timestamps = key_timestamps[:8]

    keyframes_info: List[Dict[str, Any]] = []
    tiles: List[np.ndarray] = []
    aspect = meta["width"] / max(1, meta["height"])
    tile_w = 480 if aspect >= 1.0 else 320
    tile_h = max(180, int(round(tile_w / aspect)))

    for idx, (ts, shot_idx) in enumerate(key_timestamps):
        cap.set(cv2.CAP_PROP_POS_MSEC, ts * 1000.0)
        ok, frame = cap.read()
        if not ok:
            continue

        # Save clean high-res keyframe
        kf_filename = f"{media_id}_kf_{idx + 1}.jpg"
        kf_path = os.path.join(out_dir, kf_filename)
        max_dim = 1280
        h0, w0 = frame.shape[:2]
        if max(w0, h0) > max_dim:
            scale = max_dim / float(max(w0, h0))
            clean_resized = cv2.resize(frame, (int(w0 * scale), int(h0 * scale)), interpolation=cv2.INTER_AREA)
        else:
            clean_resized = frame
        cv2.imwrite(kf_path, clean_resized, [int(cv2.IMWRITE_JPEG_QUALITY), 88])

        # Compute dominant RGB palette & mean brightness
        tiny = cv2.resize(frame, (32, 32), interpolation=cv2.INTER_AREA)
        mean_bgr = tiny.mean(axis=(0, 1))
        luminance = float(0.114 * mean_bgr[0] + 0.587 * mean_bgr[1] + 0.299 * mean_bgr[2]) / 255.0
        hex_color = "#{:02x}{:02x}{:02x}".format(int(mean_bgr[2]), int(mean_bgr[1]), int(mean_bgr[0]))

        keyframes_info.append(
            {
                "index": idx + 1,
                "time": ts,
                "shotIndex": shot_idx,
                "fileName": kf_filename,
                "url": f"/api/media/file/{kf_filename}",
                "avgHex": hex_color,
                "luminance": round(luminance, 3),
            }
        )

        tile = cv2.resize(frame, (tile_w, tile_h), interpolation=cv2.INTER_AREA)
        annotated = draw_ruler_overlay(tile, f"#{idx + 1} | Plan {shot_idx} | t={ts:.2f}s")
        tiles.append(annotated)

    cap.release()

    # Build Contact Sheet (2 columns)
    contact_sheet_filename = f"{media_id}_contact_sheet.jpg"
    contact_sheet_path = os.path.join(out_dir, contact_sheet_filename)
    contact_b64 = ""

    if tiles:
        cols = 2 if len(tiles) > 1 else 1
        rows = int(math.ceil(len(tiles) / float(cols)))
        while len(tiles) < rows * cols:
            tiles.append(np.zeros_like(tiles[0]))
        row_imgs = []
        for r in range(rows):
            row_imgs.append(np.hstack(tiles[r * cols : (r + 1) * cols]))
        sheet = np.vstack(row_imgs)
        cv2.imwrite(contact_sheet_path, sheet, [int(cv2.IMWRITE_JPEG_QUALITY), 86])
        with open(contact_sheet_path, "rb") as f:
            contact_b64 = "data:image/jpeg;base64," + base64.b64encode(f.read()).decode("ascii")

    return {
        "ok": True,
        "meta": meta,
        "shots": shots,
        "keyframes": keyframes_info,
        "contactSheetFileName": contact_sheet_filename,
        "contactSheetUrl": f"/api/media/file/{contact_sheet_filename}",
        "contactSheetBase64": contact_b64,
    }


def cmd_frame(payload: Dict[str, Any]) -> Dict[str, Any]:
    video_path = payload["videoPath"]
    out_dir = payload["outDir"]
    media_id = payload["mediaId"]
    time_sec = max(0.0, float(payload.get("time", 0.0)))
    max_dim = int(payload.get("maxDim", 1536))

    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise RuntimeError("Impossible d'ouvrir la vidéo")

    cap.set(cv2.CAP_PROP_POS_MSEC, time_sec * 1000.0)
    ok, frame = cap.read()
    cap.release()
    if not ok:
        raise RuntimeError(f"Impossible de lire la frame à t={time_sec:.2f}s")

    h0, w0 = frame.shape[:2]
    if max(w0, h0) > max_dim:
        scale = max_dim / float(max(w0, h0))
        frame = cv2.resize(frame, (int(w0 * scale), int(h0 * scale)), interpolation=cv2.INTER_AREA)

    ms_tag = int(round(time_sec * 1000))
    fname = f"{media_id}_frame_{ms_tag}.jpg"
    fpath = os.path.join(out_dir, fname)
    cv2.imwrite(fpath, frame, [int(cv2.IMWRITE_JPEG_QUALITY), 92])

    with open(fpath, "rb") as f:
        b64 = "data:image/jpeg;base64," + base64.b64encode(f.read()).decode("ascii")

    return {
        "ok": True,
        "time": time_sec,
        "width": frame.shape[1],
        "height": frame.shape[0],
        "fileName": fname,
        "url": f"/api/media/file/{fname}",
        "base64": b64,
    }


def seed_points_in_box(gray: np.ndarray, cx: float, cy: float, bw: float, bh: float) -> np.ndarray:
    h, w = gray.shape[:2]
    x0 = max(0, int(round(cx - bw * 0.5)))
    y0 = max(0, int(round(cy - bh * 0.5)))
    x1 = min(w, int(round(cx + bw * 0.5)))
    y1 = min(h, int(round(cy + bh * 0.5)))

    mask = np.zeros_like(gray)
    mask[y0:y1, x0:x1] = 255

    pts = cv2.goodFeaturesToTrack(
        gray,
        maxCorners=64,
        qualityLevel=0.02,
        minDistance=4,
        mask=mask,
        blockSize=5,
    )

    # Dense grid fallback for smooth/low-texture surfaces
    gx = np.linspace(max(2, x0 + 4), min(w - 3, x1 - 4), 6)
    gy = np.linspace(max(2, y0 + 4), min(h - 3, y1 - 4), 6)
    grid = np.array([[[float(px), float(py)]] for py in gy for px in gx], dtype=np.float32)

    if pts is None or len(pts) < 10:
        return grid
    return np.vstack([pts.astype(np.float32), grid[:16]])


def track_sequence(
    frames_gray: List[np.ndarray],
    init_cx: float,
    init_cy: float,
    box_w: float,
    box_h: float,
) -> List[Tuple[float, float, float, float, float]]:
    """Tracks (cx, cy, scale, rotation_deg, confidence) across a sequence of grayscale frames."""
    lk_params = dict(
        winSize=(25, 25),
        maxLevel=4,
        criteria=(cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 30, 0.01),
    )

    results: List[Tuple[float, float, float, float, float]] = [(init_cx, init_cy, 1.0, 0.0, 1.0)]
    if len(frames_gray) <= 1:
        return results

    cx, cy = init_cx, init_cy
    cum_scale = 1.0
    cum_rot = 0.0
    pts = seed_points_in_box(frames_gray[0], cx, cy, box_w, box_h)
    offsets = pts[:, 0, :] - np.array([[cx, cy]], dtype=np.float32)

    for i in range(1, len(frames_gray)):
        prev_g = frames_gray[i - 1]
        curr_g = frames_gray[i]

        if len(pts) < 8:
            pts = seed_points_in_box(prev_g, cx, cy, box_w * cum_scale, box_h * cum_scale)
            offsets = pts[:, 0, :] - np.array([[cx, cy]], dtype=np.float32)

        next_pts, st1, _ = cv2.calcOpticalFlowPyrLK(prev_g, curr_g, pts, None, **lk_params)
        back_pts, st2, _ = cv2.calcOpticalFlowPyrLK(curr_g, prev_g, next_pts, None, **lk_params)

        fb_err = np.linalg.norm(pts[:, 0, :] - back_pts[:, 0, :], axis=1)
        good_mask = (st1[:, 0] == 1) & (st2[:, 0] == 1) & (fb_err < 1.8)

        good_prev = pts[good_mask][:, 0, :]
        good_next = next_pts[good_mask][:, 0, :]
        good_offsets = offsets[good_mask]

        conf = float(min(1.0, len(good_next) / 18.0))

        if len(good_next) >= 4:
            mat, inliers = cv2.estimateAffinePartial2D(
                good_prev, good_next, method=cv2.RANSAC, ransacReprojThreshold=2.5
            )
            if mat is not None:
                # Transform previous center directly via estimated affine matrix
                new_center = mat[:, :2] @ np.array([cx, cy], dtype=np.float64) + mat[:, 2]
                cx, cy = float(new_center[0]), float(new_center[1])
                ds = math.sqrt(mat[0, 0] ** 2 + mat[1, 0] ** 2)
                dtheta = math.degrees(math.atan2(mat[1, 0], mat[0, 0]))
                if 0.85 <= ds <= 1.18:
                    cum_scale = max(0.35, min(3.5, cum_scale * ds))
                if abs(dtheta) <= 15.0:
                    cum_rot += dtheta
            else:
                pred_centers = good_next - good_offsets
                med = np.median(pred_centers, axis=0)
                cx, cy = float(med[0]), float(med[1])

            pts = good_next.reshape(-1, 1, 2).astype(np.float32)
            offsets = pts[:, 0, :] - np.array([[cx, cy]], dtype=np.float32)

            # Re-seed periodically to stay locked on crisp corners
            if len(pts) < 16 or i % 15 == 0:
                pts = seed_points_in_box(curr_g, cx, cy, box_w * cum_scale, box_h * cum_scale)
                offsets = pts[:, 0, :] - np.array([[cx, cy]], dtype=np.float32)
        elif len(good_next) >= 1:
            delta = np.median(good_next - good_prev, axis=0)
            cx += float(delta[0])
            cy += float(delta[1])
            pts = seed_points_in_box(curr_g, cx, cy, box_w * cum_scale, box_h * cum_scale)
            offsets = pts[:, 0, :] - np.array([[cx, cy]], dtype=np.float32)

        results.append((cx, cy, cum_scale, cum_rot, round(conf, 3)))

    return results


def smooth_1d(vals: List[float], radius: int = 1) -> List[float]:
    if len(vals) <= 2 or radius <= 0:
        return vals
    arr = np.array(vals, dtype=np.float64)
    kernel = np.array([0.2, 0.6, 0.2], dtype=np.float64)
    padded = np.pad(arr, (1, 1), mode="edge")
    smoothed = np.convolve(padded, kernel, mode="valid")
    return smoothed.tolist()


def resolve_cv_proxy(video_path: str) -> str:
    base, _ = os.path.splitext(video_path)
    proxy = f"{base}_cvproxy.mp4"
    if os.path.exists(proxy) and os.path.getsize(proxy) > 1024:
        return proxy
    return video_path


def cmd_track(payload: Dict[str, Any]) -> Dict[str, Any]:
    video_path = resolve_cv_proxy(payload["videoPath"])
    meta = probe_video(video_path)
    fps = meta["fps"]
    duration = meta["duration"]

    start_time = max(0.0, float(payload.get("startTime", 0.0)))
    end_time = min(duration, float(payload.get("endTime", duration)))
    anchor_time = max(start_time, min(end_time, float(payload.get("anchorTime", start_time))))

    norm_x = max(0.01, min(0.99, float(payload.get("x", 0.5))))
    norm_y = max(0.01, min(0.99, float(payload.get("y", 0.5))))
    norm_w = max(0.05, min(0.6, float(payload.get("boxWidth", 0.14))))
    norm_h = max(0.05, min(0.6, float(payload.get("boxHeight", 0.14))))

    # Work at ~640p width for fast, high-SNR pyramidal LK tracking
    work_w = min(720, meta["width"])
    scale_f = work_w / float(meta["width"])
    work_h = max(180, int(round(meta["height"] * scale_f)))

    start_frame = max(0, int(round(start_time * fps)))
    end_frame = max(start_frame + 1, int(round(end_time * fps)))
    anchor_frame = max(start_frame, min(end_frame, int(round(anchor_time * fps))))

    cap = cv2.VideoCapture(video_path)
    cap.set(cv2.CAP_PROP_POS_FRAMES, start_frame)

    frames_gray: List[np.ndarray] = []
    frame_times: List[float] = []
    for f_idx in range(start_frame, end_frame + 1):
        ok, frame = cap.read()
        if not ok:
            break
        resized = cv2.resize(frame, (work_w, work_h), interpolation=cv2.INTER_AREA)
        gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY)
        frames_gray.append(gray)
        frame_times.append(round(f_idx / fps, 4))
    cap.release()

    if not frames_gray:
        raise RuntimeError("Aucune frame lue pour le tracking")

    anchor_rel = max(0, min(len(frames_gray) - 1, anchor_frame - start_frame))
    init_cx = norm_x * work_w
    init_cy = norm_y * work_h
    box_w = max(24.0, norm_w * work_w)
    box_h = max(24.0, norm_h * work_h)

    # Track forward from anchor -> end, and backward from anchor -> start
    fwd_frames = frames_gray[anchor_rel:]
    fwd_track = track_sequence(fwd_frames, init_cx, init_cy, box_w, box_h)

    if anchor_rel > 0:
        bwd_frames = list(reversed(frames_gray[: anchor_rel + 1]))
        bwd_track = track_sequence(bwd_frames, init_cx, init_cy, box_w, box_h)
        combined = list(reversed(bwd_track[1:])) + fwd_track
    else:
        combined = fwd_track

    xs = smooth_1d([p[0] / work_w for p in combined])
    ys = smooth_1d([p[1] / work_h for p in combined])
    scales = smooth_1d([p[2] for p in combined])
    rots = smooth_1d([p[3] for p in combined])

    points: List[Dict[str, Any]] = []
    for idx, t in enumerate(frame_times[: len(combined)]):
        points.append(
            {
                "time": t,
                "x": round(float(xs[idx]), 5),
                "y": round(float(ys[idx]), 5),
                "scale": round(float(scales[idx]), 4),
                "rotation": round(float(rots[idx]), 3),
                "confidence": combined[idx][4],
            }
        )

    avg_conf = sum(p["confidence"] for p in points) / max(1, len(points))
    return {
        "ok": True,
        "fps": fps,
        "anchorTime": anchor_time,
        "startTime": start_time,
        "endTime": end_time,
        "pointCount": len(points),
        "averageConfidence": round(avg_conf, 3),
        "points": points,
    }


def extract_anchor_alpha(
    anchor_bgr: np.ndarray,
    mask_image_path: Optional[str],
    subject_box: Optional[List[float]],
) -> np.ndarray:
    """Extracts a clean [0..255] uint8 alpha mask from Nano Banana 3 Segment RGBA PNG or GrabCut fallback."""
    h, w = anchor_bgr.shape[:2]

    if mask_image_path and os.path.exists(mask_image_path):
        seg = cv2.imread(mask_image_path, cv2.IMREAD_UNCHANGED)
        if seg is not None:
            seg = cv2.resize(seg, (w, h), interpolation=cv2.INTER_LINEAR)
            if seg.ndim == 3 and seg.shape[2] == 4:
                alpha = seg[:, :, 3]
                if alpha.max() > 12 and alpha.min() < 245:
                    return cv2.GaussianBlur(alpha, (5, 5), 0)
            # If opaque cutout on solid white/black/checkerboard background, derive mask via color difference & GrabCut
            gray_seg = cv2.cvtColor(seg[:, :, :3], cv2.COLOR_BGR2GRAY) if seg.ndim == 3 else seg
            border_pixels = np.concatenate([gray_seg[0, :], gray_seg[-1, :], gray_seg[:, 0], gray_seg[:, -1]])
            bg_val = float(np.median(border_pixels))
            diff = np.abs(gray_seg.astype(np.float32) - bg_val)
            raw_mask = np.where(diff > 18.0, 255, 0).astype(np.uint8)
            raw_mask = cv2.morphologyEx(raw_mask, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
            if raw_mask.mean() > 5.0:
                return cv2.GaussianBlur(raw_mask, (5, 5), 0)

    # Local GrabCut fallback around subject_box [x, y, bw, bh] normalized in [0..1]
    if subject_box and len(subject_box) == 4:
        bx, by, bw_n, bh_n = subject_box
        rx = max(2, int(round(bx * w)))
        ry = max(2, int(round(by * h)))
        rw = min(w - rx - 2, max(24, int(round(bw_n * w))))
        rh = min(h - ry - 2, max(24, int(round(bh_n * h))))
    else:
        rx, ry = int(w * 0.16), int(h * 0.08)
        rw, rh = int(w * 0.68), int(h * 0.86)

    gc_mask = np.zeros((h, w), np.uint8)
    bgd_model = np.zeros((1, 65), np.float64)
    fgd_model = np.zeros((1, 65), np.float64)
    cv2.grabCut(anchor_bgr, gc_mask, (rx, ry, rw, rh), bgd_model, fgd_model, 4, cv2.GC_INIT_WITH_RECT)
    alpha = np.where((gc_mask == cv2.GC_FGD) | (gc_mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    alpha = cv2.morphologyEx(alpha, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    alpha = cv2.morphologyEx(alpha, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    return cv2.GaussianBlur(alpha, (7, 7), 0)


def propagate_alpha_direction(
    frames_bgr: List[np.ndarray],
    anchor_alpha: np.ndarray,
    dis_flow: Any,
) -> List[np.ndarray]:
    """Propagates uint8 alpha mask across consecutive frames via Dense DIS Optical Flow + foreground color model."""
    alphas: List[np.ndarray] = [anchor_alpha]
    if len(frames_bgr) <= 1:
        return alphas

    h, w = anchor_alpha.shape[:2]
    grid_x, grid_y = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))

    # Build simple Lab color prototypes for foreground & background edge snapping
    anchor_lab = cv2.cvtColor(frames_bgr[0], cv2.COLOR_BGR2LAB).astype(np.float32)
    fg_pixels = anchor_lab[anchor_alpha > 180]
    bg_pixels = anchor_lab[anchor_alpha < 50]
    fg_mean = fg_pixels.mean(axis=0) if len(fg_pixels) > 50 else np.array([128, 128, 128], dtype=np.float32)
    bg_mean = bg_pixels.mean(axis=0) if len(bg_pixels) > 50 else np.array([40, 128, 128], dtype=np.float32)

    prev_gray = cv2.cvtColor(frames_bgr[0], cv2.COLOR_BGR2GRAY)
    curr_alpha = anchor_alpha.astype(np.float32)

    for i in range(1, len(frames_bgr)):
        curr_bgr = frames_bgr[i]
        curr_gray = cv2.cvtColor(curr_bgr, cv2.COLOR_BGR2GRAY)

        # Backward flow from curr -> prev so we can remap prev alpha cleanly into curr coordinates
        flow = dis_flow.calc(curr_gray, prev_gray, None)
        map_x = grid_x + flow[:, :, 0]
        map_y = grid_y + flow[:, :, 1]
        warped = cv2.remap(
            curr_alpha,
            map_x,
            map_y,
            interpolation=cv2.INTER_LINEAR,
            borderMode=cv2.BORDER_CONSTANT,
            borderValue=0,
        )

        # Edge-band refinement using Lab color affinity in uncertain boundary band (25..230)
        band = (warped > 20.0) & (warped < 235.0)
        if np.any(band):
            lab = cv2.cvtColor(curr_bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
            d_fg = np.linalg.norm(lab - fg_mean, axis=2)
            d_bg = np.linalg.norm(lab - bg_mean, axis=2)
            affinity = np.clip((d_bg - d_fg) / (d_fg + d_bg + 1e-4) * 0.5 + 0.5, 0.0, 1.0) * 255.0
            warped[band] = warped[band] * 0.72 + affinity[band] * 0.28

        curr_alpha = cv2.GaussianBlur(warped, (5, 5), 0)
        alphas.append(np.clip(curr_alpha, 0, 255).astype(np.uint8))
        prev_gray = curr_gray

    return alphas


def cmd_matte(payload: Dict[str, Any]) -> Dict[str, Any]:
    video_path = resolve_cv_proxy(payload["videoPath"])
    out_dir = payload["outDir"]
    matte_id = payload["matteId"]
    mask_image_path = payload.get("maskImagePath")
    subject_box = payload.get("subjectBox")

    meta = probe_video(video_path)
    fps = meta["fps"]
    duration = meta["duration"]
    total_frames = max(1, meta["frameCount"])

    start_time = max(0.0, float(payload.get("startTime", 0.0)))
    end_time = min(duration, float(payload.get("endTime", duration)))
    anchor_time = max(start_time, min(end_time, float(payload.get("anchorTime", start_time))))

    # Process at 512p max dimension for super-fast optical flow + crisp feathered alpha edges
    max_dim = 512
    scale = min(1.0, max_dim / float(max(meta["width"], meta["height"])))
    work_w = max(64, int(round(meta["width"] * scale)) // 2 * 2)
    work_h = max(64, int(round(meta["height"] * scale)) // 2 * 2)

    start_f = max(0, int(round(start_time * fps)))
    end_f = min(total_frames - 1, max(start_f, int(round(end_time * fps))))
    anchor_f = max(start_f, min(end_f, int(round(anchor_time * fps))))

    cap = cv2.VideoCapture(video_path)
    cap.set(cv2.CAP_PROP_POS_FRAMES, start_f)

    segment_frames: List[np.ndarray] = []
    for _ in range(start_f, end_f + 1):
        ok, frame = cap.read()
        if not ok:
            break
        segment_frames.append(cv2.resize(frame, (work_w, work_h), interpolation=cv2.INTER_AREA))
    cap.release()

    if not segment_frames:
        raise RuntimeError("Aucune frame disponible pour la rotoscopie")

    anchor_rel = max(0, min(len(segment_frames) - 1, anchor_f - start_f))
    anchor_alpha = extract_anchor_alpha(segment_frames[anchor_rel], mask_image_path, subject_box)

    dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_FAST)
    fwd_alphas = propagate_alpha_direction(segment_frames[anchor_rel:], anchor_alpha, dis)
    if anchor_rel > 0:
        bwd_frames = list(reversed(segment_frames[: anchor_rel + 1]))
        bwd_alphas = propagate_alpha_direction(bwd_frames, anchor_alpha, dis)
        seg_alphas = list(reversed(bwd_alphas[1:])) + fwd_alphas
    else:
        seg_alphas = fwd_alphas

    # Encode full-timeline grayscale MP4 matte so matteVideo.currentTime === mainVideo.currentTime!
    matte_filename = f"matte_{matte_id}.mp4"
    matte_path = os.path.join(out_dir, matte_filename)

    cmd = [
        FFMPEG_BIN,
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "gray",
        "-s",
        f"{work_w}x{work_h}",
        "-r",
        str(fps),
        "-i",
        "pipe:0",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-crf",
        "18",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        matte_path,
    ]

    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    blank = np.zeros((work_h, work_w), dtype=np.uint8).tobytes()

    assert proc.stdin is not None
    for f_idx in range(total_frames):
        if start_f <= f_idx < start_f + len(seg_alphas):
            proc.stdin.write(seg_alphas[f_idx - start_f].tobytes())
        else:
            proc.stdin.write(blank)

    proc.stdin.close()
    stderr_bytes = proc.stderr.read() if proc.stderr else b""
    ret = proc.wait(timeout=120)
    if ret != 0:
        raise RuntimeError(f"Échec encodage FFmpeg matte: {stderr_bytes.decode('utf-8', 'ignore')[:300]}")

    # Save a preview PNG of the anchor cutout
    preview_fname = f"matte_{matte_id}_preview.png"
    preview_path = os.path.join(out_dir, preview_fname)
    rgba = cv2.cvtColor(segment_frames[anchor_rel], cv2.COLOR_BGR2BGRA)
    rgba[:, :, 3] = anchor_alpha
    cv2.imwrite(preview_path, rgba)

    return {
        "ok": True,
        "matteId": matte_id,
        "fileName": matte_filename,
        "matteUrl": f"/api/media/file/{matte_filename}",
        "previewUrl": f"/api/media/file/{preview_fname}",
        "startTime": start_time,
        "endTime": end_time,
        "width": work_w,
        "height": work_h,
    }


def main() -> None:
    if len(sys.argv) < 2:
        print(json.dumps({"ok": False, "error": "Missing subcommand"}))
        sys.exit(1)

    subcmd = sys.argv[1]
    raw_in = sys.stdin.read()
    payload = json.loads(raw_in) if raw_in.strip() else {}

    try:
        if subcmd == "analyze":
            out = cmd_analyze(payload)
        elif subcmd == "frame":
            out = cmd_frame(payload)
        elif subcmd == "track":
            out = cmd_track(payload)
        elif subcmd == "matte":
            out = cmd_matte(payload)
        else:
            raise ValueError(f"Unknown subcommand: {subcmd}")
        sys.stdout.write(json.dumps(out))
    except Exception as exc:
        sys.stdout.write(json.dumps({"ok": False, "error": str(exc)}))
        sys.exit(1)


if __name__ == "__main__":
    main()
