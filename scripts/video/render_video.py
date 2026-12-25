#!/usr/bin/env python3
"""
Ultra-fast parallel deterministic 3D Studio renderer:
  1. Each worker launches its own local HTTP receiver + Headless Chromium (pure Canvas 2D 3D engine).
  2. Captures ONLY the ~10-15 unique DOM backdrop PNGs per chapter (~0.6s total!).
  3. Streams all full-24fps composited 1280x720 JPEG frames directly from Canvas 2D over localhost POST
     straight into ffmpeg stdin -> atomic H.264 MP4 segment!
  4. Muxes 8 standalone step clips + 1 full chapter-marked Master Movie MP4!
"""
from __future__ import annotations

import base64
import concurrent.futures
import http.server
import json
import os
import socketserver
import subprocess
import sys
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

CHAPTER_SLUGS: dict[str, str] = {
    "intro": "00-intro",
    "step1": "step-1-the-daisy",
    "step2": "step-2-the-white-plus",
    "step3": "step-3-find-the-lost-dogs",
    "step4": "step-4-abcs-delicious-sandwich",
    "step5": "step-5-furry-yellow-plus",
    "step6": "step-6-the-yellow-fish",
    "step7": "step-7-marios-pipe",
    "step8": "step-8-olivers-final-battle",
    "outro": "09-finale",
}


class ReusableTCPServer(socketserver.TCPServer):
    allow_reuse_address = True


