#!/usr/bin/env python3
"""
Compose custom per-chapter background music (FluidSynth General MIDI orchestral/folk themes
+ authentic 8-bit NES chiptune synthesizer for Mario's Pipe) and bespoke sound effects
for the Cube Buddy 8-Step Video!
"""
from __future__ import annotations

import math
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
from midiutil import MIDIFile
from scipy.io import wavfile
from scipy.signal import butter, filtfilt

SR = 44100
SF2_PATH = "/usr/share/sounds/sf2/FluidR3_GM.sf2"


def save_wav(path: Path, stereo: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    peak = float(np.max(np.abs(stereo))) if stereo.size else 1.0
    if peak > 0.96:
        stereo = stereo * (0.94 / peak)
    pcm = np.clip(stereo * 32767.0, -32767, 32767).astype(np.int16)
    wavfile.write(str(path), SR, pcm)


def mono_to_stereo(x: np.ndarray, pan: float = 0.0) -> np.ndarray:
    l_gain = math.cos((pan + 1.0) * math.pi / 4.0)
    r_gain = math.sin((pan + 1.0) * math.pi / 4.0)
    return np.column_stack([x * l_gain, x * r_gain])


def env_ad(n: int, attack_s: float = 0.008, release_s: float = 0.05) -> np.ndarray:
    e = np.ones(n, dtype=np.float64)
    a = min(n, max(1, int(attack_s * SR)))
    r = min(n, max(1, int(release_s * SR)))
    e[:a] = np.linspace(0.0, 1.0, a)
    e[n - r :] *= np.linspace(1.0, 0.0, r)
    return e


def midi_to_hz(note: int) -> float:
    return 440.0 * (2.0 ** ((note - 69) / 12.0))


def pulse_wave(phase: np.ndarray, duty: float = 0.25) -> np.ndarray:
    frac = (phase / (2.0 * np.pi)) % 1.0
    return np.where(frac < duty, 1.0, -1.0)


def triangle_wave(phase: np.ndarray) -> np.ndarray:
    frac = (phase / (2.0 * np.pi)) % 1.0
    return 4.0 * np.abs(frac - 0.5) - 1.0


def lowpass(x: np.ndarray, cutoff_hz: float, order: int = 3) -> np.ndarray:
    nyq = SR * 0.5
    wn = max(0.002, min(0.98, cutoff_hz / nyq))
    b, a = butter(order, wn, btype="low")
    return filtfilt(b, a, x)


def synth_note_tone(freq: float, dur: float, wave: str = "sine", decay: float = 4.0, amp: float = 0.4) -> np.ndarray:
    n = max(1, int(dur * SR))
    t = np.arange(n) / SR
    ph = 2.0 * np.pi * freq * t
    if wave == "sine":
        s = np.sin(ph)
    elif wave == "square":
        s = pulse_wave(ph, 0.5)
    elif wave == "pulse25":
        s = pulse_wave(ph, 0.25)
    elif wave == "tri":
        s = triangle_wave(ph)
    elif wave == "bell":
        s = 0.65 * np.sin(ph) + 0.25 * np.sin(2.0 * ph) + 0.12 * np.sin(3.01 * ph)
    else:
        s = np.sin(ph)
    env = np.exp(-decay * t) * env_ad(n, 0.004, min(0.04, dur * 0.25))
    return s * env * amp


def synth_sweep(f0: float, f1: float, dur: float, wave: str = "sine", amp: float = 0.45) -> np.ndarray:
    n = max(1, int(dur * SR))
    t = np.arange(n) / SR
    freqs = np.geomspace(max(20.0, f0), max(20.0, f1), n)
    ph = 2.0 * np.pi * np.cumsum(freqs) / SR
    if wave == "square":
        s = pulse_wave(ph, 0.5)
    elif wave == "pulse25":
        s = pulse_wave(ph, 0.25)
    elif wave == "tri":
        s = triangle_wave(ph)
    else:
        s = np.sin(ph)
    return s * env_ad(n, 0.005, min(0.06, dur * 0.35)) * amp


# =============================================================================
# 1. Bespoke Sound Effects Generator
# =============================================================================
def generate_all_sfx(sfx_dir: Path) -> None:
    rng = np.random.default_rng(42)

    # Crisp tactile speedcube click-swish
    def make_cube_turn() -> np.ndarray:
        dur = 0.20
        n = int(dur * SR)
        t = np.arange(n) / SR
        noise = rng.standard_normal(n)
        swish = lowpass(noise, 2600) * np.exp(-16.0 * t) * 0.22
        click1 = synth_note_tone(1250, 0.035, "tri", decay=65, amp=0.25)
        click2 = synth_note_tone(920, 0.04, "tri", decay=55, amp=0.28)
        out = swish.copy()
        out[: len(click1)] += click1
        off = int(0.095 * SR)
        out[off : off + len(click2)] += click2
        return mono_to_stereo(out)

    # Bright sparkling arpeggio chord
    def make_arpeggio(notes: list[int], step_s: float = 0.07, dur_each: float = 0.42, wave: str = "bell", amp: float = 0.34) -> np.ndarray:
        total = int((len(notes) * step_s + dur_each + 0.05) * SR)
        out = np.zeros((total, 2), dtype=np.float64)
        for i, m in enumerate(notes):
            s = synth_note_tone(midi_to_hz(m), dur_each, wave, decay=4.5, amp=amp)
            pan = -0.35 + 0.7 * (i / max(1, len(notes) - 1))
            st = mono_to_stereo(s, pan)
            off = int(i * step_s * SR)
            out[off : off + len(st)] += st
        return out

    # Step 1: Car vroom, honk, teleport zap, park ding
    def make_car_vroom() -> np.ndarray:
        s1 = synth_sweep(95, 220, 0.28, "tri", 0.35)
        s2 = synth_sweep(220, 145, 0.22, "tri", 0.28)
        s = np.concatenate([s1, s2])
        s = lowpass(s + 0.12 * synth_sweep(190, 390, len(s) / SR, "square", 0.15), 1100)
        return mono_to_stereo(s)

    def make_car_honk() -> np.ndarray:
        def beep(d: float) -> np.ndarray:
            n = int(d * SR)
            t = np.arange(n) / SR
            x = 0.5 * np.sin(2 * np.pi * 415 * t) + 0.35 * np.sin(2 * np.pi * 523 * t) + 0.2 * pulse_wave(2 * np.pi * 415 * t, 0.35)
            return lowpass(x, 1900) * env_ad(n, 0.01, 0.025) * 0.36
        gap = np.zeros(int(0.06 * SR))
        return mono_to_stereo(np.concatenate([beep(0.13), gap, beep(0.16)]))

    def make_teleport() -> np.ndarray:
        dur = 0.45
        n = int(dur * SR)
        t = np.arange(n) / SR
        f = 340 + 1350 * (t / dur) ** 1.5 + 110 * np.sin(2 * np.pi * 24 * t)
        ph = 2 * np.pi * np.cumsum(f) / SR
        s = (0.7 * np.sin(ph) + 0.3 * triangle_wave(ph * 1.5)) * env_ad(n, 0.02, 0.14) * 0.42
        return mono_to_stereo(s)

    # Step 2: Double flip + cube whoosh
    def make_whoosh(dur: float = 0.38, f_low: float = 280, f_high: float = 1600) -> np.ndarray:
        n = int(dur * SR)
        t = np.arange(n) / SR
        noise = rng.standard_normal(n)
        w = lowpass(noise, f_high) - lowpass(noise, f_low)
        bell = np.sin(np.pi * t / dur) ** 1.4
        return mono_to_stereo(w * bell * 0.42)

    # Step 3: Cute playful puppy bark & sniff
    def make_dog_bark() -> np.ndarray:
        def yip(f0: float, f1: float, d: float) -> np.ndarray:
            s = synth_sweep(f0, f1, d * 0.45, "tri", 0.38)
            s2 = synth_sweep(f1, f0 * 0.72, d * 0.55, "tri", 0.34)
            x = np.concatenate([s, s2])
            x += 0.16 * lowpass(rng.standard_normal(len(x)), 1400) * env_ad(len(x), 0.01, 0.04)
            return lowpass(x, 1800)
        gap = np.zeros(int(0.08 * SR))
        return mono_to_stereo(np.concatenate([yip(320, 560, 0.13), gap, yip(350, 620, 0.15)]))

    def make_dog_sniff() -> np.ndarray:
        def sn() -> np.ndarray:
            n = int(0.10 * SR)
            noise = rng.standard_normal(n)
            band = lowpass(noise, 3400) - lowpass(noise, 900)
            return band * env_ad(n, 0.02, 0.035) * 0.32
        gap = np.zeros(int(0.05 * SR))
        return mono_to_stereo(np.concatenate([sn(), gap, sn()]))

    # Step 4: Crisp sandwich crunch
    def make_crunch() -> np.ndarray:
        dur = 0.28
        n = int(dur * SR)
        t = np.arange(n) / SR
        noise = rng.standard_normal(n)
        grains = np.maximum(0, np.sin(2 * np.pi * 42 * t)) ** 2
        cr = (lowpass(noise, 5200) - lowpass(noise, 600)) * grains * np.exp(-6.5 * t) * 0.48
        pop = synth_note_tone(640, 0.09, "bell", decay=18, amp=0.22)
        cr[: len(pop)] += pop
        return mono_to_stereo(cr)

    # Step 5: Woodblock clock tick
    def make_clock_tick() -> np.ndarray:
        t1 = synth_note_tone(1180, 0.055, "sine", decay=52, amp=0.38)
        t2 = synth_note_tone(1720, 0.035, "sine", decay=70, amp=0.20)
        out = t1.copy()
        out[: len(t2)] += t2
        return mono_to_stereo(out)

    # Step 6: Underwater bloop, fish chomp, crab snip
    def make_water_bloop() -> np.ndarray:
        return mono_to_stereo(synth_sweep(260, 880, 0.16, "sine", 0.42))

    def make_fish_chomp() -> np.ndarray:
        b1 = synth_sweep(580, 210, 0.10, "tri", 0.40)
        b2 = synth_sweep(280, 920, 0.14, "sine", 0.34)
        return mono_to_stereo(np.concatenate([b1, np.zeros(int(0.03 * SR)), b2]))

    def make_crab_snip() -> np.ndarray:
        c1 = synth_sweep(1900, 720, 0.06, "square", 0.24)
        c2 = synth_sweep(2100, 760, 0.06, "square", 0.24)
        return mono_to_stereo(lowpass(np.concatenate([c1, np.zeros(int(0.05 * SR)), c2]), 3600))

    # Step 7: Authentic 8-Bit Mario-Style Warp Pipe, Jump Boing, Bob-omb KABOOM, Record Scratch, 1-UP!
    def make_mario_pipe_down() -> np.ndarray:
        # Classic 3-pulse descending square-wave warp-pipe glissando!
        pulses = []
        for _ in range(3):
            p = synth_sweep(580, 155, 0.105, "pulse25", 0.36)
            pulses.append(p)
            pulses.append(np.zeros(int(0.022 * SR)))
        return mono_to_stereo(lowpass(np.concatenate(pulses), 4200))

    def make_mario_jump_up() -> np.ndarray:
        s = synth_sweep(230, 860, 0.22, "pulse25", 0.34)
        return mono_to_stereo(lowpass(s, 4500))

    def make_bobomb_boom() -> np.ndarray:
        # Short sizzling fuse (0.20s) -> HUGE crunchy 8-bit + cinematic sub-bass KABOOM! (0.95s)
        fuse_n = int(0.20 * SR)
        fuse_noise = rng.standard_normal(fuse_n)
        fuse = (lowpass(fuse_noise, 7000) - lowpass(fuse_noise, 2400)) * np.linspace(0.15, 0.45, fuse_n)
        boom_n = int(0.95 * SR)
        t = np.arange(boom_n) / SR
        sub = synth_sweep(145, 34, 0.75, "sine", 0.65)
        sub_pad = np.zeros(boom_n)
        sub_pad[: len(sub)] = sub
        # Bit-crushed retro explosion crunch + warm low noise
        raw_n = rng.standard_normal(boom_n)
        crushed = np.repeat(raw_n[::6], 6)[:boom_n]
        rumble = lowpass(crushed, 1400) * np.exp(-3.6 * t) * 0.62
        crack = lowpass(raw_n, 3800) * np.exp(-14.0 * t) * 0.45
        boom = sub_pad * np.exp(-2.8 * t) + rumble + crack
        full = np.concatenate([fuse, boom])
        return mono_to_stereo(full)

    def make_record_scratch() -> np.ndarray:
        s1 = synth_sweep(240, 1180, 0.11, "square", 0.28)
        s2 = synth_sweep(1180, 180, 0.14, "square", 0.30)
        return mono_to_stereo(lowpass(np.concatenate([s1, s2]), 3200))

    # Step 8: Oliver's Final Battle RPG SFX (Gateway Portal, 3 Golden Glims, 5 Mitey Slashes, Fireball, Gate Lock, Victory!)
    def make_gateway_portal() -> np.ndarray:
        dur = 0.85
        n = int(dur * SR)
        t = np.arange(n) / SR
        shimmer = (
            0.35 * np.sin(2 * np.pi * (220 + 260 * t) * t)
            + 0.25 * np.sin(2 * np.pi * (330 + 390 * t) * t)
            + 0.20 * np.sin(2 * np.pi * (440 + 520 * t) * t)
            + 0.14 * np.sin(2 * np.pi * (660 + 780 * t) * t)
        )
        trem = 0.7 + 0.3 * np.sin(2 * np.pi * 11 * t)
        whoosh = make_whoosh(dur, 350, 2800)[:, 0] * 0.55
        out = (shimmer * trem * 0.42 + whoosh) * env_ad(n, 0.08, 0.26)
        return mono_to_stereo(out)

    def make_mitey_slash(idx: int) -> np.ndarray:
        # Crisp metallic JRPG sword-slash & parry hit rising slightly in pitch across hits 1..5!
        base = 1.0 + idx * 0.08
        dur = 0.24
        n = int(dur * SR)
        t = np.arange(n) / SR
        noise = rng.standard_normal(n)
        swish = (lowpass(noise, 5500 * min(1.3, base)) - lowpass(noise, 1200)) * np.exp(-13.0 * t) * 0.48
        clang = synth_sweep(1100 * base, 380 * base, 0.14, "tri", 0.34)
        ping = synth_note_tone(1480 * base, 0.18, "bell", decay=14, amp=0.22)
        out = swish.copy()
        out[: len(clang)] += clang
        out[: len(ping)] += ping
        return mono_to_stereo(out, pan=-0.25 + 0.12 * idx)

    def make_fireball_blast() -> np.ndarray:
        dur = 0.95
        n = int(dur * SR)
        t = np.arange(n) / SR
        noise = rng.standard_normal(n)
        flame_rush = lowpass(noise, 2400) * np.sin(np.pi * np.minimum(1.0, t / 0.35)) * 0.45
        impact = synth_sweep(210, 42, 0.65, "sine", 0.62)
        roar = lowpass(noise, 1100) * np.exp(-2.8 * np.maximum(0.0, t - 0.18)) * 0.55
        out = flame_rush + roar
        off = int(0.14 * SR)
        out[off : off + len(impact)] += impact * np.exp(-3.0 * np.arange(len(impact)) / SR)
        return mono_to_stereo(out * env_ad(n, 0.03, 0.22))

    def make_gate_lock() -> np.ndarray:
        return make_arpeggio([62, 69, 74, 81], step_s=0.045, dur_each=0.55, wave="bell", amp=0.35)

    sfx_map: dict[str, np.ndarray] = {
        "cube_turn": make_cube_turn(),
        "chapter_chime": make_arpeggio([60, 64, 67, 72, 76], step_s=0.065, dur_each=0.45, wave="bell", amp=0.33),
        "step_complete": make_arpeggio([60, 64, 67, 72, 76, 79], step_s=0.07, dur_each=0.55, wave="bell", amp=0.36),
        "car_vroom": make_car_vroom(),
        "car_honk": make_car_honk(),
        "teleport_zap": make_teleport(),
        "park_ding": make_arpeggio([72, 76, 79], step_s=0.055, dur_each=0.38, wave="bell", amp=0.34),
        "match_sparkle": make_arpeggio([74, 78, 81, 86], step_s=0.05, dur_each=0.36, wave="bell", amp=0.32),
        "double_flip": np.concatenate([make_cube_turn(), make_cube_turn()]),
        "cube_whoosh": make_whoosh(0.42, 240, 1500),
        "dog_bark": make_dog_bark(),
        "dog_sniff": make_dog_sniff(),
        "home_chime": make_arpeggio([67, 71, 74, 79], step_s=0.06, dur_each=0.45, wave="bell", amp=0.34),
        "abc_chime": make_arpeggio([69, 73, 76], step_s=0.04, dur_each=0.25, wave="bell", amp=0.28),
        "sandwich_crunch": make_crunch(),
        "whites_reunite": make_arpeggio([64, 68, 71, 76, 80], step_s=0.06, dur_each=0.5, wave="bell", amp=0.35),
        "clock_tick": make_clock_tick(),
        "boomerang_whoosh": make_whoosh(0.35, 420, 2200),
        "water_bloop": make_water_bloop(),
        "fish_chomp": make_fish_chomp(),
        "crab_snip": make_crab_snip(),
        "starfish_twinkle": make_arpeggio([76, 81, 83, 88], step_s=0.055, dur_each=0.45, wave="bell", amp=0.32),
        "mario_pipe_down": make_mario_pipe_down(),
        "mario_jump_up": make_mario_jump_up(),
        "bobomb_boom": make_bobomb_boom(),
        "record_scratch": make_record_scratch(),
        "mario_1up": make_arpeggio([76, 79, 88, 84, 86, 91], step_s=0.085, dur_each=0.24, wave="pulse25", amp=0.30),
        "gateway_portal": make_gateway_portal(),
        "glim_1": make_arpeggio([67, 74, 79], step_s=0.045, dur_each=0.42, wave="bell", amp=0.35),
        "glim_2": make_arpeggio([69, 76, 81], step_s=0.045, dur_each=0.42, wave="bell", amp=0.36),
        "glim_3": make_arpeggio([72, 79, 84, 88], step_s=0.045, dur_each=0.50, wave="bell", amp=0.38),
        "mitey_slash_1": make_mitey_slash(0),
        "mitey_slash_2": make_mitey_slash(1),
        "mitey_slash_3": make_mitey_slash(2),
        "mitey_slash_4": make_mitey_slash(3),
        "mitey_slash_5": make_mitey_slash(4),
        "fireball_blast": make_fireball_blast(),
        "gate_lock": make_gate_lock(),
        "victory_fanfare": make_arpeggio([62, 66, 69, 74, 74, 78, 81, 86], step_s=0.11, dur_each=0.75, wave="bell", amp=0.38),
    }

    for name, wav in sfx_map.items():
        save_wav(sfx_dir / f"{name}.wav", wav)
    print(f"Generated {len(sfx_map)} bespoke sound effects -> {sfx_dir}")


# =============================================================================
# 2. Custom Per-Chapter Background Music Composer
# =============================================================================
def render_midi_to_wav(midi_path: Path, wav_path: Path) -> None:
    wav_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "fluidsynth",
        "-ni",
        "-g",
        "0.85",
        "-r",
        str(SR),
        "-F",
        str(wav_path),
        SF2_PATH,
        str(midi_path),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def compose_midi_theme(
    midi_path: Path,
    tempo: int,
    lead_prog: int,
    harmony_prog: int,
    bass_prog: int,
    melody: list[tuple[int, float, float]],
    chords: list[tuple[list[int], float, float]],
    bass: list[tuple[int, float, float]],
    bars: int = 8,
    repeats: int = 6,
    drums: str = "light",
    extra_brass: bool = False,
) -> None:
    """Compose a multi-track GM MIDI arrangement and repeat it seamlessly for looping."""
    midi = MIDIFile(4)
    for tr in range(4):
        midi.addTempo(tr, 0, tempo)
    midi.addProgramChange(0, 0, 0, lead_prog)
    midi.addProgramChange(1, 1, 0, harmony_prog)
    midi.addProgramChange(2, 2, 0, bass_prog)
    if extra_brass:
        midi.addProgramChange(3, 3, 0, 60)  # French Horn heroic doubling!

    bar_beats = 4.0
    loop_beats = bars * bar_beats

    for rep in range(repeats):
        off = rep * loop_beats
        for pitch, start, dur in melody:
            midi.addNote(0, 0, pitch, off + start, dur * 0.92, 92)
            if extra_brass and dur >= 0.5:
                midi.addNote(3, 3, pitch - 12, off + start, dur * 0.92, 74)
        for chord_notes, start, dur in chords:
            for p in chord_notes:
                midi.addNote(1, 1, p, off + start, dur * 0.92, 62)
        for pitch, start, dur in bass:
            midi.addNote(2, 2, pitch, off + start, dur * 0.88, 84)

        # Percussion on GM channel 9
        if drums != "none":
            for b in range(int(loop_beats)):
                t = off + b
                if drums == "light":
                    if b % 4 in (0, 2):
                        midi.addNote(3, 9, 36, t, 0.25, 62)
                    if b % 4 in (1, 3):
                        midi.addNote(3, 9, 42, t, 0.2, 46)
                    midi.addNote(3, 9, 42, t + 0.5, 0.2, 34)
                elif drums == "march":
                    if b % 2 == 0:
                        midi.addNote(3, 9, 36, t, 0.25, 72)
                    else:
                        midi.addNote(3, 9, 38, t, 0.25, 58)
                    midi.addNote(3, 9, 42, t + 0.5, 0.2, 42)
                elif drums == "clock":
                    midi.addNote(3, 9, 76 if b % 2 == 0 else 77, t, 0.2, 58)
                elif drums == "epic":
                    # Driving RPG timpani/kick + heroic marching snare!
                    if b % 4 in (0, 2):
                        midi.addNote(3, 9, 36, t, 0.25, 92)
                    if b % 4 in (1, 3):
                        midi.addNote(3, 9, 38, t, 0.25, 74)
                    midi.addNote(3, 9, 42, t + 0.5, 0.2, 56)
                    if b % 8 == 7:
                        midi.addNote(3, 9, 38, t + 0.5, 0.2, 78)
                        midi.addNote(3, 9, 38, t + 0.75, 0.2, 84)

    midi_path.parent.mkdir(parents=True, exist_ok=True)
    with open(midi_path, "wb") as f:
        midi.writeFile(f)


def compose_mario_8bit_chiptune(wav_path: Path, repeats: int = 8) -> None:
    """
    Pure authentic 4-channel NES-style 8-bit chiptune adventure theme (original upbeat melody
    in C major, 134 BPM — Pulse 25% lead + Pulse 50% harmony + Triangle walking bass + Noise drums!).
    """
    bpm = 134.0
    beat_s = 60.0 / bpm
    loop_beats = 16.0
    total_beats = loop_beats * repeats
    total_s = total_beats * beat_s + 0.2
    n_total = int(total_s * SR)
    mix = np.zeros((n_total, 2), dtype=np.float64)
    rng = np.random.default_rng(7)

    # Catchy original bouncy 8-bit platformer melody (note, start_beat, dur_beats)
    lead = [
        (76, 0.0, 0.5), (76, 0.75, 0.5), (79, 1.5, 0.5), (76, 2.0, 0.5), (72, 2.5, 0.5), (74, 3.0, 0.75),
        (76, 4.0, 0.5), (79, 4.5, 0.5), (84, 5.0, 0.75), (81, 6.0, 0.5), (79, 6.5, 0.5), (76, 7.0, 0.75),
        (77, 8.0, 0.5), (81, 8.5, 0.5), (79, 9.0, 0.5), (76, 9.5, 0.5), (74, 10.0, 0.5), (76, 10.5, 0.5), (72, 11.0, 0.75),
        (74, 12.0, 0.5), (76, 12.5, 0.5), (79, 13.0, 0.5), (81, 13.5, 0.5), (79, 14.0, 0.75), (72, 15.0, 0.75),
    ]
    harm = [
        (67, 0.0, 0.5), (67, 0.75, 0.5), (72, 1.5, 0.5), (72, 2.0, 0.5), (67, 2.5, 0.5), (67, 3.0, 0.75),
        (72, 4.0, 0.5), (72, 4.5, 0.5), (76, 5.0, 0.75), (72, 6.0, 0.5), (72, 6.5, 0.5), (72, 7.0, 0.75),
        (69, 8.0, 0.5), (72, 8.5, 0.5), (72, 9.0, 0.5), (67, 9.5, 0.5), (67, 10.0, 0.5), (67, 10.5, 0.5), (64, 11.0, 0.75),
        (67, 12.0, 0.5), (67, 12.5, 0.5), (71, 13.0, 0.5), (72, 13.5, 0.5), (71, 14.0, 0.75), (67, 15.0, 0.75),
    ]
    bass = [
        (48, 0.0, 0.5), (55, 1.0, 0.5), (48, 2.0, 0.5), (52, 3.0, 0.5),
        (48, 4.0, 0.5), (55, 5.0, 0.5), (57, 6.0, 0.5), (55, 7.0, 0.5),
        (53, 8.0, 0.5), (57, 9.0, 0.5), (48, 10.0, 0.5), (52, 11.0, 0.5),
        (55, 12.0, 0.5), (50, 13.0, 0.5), (55, 14.0, 0.5), (48, 15.0, 0.5),
    ]

    def add_notes(notes: list[tuple[int, float, float]], wave: str, amp: float, pan: float, decay: float) -> None:
        for rep in range(repeats):
            for pitch, st_b, dur_b in notes:
                s = synth_note_tone(midi_to_hz(pitch), dur_b * beat_s, wave, decay=decay, amp=amp)
                stereo = mono_to_stereo(s, pan)
                idx = int((rep * loop_beats + st_b) * beat_s * SR)
                end = min(n_total, idx + len(stereo))
                mix[idx:end] += stereo[: end - idx]

    add_notes(lead, "pulse25", 0.24, -0.15, 2.6)
    add_notes(harm, "square", 0.13, 0.22, 3.2)
    add_notes(bass, "tri", 0.34, 0.0, 2.2)

    # Crisp 8-bit noise percussion
    for rep in range(repeats):
        for b in range(16):
            idx = int((rep * loop_beats + b) * beat_s * SR)
            if b % 2 == 1:
                sn_n = int(0.065 * SR)
                sn = rng.standard_normal(sn_n)
                sn = np.repeat(sn[::3], 3)[:sn_n] * np.exp(-32 * np.arange(sn_n) / SR) * 0.16
                st = mono_to_stereo(sn, 0.1)
                end = min(n_total, idx + len(st))
                mix[idx:end] += st[: end - idx]
            else:
                kk = synth_sweep(130, 48, 0.075, "tri", 0.24)
                st = mono_to_stereo(kk, 0.0)
                end = min(n_total, idx + len(st))
                mix[idx:end] += st[: end - idx]

    mix[:, 0] = lowpass(mix[:, 0], 6800)
    mix[:, 1] = lowpass(mix[:, 1], 6800)
    save_wav(wav_path, mix)


def generate_all_music(music_dir: Path) -> None:
    tmp_midi = music_dir / "_midi"
    tmp_midi.mkdir(parents=True, exist_ok=True)

    # 1. Adventure (Intro / Outro) — Bright Marimba + Strings + Bass (C Major, 116 BPM)
    compose_midi_theme(
        tmp_midi / "adventure.mid",
        tempo=116,
        lead_prog=12,  # Marimba
        harmony_prog=48,  # String Ensemble
        bass_prog=32,  # Acoustic Bass
        melody=[
            (72, 0, 0.5), (76, 0.5, 0.5), (79, 1, 1), (84, 2, 1), (79, 3, 1),
            (81, 4, 0.5), (79, 4.5, 0.5), (76, 5, 1), (74, 6, 1.5),
            (76, 8, 0.5), (79, 8.5, 0.5), (81, 9, 1), (83, 10, 1), (84, 11, 1),
            (79, 12, 1), (76, 13, 1), (72, 14, 2),
        ],
        chords=[
            ([60, 64, 67], 0, 4), ([65, 69, 72], 4, 2), ([62, 67, 71], 6, 2),
            ([60, 64, 67], 8, 2), ([65, 69, 72], 10, 2), ([67, 71, 74], 12, 2), ([60, 64, 67], 14, 2),
        ],
        bass=[(48, 0, 2), (55, 2, 2), (53, 4, 2), (55, 6, 2), (48, 8, 2), (53, 10, 2), (55, 12, 2), (48, 14, 2)],
        bars=4,
        repeats=10,
        drums="light",
    )
    render_midi_to_wav(tmp_midi / "adventure.mid", music_dir / "adventure.wav")

    # 2. Step 1: Daisy — Sunny Piano + Xylophone (G Major, 118 BPM)
    compose_midi_theme(
        tmp_midi / "daisy.mid",
        tempo=118,
        lead_prog=13,  # Xylophone
        harmony_prog=0,  # Acoustic Grand Piano
        bass_prog=32,
        melody=[
            (67, 0, 0.5), (71, 0.5, 0.5), (74, 1, 1), (76, 2, 0.5), (74, 2.5, 0.5), (71, 3, 1),
            (72, 4, 0.5), (74, 4.5, 0.5), (76, 5, 1), (74, 6, 2),
            (79, 8, 0.5), (78, 8.5, 0.5), (76, 9, 1), (74, 10, 0.5), (72, 10.5, 0.5), (71, 11, 1),
            (69, 12, 1), (71, 13, 1), (67, 14, 2),
        ],
        chords=[
            ([55, 59, 62], 0, 4), ([60, 64, 67], 4, 2), ([57, 62, 66], 6, 2),
            ([55, 59, 62], 8, 2), ([60, 64, 67], 10, 2), ([57, 62, 66], 12, 2), ([55, 59, 62], 14, 2),
        ],
        bass=[(43, 0, 2), (50, 2, 2), (48, 4, 2), (50, 6, 2), (43, 8, 2), (48, 10, 2), (50, 12, 2), (43, 14, 2)],
        bars=4,
        repeats=12,
        drums="light",
    )
    render_midi_to_wav(tmp_midi / "daisy.mid", music_dir / "daisy.wav")

    # 3. Step 2: White Plus — Bouncy Glockenspiel & Clarinet March (F Major, 116 BPM)
    compose_midi_theme(
        tmp_midi / "plus.mid",
        tempo=116,
        lead_prog=9,  # Glockenspiel
        harmony_prog=71,  # Clarinet
        bass_prog=58,  # Tuba bounce!
        melody=[
            (65, 0, 0.5), (69, 0.5, 0.5), (72, 1, 0.5), (74, 1.5, 0.5), (72, 2, 1), (69, 3, 1),
            (70, 4, 0.5), (72, 4.5, 0.5), (74, 5, 1), (72, 6, 1.5),
            (77, 8, 1), (74, 9, 0.5), (72, 9.5, 0.5), (69, 10, 1), (70, 11, 1),
            (72, 12, 1), (67, 13, 1), (65, 14, 2),
        ],
        chords=[
            ([53, 57, 60], 0, 4), ([58, 62, 65], 4, 2), ([60, 64, 67], 6, 2),
            ([53, 57, 60], 8, 2), ([58, 62, 65], 10, 2), ([60, 64, 67], 12, 2), ([53, 57, 60], 14, 2),
        ],
        bass=[(41, 0, 1), (48, 1, 1), (41, 2, 1), (48, 3, 1), (46, 4, 2), (48, 6, 2), (41, 8, 2), (46, 10, 2), (48, 12, 2), (41, 14, 2)],
        bars=4,
        repeats=10,
        drums="march",
    )
    render_midi_to_wav(tmp_midi / "plus.mid", music_dir / "plus.wav")

    # 4. Step 3: Lost Dogs — Cozy Acoustic Farm Pluck (D Major, 112 BPM)
    compose_midi_theme(
        tmp_midi / "dogs.mid",
        tempo=112,
        lead_prog=25,  # Acoustic Steel Guitar
        harmony_prog=105,  # Playful Banjo!
        bass_prog=32,
        melody=[
            (62, 0, 0.5), (66, 0.5, 0.5), (69, 1, 1), (71, 2, 0.5), (69, 2.5, 0.5), (66, 3, 1),
            (67, 4, 1), (69, 5, 1), (66, 6, 2),
            (74, 8, 0.5), (73, 8.5, 0.5), (71, 9, 1), (69, 10, 0.5), (67, 10.5, 0.5), (66, 11, 1),
            (64, 12, 1), (66, 13, 1), (62, 14, 2),
        ],
        chords=[
            ([50, 54, 57], 0, 4), ([55, 59, 62], 4, 2), ([50, 54, 57], 6, 2),
            ([55, 59, 62], 8, 2), ([50, 54, 57], 10, 2), ([57, 61, 64], 12, 2), ([50, 54, 57], 14, 2),
        ],
        bass=[(38, 0, 2), (45, 2, 2), (43, 4, 2), (38, 6, 2), (43, 8, 2), (38, 10, 2), (45, 12, 2), (38, 14, 2)],
        bars=4,
        repeats=14,
        drums="light",
    )
    render_midi_to_wav(tmp_midi / "dogs.mid", music_dir / "dogs.wav")

    # 5. Step 4: ABC's Delicious Sandwich — Quirky Picnic Jazz Bounce (Bb Major, 118 BPM)
    compose_midi_theme(
        tmp_midi / "abc.mid",
        tempo=118,
        lead_prog=11,  # Vibraphone
        harmony_prog=71,  # Clarinet
        bass_prog=32,
        melody=[
            (70, 0, 0.5), (74, 0.5, 0.5), (77, 1, 0.5), (79, 1.5, 0.5), (77, 2, 1), (74, 3, 1),
            (75, 4, 0.5), (77, 4.5, 0.5), (79, 5, 1), (77, 6, 1.5),
            (82, 8, 0.5), (79, 8.5, 0.5), (77, 9, 1), (75, 10, 0.5), (74, 10.5, 0.5), (72, 11, 1),
            (74, 12, 1), (72, 13, 1), (70, 14, 2),
        ],
        chords=[
            ([58, 62, 65], 0, 4), ([63, 67, 70], 4, 2), ([58, 62, 65], 6, 2),
            ([63, 67, 70], 8, 2), ([60, 63, 67], 10, 2), ([65, 69, 72], 12, 2), ([58, 62, 65], 14, 2),
        ],
        bass=[(46, 0, 1), (50, 1, 1), (53, 2, 1), (50, 3, 1), (51, 4, 2), (46, 6, 2), (51, 8, 2), (48, 10, 2), (53, 12, 2), (46, 14, 2)],
        bars=4,
        repeats=14,
        drums="light",
    )
    render_midi_to_wav(tmp_midi / "abc.mid", music_dir / "abc.wav")

    # 6. Step 5: Furry Yellow Plus — Playful Clockwork Celesta + Pizzicato (A Major, 114 BPM)
    compose_midi_theme(
        tmp_midi / "yplus.mid",
        tempo=114,
        lead_prog=8,  # Celesta
        harmony_prog=45,  # Pizzicato Strings
        bass_prog=45,
        melody=[
            (69, 0, 0.5), (73, 0.5, 0.5), (76, 1, 0.5), (81, 1.5, 0.5), (76, 2, 1), (73, 3, 1),
            (74, 4, 0.5), (76, 4.5, 0.5), (78, 5, 1), (76, 6, 2),
            (81, 8, 0.5), (78, 8.5, 0.5), (76, 9, 1), (74, 10, 0.5), (73, 10.5, 0.5), (71, 11, 1),
            (73, 12, 1), (71, 13, 1), (69, 14, 2),
        ],
        chords=[
            ([57, 61, 64], 0, 4), ([62, 66, 69], 4, 2), ([57, 61, 64], 6, 2),
            ([62, 66, 69], 8, 2), ([57, 61, 64], 10, 2), ([64, 68, 71], 12, 2), ([57, 61, 64], 14, 2),
        ],
        bass=[(45, 0, 2), (52, 2, 2), (50, 4, 2), (45, 6, 2), (50, 8, 2), (45, 10, 2), (52, 12, 2), (45, 14, 2)],
        bars=4,
        repeats=10,
        drums="clock",
    )
    render_midi_to_wav(tmp_midi / "yplus.mid", music_dir / "yplus.wav")

    # 7. Step 6: Yellow Fish — Tropical Underwater Steel Drums + Harp (C Major, 108 BPM)
    compose_midi_theme(
        tmp_midi / "fish.mid",
        tempo=108,
        lead_prog=114,  # Steel Drums!
        harmony_prog=46,  # Orchestral Harp!
        bass_prog=12,  # Warm Marimba Bass
        melody=[
            (72, 0, 0.75), (76, 0.75, 0.75), (79, 1.5, 0.5), (81, 2, 1), (79, 3, 1),
            (77, 4, 0.75), (76, 4.75, 0.75), (74, 5.5, 0.5), (76, 6, 2),
            (79, 8, 0.75), (84, 8.75, 0.75), (81, 9.5, 0.5), (79, 10, 1), (76, 11, 1),
            (74, 12, 1), (76, 13, 1), (72, 14, 2),
        ],
        chords=[
            ([60, 64, 67], 0, 2), ([64, 67, 72], 2, 2), ([65, 69, 72], 4, 2), ([60, 64, 67], 6, 2),
            ([65, 69, 72], 8, 2), ([60, 64, 67], 10, 2), ([62, 67, 71], 12, 2), ([60, 64, 67], 14, 2),
        ],
        bass=[(48, 0, 1.5), (55, 1.5, 1.5), (53, 4, 1.5), (48, 6, 2), (53, 8, 2), (48, 10, 2), (55, 12, 2), (48, 14, 2)],
        bars=4,
        repeats=14,
        drums="light",
    )
    render_midi_to_wav(tmp_midi / "fish.mid", music_dir / "fish.wav")

    # 8. Step 7: Mario's Pipe — Authentic 8-Bit NES Chiptune Adventure!
    compose_mario_8bit_chiptune(music_dir / "mario.wav", repeats=14)

    # 9. Step 8: Oliver's Final Battle — Sweeping Ghibli / JRPG Orchestral Battle Score! (D Minor / F Major, 134 BPM)
    compose_midi_theme(
        tmp_midi / "oliver.mid",
        tempo=134,
        lead_prog=48,  # Heroic String Ensemble + French Horn doubling!
        harmony_prog=46,  # Sweeping Orchestral Harp
        bass_prog=42,  # Driving Cello Ostinato!
        melody=[
            # Heroic surging Ghibli/JRPG motif!
            (62, 0, 0.5), (65, 0.5, 0.5), (69, 1, 1.5), (70, 2.5, 0.5), (69, 3, 1),
            (67, 4, 1), (65, 5, 0.5), (67, 5.5, 0.5), (69, 6, 2),
            (74, 8, 1), (72, 9, 0.5), (70, 9.5, 0.5), (69, 10, 1), (65, 11, 1),
            (67, 12, 1), (69, 13, 1), (74, 14, 2),
        ],
        chords=[
            ([50, 53, 57], 0, 2), ([50, 57, 62], 2, 2),
            ([55, 58, 62], 4, 2), ([57, 61, 64], 6, 2),
            ([58, 62, 65], 8, 2), ([53, 57, 60], 10, 2),
            ([55, 58, 62], 12, 1), ([57, 61, 64], 13, 1), ([50, 53, 57], 14, 2),
        ],
        bass=[
            (38, 0, 0.5), (38, 0.5, 0.5), (45, 1, 0.5), (38, 1.5, 0.5), (38, 2, 0.5), (45, 2.5, 0.5), (38, 3, 1),
            (43, 4, 0.5), (43, 4.5, 0.5), (46, 5, 1), (45, 6, 0.5), (45, 6.5, 0.5), (45, 7, 1),
            (46, 8, 0.5), (46, 8.5, 0.5), (50, 9, 1), (41, 10, 0.5), (41, 10.5, 0.5), (45, 11, 1),
            (43, 12, 1), (45, 13, 1), (38, 14, 2),
        ],
        bars=4,
        repeats=14,
        drums="epic",
        extra_brass=True,
    )
    render_midi_to_wav(tmp_midi / "oliver.mid", music_dir / "oliver.wav")
    print(f"Generated 9 custom chapter soundtracks -> {music_dir}")


if __name__ == "__main__":
    base = Path(sys.argv[1] if len(sys.argv) > 1 else ".video-build-tmp/audio")
    generate_all_sfx(base / "sfx")
    generate_all_music(base / "music")
