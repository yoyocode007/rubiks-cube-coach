#!/usr/bin/env python3
"""
Synthesize expressive neural narration (en-US-AvaNeural with WordBoundary millisecond timing),
resolve exact frame-accurate timestamps for every 3D cube move, SFX, and visual FX burst,
and master the stereo soundtrack (voice + auto-ducked chapter music + synced SFX) for both
the full master movie and all 8 standalone step clips!
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import math
import re
import subprocess
import sys
from pathlib import Path

import edge_tts
import numpy as np
from scipy.io import wavfile

SR = 44100
VOICE = "en-US-AvaNeural"
FPS = 24
WIDTH = 1280
HEIGHT = 720


def normalize_word(w: str) -> str:
    return re.sub(r"[^a-z0-9]", "", w.lower())


def load_wav_stereo(path: Path) -> np.ndarray:
    sr, data = wavfile.read(str(path))
    if data.dtype == np.int16:
        arr = data.astype(np.float64) / 32768.0
    elif data.dtype == np.int32:
        arr = data.astype(np.float64) / 2147483648.0
    else:
        arr = data.astype(np.float64)
    if arr.ndim == 1:
        arr = np.column_stack([arr, arr])
    if sr != SR:
        # Resample cleanly via linear interp if needed
        n_new = int(round(len(arr) * SR / sr))
        x_old = np.linspace(0, 1, len(arr))
        x_new = np.linspace(0, 1, n_new)
        arr = np.column_stack([np.interp(x_new, x_old, arr[:, 0]), np.interp(x_new, x_old, arr[:, 1])])
    return arr


def mp3_to_wav(mp3_path: Path, wav_path: Path) -> float:
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(mp3_path),
            "-ar",
            str(SR),
            "-ac",
            "2",
            str(wav_path),
        ],
        check=True,
    )
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(wav_path),
        ]
    ).decode().strip()
    return float(out)


def sanitize_tts_text(text: str) -> str:
    """Convert multi-letter ALL-CAPS emphasis words (like 'OH NO', 'TWICE', 'KABOOM') to natural
    casing so edge-tts speaks them expressively instead of spelling letters out like 'O-H-N-O'!
    Single letters ('A', 'B', 'C', 'F', 'U', 'R', 'T') are preserved intact."""
    def repl(m: re.Match[str]) -> str:
        w = m.group(0)
        if w in ("OK", "TV", "3D"):
            return w
        return w.capitalize() if m.start() == 0 or text[m.start() - 1] in ".!?—–\n" else w.lower()

    return re.sub(r"\b[A-Z]{2,}\b", repl, text)


async def synth_beat_tts(
    beat_id: str,
    text: str,
    rate: str,
    voice_dir: Path,
) -> tuple[Path, float, list[dict]]:
    voice_dir.mkdir(parents=True, exist_ok=True)
    spoken = sanitize_tts_text(text)
    sig = hashlib.sha1(f"{VOICE}|{rate}|{spoken}".encode()).hexdigest()[:12]
    mp3_path = voice_dir / f"{beat_id}_{sig}.mp3"
    wav_path = voice_dir / f"{beat_id}_{sig}.wav"
    meta_path = voice_dir / f"{beat_id}_{sig}.json"

    if wav_path.exists() and meta_path.exists():
        meta = json.loads(meta_path.read_text())
        return wav_path, float(meta["duration"]), meta["words"]

    last_err: Exception | None = None
    for attempt in range(5):
        try:
            comm = edge_tts.Communicate(spoken, VOICE, rate=rate, boundary="WordBoundary")
            audio_chunks = bytearray()
            words: list[dict] = []
            async for chunk in comm.stream():
                if chunk["type"] == "audio":
                    audio_chunks.extend(chunk["data"])
                elif chunk["type"] == "WordBoundary":
                    words.append(
                        {
                            "start": round(chunk["offset"] / 1e7, 4),
                            "dur": round(chunk["duration"] / 1e7, 4),
                            "text": chunk["text"],
                        }
                    )
            if len(audio_chunks) < 512:
                raise RuntimeError(f"Empty audio for {beat_id}")
            mp3_path.write_bytes(audio_chunks)
            dur = mp3_to_wav(mp3_path, wav_path)
            meta_path.write_text(json.dumps({"duration": dur, "words": words}, indent=2))
            return wav_path, dur, words
        except Exception as exc:
            last_err = exc
            await asyncio.sleep(0.8 * (attempt + 1))

    raise RuntimeError(f"TTS failed for beat {beat_id}: {last_err}")


def lookup_word_time(
    words: list[dict],
    anchor_word: str | None,
    anchor_occ: int = 1,
    anchor_offset: float = 0.0,
    fallback: float = 0.0,
) -> float:
    if not anchor_word:
        return max(0.0, fallback)
    target = normalize_word(anchor_word)
    seen = 0
    for w in words:
        nw = normalize_word(w["text"])
        if nw == target or (len(target) >= 4 and nw.startswith(target)):
            seen += 1
            if seen == anchor_occ:
                return max(0.0, float(w["start"]) + anchor_offset)
    # Fallback: if fewer occurrences than requested, match the last occurrence
    matches = [w for w in words if normalize_word(w["text"]) == target]
    if matches:
        return max(0.0, float(matches[-1]["start"]) + anchor_offset)
    return max(0.0, fallback)


def mix_audio_segment(
    beats: list[dict],
    seg_start: float,
    seg_end: float,
    music_cache: dict[str, np.ndarray],
    sfx_cache: dict[str, np.ndarray],
    out_wav: Path,
) -> None:
    dur = max(0.1, seg_end - seg_start)
    n_total = int(math.ceil(dur * SR))
    voice_bus = np.zeros((n_total, 2), dtype=np.float64)
    sfx_bus = np.zeros((n_total, 2), dtype=np.float64)
    music_bus = np.zeros((n_total, 2), dtype=np.float64)

    # 1. Place voiceovers and compute smooth ducking mask (1.0 = full music, 0.24 = ducked under voice)
    speech_activity = np.zeros(n_total, dtype=np.float64)

    for b in beats:
        if b["endSec"] <= seg_start or b["startSec"] >= seg_end:
            continue
        v_wav = load_wav_stereo(Path(b["audioFile"]))
        v_off = int(round((b["voiceStartSec"] - seg_start) * SR))
        if v_off < n_total and v_off + len(v_wav) > 0:
            src_s = max(0, -v_off)
            dst_s = max(0, v_off)
            length = min(len(v_wav) - src_s, n_total - dst_s)
            if length > 0:
                voice_bus[dst_s : dst_s + length] += v_wav[src_s : src_s + length] * 1.05
                # Mark speech envelope with gentle 0.14s lead/tail pad
                pad = int(0.14 * SR)
                speech_activity[max(0, dst_s - pad) : min(n_total, dst_s + length + pad)] = 1.0

        # Place beat-level SFX cues
        for sc in b.get("sfxCues", []):
            name = sc["name"]
            if name not in sfx_cache:
                continue
            s_wav = sfx_cache[name]
            vol = float(sc.get("volume", 0.72))
            s_off = int(round((b["startSec"] + sc["delaySec"] - seg_start) * SR))
            if 0 <= s_off < n_total:
                length = min(len(s_wav), n_total - s_off)
                sfx_bus[s_off : s_off + length] += s_wav[:length] * vol

        # Place move-level SFX cues
        for mv in b.get("moves", []):
            name = mv.get("sfx")
            if not name or name not in sfx_cache:
                continue
            s_wav = sfx_cache[name]
            vol = 0.80 if name in ("bobomb_boom", "fireball_blast", "victory_fanfare", "mario_1up") else 0.64
            s_off = int(round((mv["startSec"] - seg_start) * SR))
            if 0 <= s_off < n_total:
                length = min(len(s_wav), n_total - s_off)
                sfx_bus[s_off : s_off + length] += s_wav[:length] * vol

    # 2. Place per-theme looped music with smooth 0.65s crossfades at theme boundaries
    spans: list[tuple[str, float, float]] = []
    for b in beats:
        if b["endSec"] <= seg_start or b["startSec"] >= seg_end:
            continue
        t_s = max(seg_start, b["startSec"])
        t_e = min(seg_end, b["endSec"])
        th = b["theme"]
        if spans and spans[-1][0] == th:
            spans[-1] = (th, spans[-1][1], t_e)
        else:
            spans.append((th, t_s, t_e))

    xfade_n = int(0.55 * SR)
    for idx_s, (theme, t_s, t_e) in enumerate(spans):
        track = music_cache.get(theme, music_cache["adventure"])
        dst_s = max(0, int(round((t_s - seg_start) * SR)))
        dst_e = min(n_total, int(round((t_e - seg_start) * SR)))
        seg_len = dst_e - dst_s
        if seg_len <= 0:
            continue
        # Tile music seamlessly
        reps = (seg_len // len(track)) + 2
        tiled = np.tile(track, (reps, 1))[:seg_len].copy()
        fade_in = min(xfade_n, seg_len // 3)
        fade_out = min(xfade_n, seg_len // 3)
        if idx_s > 0 and fade_in > 1:
            ramp = np.linspace(0.0, 1.0, fade_in)[:, None]
            tiled[:fade_in] *= ramp
        if idx_s < len(spans) - 1 and fade_out > 1:
            ramp = np.linspace(1.0, 0.0, fade_out)[:, None]
            tiled[-fade_out:] *= ramp
        music_bus[dst_s:dst_e] += tiled

    # Smooth the ducking curve in O(N) via cumulative-sum boxcar average (0.24s window)
    win = max(1, int(0.24 * SR))
    half = win // 2
    padded = np.pad(speech_activity, (half, win - 1 - half), mode="edge")
    cs = np.empty(len(padded) + 1, dtype=np.float64)
    cs[0] = 0.0
    np.cumsum(padded, out=cs[1:])
    smooth_speech = (cs[win:] - cs[:-win]) / float(win)
    # Music sits lively (~0.28) during splash cards / pauses and ducks cleanly (~0.095) under speech!
    duck_gain = 0.28 - 0.185 * np.clip(smooth_speech, 0.0, 1.0)
    music_bus *= duck_gain[:, None]

    # Gentle fade-in (0.3s) and fade-out (0.8s) on segment boundaries
    fi = min(int(0.3 * SR), n_total // 4)
    fo = min(int(0.8 * SR), n_total // 4)
    if fi > 1:
        music_bus[:fi] *= np.linspace(0.0, 1.0, fi)[:, None]
    if fo > 1:
        music_bus[-fo:] *= np.linspace(1.0, 0.0, fo)[:, None]

    mixed = voice_bus + music_bus + sfx_bus
    peak = float(np.max(np.abs(mixed))) if mixed.size else 1.0
    if peak > 0.94:
        mixed = mixed * (0.92 / peak)

    raw_wav = out_wav.with_suffix(".raw.wav")
    raw_wav.parent.mkdir(parents=True, exist_ok=True)
    pcm = np.clip(mixed * 32767.0, -32767, 32767).astype(np.int16)
    wavfile.write(str(raw_wav), SR, pcm)

    # Broadcast loudness normalize (-16 LUFS, true peak -1.5 dBTP)
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(raw_wav),
            "-af",
            "loudnorm=I=-16:TP=-1.5:LRA=11",
            "-ar",
            str(SR),
            "-ac",
            "2",
            str(out_wav),
        ],
        check=True,
    )
    raw_wav.unlink(missing_ok=True)


async def main() -> None:
    args = sys.argv[1:]
    only_chapter: str | None = None
    pos_args: list[str] = []
    i = 0
    while i < len(args):
        if args[i] == "--chapter" and i + 1 < len(args):
            only_chapter = args[i + 1].strip()
            i += 2
        else:
            pos_args.append(args[i])
            i += 1

    build_dir = Path(pos_args[0] if pos_args else ".video-build-tmp")
    raw_path = build_dir / "raw-storyboard.json"
    audio_dir = build_dir / "audio"
    voice_dir = audio_dir / "voice"

    raw = json.loads(raw_path.read_text())
    raw_beats = raw["beats"]
    selected_chapters: set[str] | None = None
    if only_chapter:
        selected_chapters = {c.strip() for c in only_chapter.split(",") if c.strip()}
        raw_beats = [b for b in raw_beats if b["chapterId"] in selected_chapters]
        if not raw_beats:
            raise RuntimeError(f"No beats found for chapter(s) '{only_chapter}'")

    print(f"Synthesizing expressive neural voiceover ({VOICE}) for {len(raw_beats)} beats...")
    resolved_beats: list[dict] = []
    cursor_sec = 0.0

    for idx, b in enumerate(raw_beats):
        rate = b.get("ttsRate", "-3%")
        wav_path, voice_dur, words = await synth_beat_tts(b["id"], b["ttsText"], rate, voice_dir)
        pre_pause = float(b.get("prePauseSec", 0.22))
        post_pause = float(b.get("postPauseSec", 0.70))

        voice_start_local = pre_pause
        voice_end_local = voice_start_local + voice_dur

        # Resolve every scheduled move's exact millisecond window using WordBoundary anchors!
        resolved_moves: list[dict] = []
        prev_move_end_local = 0.0
        for mv in b.get("moves", []):
            dur_m = float(mv["durationSec"])
            if mv.get("anchorWord"):
                w_t = lookup_word_time(
                    words,
                    mv["anchorWord"],
                    int(mv.get("anchorOcc", 1)),
                    float(mv.get("anchorOffsetSec", 0.0)),
                    fallback=float(mv.get("delaySec", 0.5)),
                )
                m_start_local = voice_start_local + w_t
            elif mv.get("syncMode") == "after_voice":
                m_start_local = voice_end_local + float(mv.get("delaySec", 0.0))
            else:
                m_start_local = voice_start_local + float(mv.get("delaySec", 0.4))

            # Guarantee strictly non-overlapping sequential moves!
            if m_start_local < prev_move_end_local + 0.06:
                m_start_local = prev_move_end_local + 0.06
            m_end_local = m_start_local + dur_m
            prev_move_end_local = m_end_local

            resolved_moves.append(
                {
                    "move": mv["move"],
                    "startSec": round(cursor_sec + m_start_local, 4),
                    "endSec": round(cursor_sec + m_end_local, 4),
                    "stateBefore": mv["stateBefore"],
                    "stateAfter": mv["stateAfter"],
                    "sfx": mv.get("sfx"),
                    "burst": mv.get("burst"),
                    "highlightBefore": mv.get("highlightBefore"),
                    "highlightAfter": mv.get("highlightAfter"),
                    "moveTrackIndex": mv.get("moveTrackIndex"),
                }
            )

        # Resolve beat-level SFX cues & visual FX burst cues
        resolved_sfx: list[dict] = []
        for sc in b.get("sfxCues", []):
            if sc.get("anchorWord"):
                w_t = lookup_word_time(
                    words,
                    sc["anchorWord"],
                    int(sc.get("anchorOcc", 1)),
                    float(sc.get("anchorOffsetSec", 0.0)),
                    fallback=float(sc.get("delaySec", 0.2)),
                )
                d_local = voice_start_local + w_t
            else:
                d_local = float(sc.get("delaySec", 0.1))
            resolved_sfx.append({"name": sc["name"], "delaySec": round(d_local, 4), "volume": sc.get("volume", 0.72)})

        resolved_bursts: list[dict] = []
        for bc in b.get("burstCues", []):
            if bc.get("anchorWord"):
                w_t = lookup_word_time(
                    words,
                    bc["anchorWord"],
                    int(bc.get("anchorOcc", 1)),
                    float(bc.get("anchorOffsetSec", 0.0)),
                    fallback=float(bc.get("delaySec", 0.2)),
                )
                d_local = voice_start_local + w_t
            else:
                d_local = float(bc.get("delaySec", 0.1))
            resolved_bursts.append(
                {"kind": bc["kind"], "delaySec": round(d_local, 4), "durationSec": float(bc["durationSec"])}
            )

        content_end_local = max(voice_end_local, prev_move_end_local + 0.25)
        beat_dur = content_end_local + post_pause
        if b.get("isChapterCard"):
            beat_dur = max(beat_dur, 2.8)

        rb = dict(b)
        rb["startSec"] = round(cursor_sec, 4)
        rb["endSec"] = round(cursor_sec + beat_dur, 4)
        rb["durationSec"] = round(beat_dur, 4)
        rb["voiceStartSec"] = round(cursor_sec + voice_start_local, 4)
        rb["voiceDurationSec"] = round(voice_dur, 4)
        rb["audioFile"] = str(wav_path)
        rb["moves"] = resolved_moves
        rb["sfxCues"] = resolved_sfx
        rb["burstCues"] = resolved_bursts
        resolved_beats.append(rb)
        cursor_sec += beat_dur

        if (idx + 1) % 8 == 0 or idx == len(raw_beats) - 1:
            print(f"  TTS {idx + 1}/{len(raw_beats)}: {b['id']} ({voice_dur:.2f}s voice -> {beat_dur:.2f}s beat)")
        await asyncio.sleep(0.12)

    # Compute Chapter spans (Intro, Step 1..8, Outro)
    chapters: list[dict] = []
    for b in resolved_beats:
        cid = b["chapterId"]
        if chapters and chapters[-1]["chapterId"] == cid:
            chapters[-1]["endSec"] = b["endSec"]
            chapters[-1]["beatCount"] += 1
        else:
            chapters.append(
                {
                    "chapterId": cid,
                    "title": b["chapterTitle"],
                    "theme": b["theme"],
                    "startSec": b["startSec"],
                    "endSec": b["endSec"],
                    "beatCount": 1,
                }
            )

    timeline = {
        "fps": FPS,
        "width": WIDTH,
        "height": HEIGHT,
        "totalDurationSec": round(cursor_sec, 4),
        "chapters": chapters,
        "beats": resolved_beats,
    }
    tl_path = build_dir / "resolved-timeline.json"
    tl_path.write_text(json.dumps(timeline, indent=2))
    print(f"Resolved timeline: {len(resolved_beats)} beats, total {cursor_sec:.2f}s ({cursor_sec / 60:.2f} min)")

    # Load music & SFX caches and mix Master Audio + Per-Step Clip Audio!
    music_cache = {p.stem: load_wav_stereo(p) for p in (audio_dir / "music").glob("*.wav")}
    sfx_cache = {p.stem: load_wav_stereo(p) for p in (audio_dir / "sfx").glob("*.wav")}

    if not only_chapter:
        print("Mastering full movie soundtrack...")
        mix_audio_segment(resolved_beats, 0.0, cursor_sec, music_cache, sfx_cache, audio_dir / "master-audio.wav")

    clips_audio_dir = audio_dir / "clips"
    clips_audio_dir.mkdir(parents=True, exist_ok=True)
    for ch in chapters:
        if ch["chapterId"].startswith("step") or (selected_chapters and ch["chapterId"] in selected_chapters):
            out_w = clips_audio_dir / f"{ch['chapterId']}.wav"
            mix_audio_segment(resolved_beats, ch["startSec"], ch["endSec"], music_cache, sfx_cache, out_w)
            print(f"  Mastered clip audio: {ch['chapterId']} ({ch['endSec'] - ch['startSec']:.1f}s)")

    print("ALL AUDIO COMPLETE!")


if __name__ == "__main__":
    asyncio.run(main())