def start_worker_server(static_dir: Path, ff_stdin, qa_path: Path) -> tuple[ReusableTCPServer, int]:
    class StudioHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(static_dir), **kwargs)

        def log_message(self, format: str, *args: object) -> None:
            pass

        def do_POST(self) -> None:
            length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(length)
            if self.path == "/frame":
                ff_stdin.write(body)
            elif self.path == "/qa":
                qa_path.parent.mkdir(parents=True, exist_ok=True)
                qa_path.write_bytes(body)
            self.send_response(200)
            self.send_header("Content-Length", "2")
            self.end_headers()
            self.wfile.write(b"OK")

    httpd = ReusableTCPServer(("127.0.0.1", 0), StudioHandler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, port


def render_chapter_worker(args: tuple[str, dict, str, str]) -> tuple[str, str, int, float]:
    chapter_id, chapter, build_dir_str, tl_path_str = args
    t0 = time.time()
    build_dir = Path(build_dir_str)
    tl = json.loads(Path(tl_path_str).read_text())
    fps = int(tl["fps"])
    width = int(tl["width"])
    height = int(tl["height"])

    start_frame = int(round(chapter["startSec"] * fps))
    end_frame = int(round(chapter["endSec"] * fps))
    n_frames = max(1, end_frame - start_frame)

    seg_dir = build_dir / "segments"
    seg_dir.mkdir(parents=True, exist_ok=True)
    qa_dir = build_dir / "qa_frames"
    qa_dir.mkdir(parents=True, exist_ok=True)
    seg_mp4 = seg_dir / f"{chapter_id}.mp4"
    seg_tmp = seg_dir / f"{chapter_id}.{os.getpid()}.tmp.mp4"
    qa_path = qa_dir / f"{chapter_id}.jpg"

    # Pick an iconic action QA frame inside this chapter
    ch_beats = [b for b in tl["beats"] if b["chapterId"] == chapter_id]
    qa_time = chapter["startSec"] + (chapter["endSec"] - chapter["startSec"]) * 0.55
    for b in ch_beats:
        if not b.get("isChapterCard"):
            if chapter_id == "step7" and b["id"] == "s7-part1-down-boom" and len(b.get("moves", [])) >= 4:
                qa_time = b["moves"][3]["startSec"] + 0.35
                break
            if chapter_id == "step8" and b["id"] == "s8-phase3-4" and len(b.get("moves", [])) >= 6:
                qa_time = b["moves"][5]["startSec"] + 0.30
                break
            if b.get("moves"):
                mv0 = b["moves"][0]
                qa_time = (mv0["startSec"] + mv0["endSec"]) * 0.5
                break
            qa_time = b["startSec"] + b["durationSec"] * 0.45
            break
    qa_frame = max(start_frame, min(end_frame - 1, int(round(qa_time * fps))))

    ff_cmd = [
        "ffmpeg",
        "-y",
        "-v",
        "error",
        "-f",
        "image2pipe",
        "-vcodec",
        "mjpeg",
        "-framerate",
        str(fps),
        "-i",
        "-",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-threads",
        "1",
        "-crf",
        "20",
        "-pix_fmt",
        "yuv420p",
        "-r",
        str(fps),
        str(seg_tmp),
    ]
    ff_proc = subprocess.Popen(ff_cmd, stdin=subprocess.PIPE)
    assert ff_proc.stdin is not None

    httpd, port = start_worker_server(build_dir, ff_proc.stdin, qa_path)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(args=["--disable-dev-shm-usage"])
            page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
            page.goto(f"http://127.0.0.1:{port}/studio.html", wait_until="load")
            page.wait_for_function("() => window.__STUDIO && window.__STUDIO.ready === true")
            page.evaluate("(tlObj) => window.__STUDIO.loadTimeline(tlObj)", tl)

            # 1. Capture ONLY the unique DOM backdrops for this chapter (~10-15 PNG shots!)
            bd_list = page.evaluate(
                "([sf, ef]) => window.__STUDIO.collectBackdropsForRange(sf, ef)",
                [start_frame, end_frame],
            )
            for item in bd_list:
                page.evaluate("(t) => window.__STUDIO.prepareDomAt(t)", item["tSec"])
                png_bytes = page.screenshot(type="png")
                data_url = "data:image/png;base64," + base64.b64encode(png_bytes).decode("ascii")
                page.evaluate(
                    "([k, url]) => window.__STUDIO.registerBackdrop(k, url)",
                    [item["domKey"], data_url],
                )

            # 2. Stream ALL frames directly at native Canvas 2D speed into ffmpeg!
            stats = page.evaluate(
                "([sf, ef, pu, qf, qu]) => window.__STUDIO.streamFrames(sf, ef, pu, qf, qu)",
                [start_frame, end_frame, f"http://127.0.0.1:{port}/frame", qa_frame, f"http://127.0.0.1:{port}/qa"],
            )
            browser.close()
    finally:
        httpd.shutdown()

    ff_proc.stdin.close()
    rc = ff_proc.wait()
    if rc != 0:
        seg_tmp.unlink(missing_ok=True)
        raise RuntimeError(f"ffmpeg failed for chapter {chapter_id} (rc={rc})")
    os.replace(seg_tmp, seg_mp4)

    dt = time.time() - t0
    print(
        f"  [{chapter_id:6s}] {stats['total']:4d} frames ({len(bd_list):2d} backdrops, {stats['rendered']:4d} drawn) in {dt:5.1f}s ({stats['total'] / max(0.1, dt):5.1f} eff fps)",
        flush=True,
    )
    return chapter_id, str(seg_mp4), n_frames, dt


def build_ffmetadata(chapters: list[dict], out_path: Path) -> None:
    lines = [";FFMETADATA1", "title=Cube Buddy: Solve the 3x3 Rubik's Cube in 8 Steps!", "artist=Cube Buddy"]
    for ch in chapters:
        s_ms = int(round(ch["startSec"] * 1000))
        e_ms = int(round(ch["endSec"] * 1000))
        title = ch["title"].replace("=", "\\=").replace(";", "\\;").replace("#", "\\#").replace("\n", " ")
        lines.extend(
            [
                "[CHAPTER]",
                "TIMEBASE=1/1000",
                f"START={s_ms}",
                f"END={e_ms}",
                f"title={title}",
            ]
        )
    out_path.write_text("\n".join(lines) + "\n")


def main() -> None:
    t_start = time.time()
    args = sys.argv[1:]
    only_chapters: set[str] | None = None
    skip_mux = False
    clips_only = False
    pos_args: list[str] = []
    i = 0
    while i < len(args):
        if args[i] == "--chapters" and i + 1 < len(args):
            only_chapters = set(args[i + 1].split(","))
            i += 2
        elif args[i] == "--skip-mux":
            skip_mux = True
            i += 1
        elif args[i] == "--clips-only":
            clips_only = True
            i += 1
        else:
            pos_args.append(args[i])
            i += 1

    build_dir = Path(pos_args[0] if len(pos_args) > 0 else ".video-build-tmp").resolve()
    out_dir = Path(pos_args[1] if len(pos_args) > 1 else ".video-build-tmp/output").resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    clips_dir = out_dir / "steps"
    clips_dir.mkdir(parents=True, exist_ok=True)

    tl_path = build_dir / "resolved-timeline.json"
    tl = json.loads(tl_path.read_text())
    chapters = tl["chapters"]
    audio_dir = build_dir / "audio"
    seg_dir = build_dir / "segments"
    seg_dir.mkdir(parents=True, exist_ok=True)

    seg_paths: dict[str, str] = {}
    to_render: list[dict] = []
    for ch in chapters:
        cid = ch["chapterId"]
        cached = seg_dir / f"{cid}.mp4"
        if cached.exists() and cached.stat().st_size > 16384:
            seg_paths[cid] = str(cached)
        if only_chapters is not None and cid not in only_chapters:
            continue
        if cid not in seg_paths:
            to_render.append(ch)

    if to_render:
        workers = min(len(to_render), max(2, min(4, os.cpu_count() or 4)))
        print(
            f"Rendering {len(to_render)} chapters ({sum(c['endSec'] - c['startSec'] for c in to_render):.1f}s @ {tl['fps']}fps, "
            f"{tl['width']}x{tl['height']}) across {workers} parallel Canvas-2D 3D workers...",
            flush=True,
        )
        tasks = [(ch["chapterId"], ch, str(build_dir), str(tl_path)) for ch in to_render]
        with concurrent.futures.ProcessPoolExecutor(max_workers=workers) as pool:
            for ch_id, seg_mp4, _n_frames, _dt in pool.map(render_chapter_worker, tasks):
                seg_paths[ch_id] = seg_mp4

    if skip_mux:
        print(f"Batch finished in {time.time() - t_start:.1f}s.", flush=True)
        return

    # 1. Mux standalone step clips
    for ch in chapters:
        cid = ch["chapterId"]
        if not cid.startswith("step"):
            continue
        if only_chapters is not None and cid not in only_chapters:
            continue
        if cid not in seg_paths:
            raise RuntimeError(f"Cannot mux clip {cid}; missing segment")
        slug = CHAPTER_SLUGS[cid]
        clip_out = clips_dir / f"cube-buddy-{slug}.mp4"
        clip_wav = audio_dir / "clips" / f"{cid}.wav"
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-v",
                "error",
                "-i",
                seg_paths[cid],
                "-i",
                str(clip_wav),
                "-c:v",
                "copy",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
                "-shortest",
                "-movflags",
                "+faststart",
                str(clip_out),
            ],
            check=True,
        )
        mb = clip_out.stat().st_size / (1024 * 1024)
        print(f"  Clip ready: {clip_out.name} ({mb:.2f} MB)", flush=True)

    if clips_only:
        print(f"Standalone clip build finished in {time.time() - t_start:.1f}s!", flush=True)
        return

    missing = [ch["chapterId"] for ch in chapters if ch["chapterId"] not in seg_paths]
    if missing:
        raise RuntimeError(f"Cannot mux master movie; missing segments: {missing}")

    # 2. Concatenate all chapter video segments + embed MP4 chapters + mux Master Audio!
    concat_list = build_dir / "concat.txt"
    concat_list.write_text("\n".join(f"file '{seg_paths[ch['chapterId']]}'" for ch in chapters) + "\n")
    meta_path = build_dir / "chapters.ffmeta"
    build_ffmetadata(chapters, meta_path)

    master_mp4 = out_dir / "cube-buddy-8-steps-movie.mp4"
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_list),
            "-i",
            str(audio_dir / "master-audio.wav"),
            "-i",
            str(meta_path),
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
            "-map_metadata",
            "2",
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-shortest",
            "-movflags",
            "+faststart",
            str(master_mp4),
        ],
        check=True,
    )
    mb = master_mp4.stat().st_size / (1024 * 1024)
    total_dt = time.time() - t_start
    print(f"MASTER MOVIE READY: {master_mp4} ({mb:.2f} MB) in {total_dt:.1f}s!", flush=True)


if __name__ == "__main__":
    main()
