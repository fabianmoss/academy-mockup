#!/usr/bin/env python3
"""Small synthetic sanity checks for the analysis estimators.

Creates a known pulse train + harmonic tone (A3 = 220 Hz, 120 BPM) and checks:
  * DP beat tracker recovers ~120 BPM
  * MultiPitchKlapuri detects both tones in a synthetic 220 + 330 Hz mixture
  * CENS/CQT chroma profiles agree on pitch-class center A
"""
import json
import math
from pathlib import Path

import librosa
import numpy as np

SR = 22050
DUR = 12.0
F0 = 220.0
BPM = 120.0
ROOT = Path(__file__).resolve().parent.parent


def validate_metadata():
    """Check selected-track metadata, audio/data files and video annotations."""
    results = []
    tracks = json.loads((ROOT / "scripts" / "tracks.json").read_text())
    mcus = json.loads((ROOT / "scripts" / "mcus.json").read_text())
    mcu_by_id = {m.get("id"): m.get("name") for m in mcus}
    ids = [t.get("id") for t in tracks]
    results.append(
        (
            "track ids unique",
            f"{len(tracks)} tracks",
            len(ids) == len(set(ids)) and all(bool(i) for i in ids),
        )
    )
    errors = []
    video_items = 0
    annotation_total = 0
    for track in tracks:
        tid = track.get("id", "?")
        start = track.get("start")
        end = track.get("end")
        if not isinstance(start, (int, float)) or not isinstance(end, (int, float)) or end <= start:
            errors.append(f"{tid}: invalid start/end")
            continue
        duration = end - start
        if not (ROOT / "public" / "audio" / f"{tid}.mp3").exists():
            errors.append(f"{tid}: missing audio clip")
        data_path = ROOT / "public" / "data" / f"{tid}.json"
        if not data_path.exists():
            errors.append(f"{tid}: missing analysis JSON")
        else:
            data = json.loads(data_path.read_text())
            if abs(data.get("duration", 0) - duration) > 1.5:
                errors.append(
                    f"{tid}: analysis duration {data.get('duration')} differs from clip length {duration}"
                )
        if not track.get("mcu"):
            errors.append(f"{tid}: missing mcu")
        if not (track.get("metadata") or {}).get("collection"):
            errors.append(f"{tid}: missing metadata.collection")
        if not track.get("hidden"):
            mcu_id = track.get("mcuId")
            if not mcu_id or mcu_id not in mcu_by_id:
                errors.append(f"{tid}: visible item has no valid mcuId")
            elif track.get("mcu") != mcu_by_id[mcu_id]:
                errors.append(f"{tid}: mcu label does not match MCU registry")
        video = track.get("video")
        if video:
            video_items += 1
            if video.get("provider") != "youtube" or not video.get("videoId"):
                errors.append(f"{tid}: invalid video metadata")
            if not track.get("sourceUrl"):
                errors.append(f"{tid}: missing sourceUrl")
            prev_start = -1.0
            seen_ids = set()
            for ann in video.get("annotations", []):
                annotation_total += 1
                aid = ann.get("id")
                ann_start = ann.get("start")
                ann_end = ann.get("end", (ann_start or 0) + 8)
                if not aid or aid in seen_ids or not ann.get("label") or not ann.get("body"):
                    errors.append(f"{tid}: annotation {aid or '?'} missing required fields or duplicate id")
                if aid:
                    seen_ids.add(aid)
                if (
                    not isinstance(ann_start, (int, float))
                    or not isinstance(ann_end, (int, float))
                    or not (0 <= ann_start < ann_end <= duration)
                ):
                    errors.append(f"{tid}: annotation {aid or '?'} out of range")
                elif ann_start < prev_start:
                    errors.append(f"{tid}: annotations not sorted by start time")
                if isinstance(ann_start, (int, float)):
                    prev_start = ann_start
    results.append(
        (
            "track metadata & annotations",
            f"{len(tracks)} tracks · {video_items} video · {annotation_total} annotations",
            not errors,
        )
    )
    mcu_ids = [m.get("id") for m in mcus]
    mcu_numbers = [m.get("number") for m in mcus]
    mcu_ok = (
        len(mcus) > 0
        and len(mcu_ids) == len(set(mcu_ids))
        and len(mcu_numbers) == len(set(mcu_numbers))
        and all(bool(m.get("name")) for m in mcus)
    )
    active_mcus = len({t.get("mcuId") for t in tracks if not t.get("hidden")})
    results.append(
        (
            "MCU registry & assignments",
            f"{len(mcus)} MCUs · {active_mcus} active · {len(mcus) - active_mcus} inactive",
            mcu_ok,
        )
    )
    for err in errors:
        print(f"[metadata] {err}")
    return results


def main():
    t = np.arange(int(SR * DUR)) / SR
    # harmonic-rich tone at A3, amplitude-pulsed at 120 BPM
    harmonics = sum((1.0 / k) * np.sin(2 * np.pi * F0 * k * t) for k in range(1, 9))
    pulse = 0.55 + 0.45 * np.maximum(0.0, np.sin(2 * np.pi * (BPM / 60.0) * t)) ** 4
    noise = 0.01 * np.random.default_rng(0).standard_normal(len(t))
    y = (harmonics * pulse * 0.25 + noise).astype(np.float32)
    peak = float(np.max(np.abs(y))) or 1.0
    y = y / peak

    results = []

    # Beat tracking
    oenv = librosa.onset.onset_strength(y=y, sr=SR, hop_length=512)
    tempo, _ = librosa.beat.beat_track(onset_envelope=oenv, sr=SR, hop_length=512)
    tempo = float(np.atleast_1d(tempo)[0])
    beat_ok = abs(tempo - BPM) <= 12
    results.append(("beat tempo ~120 BPM", f"{tempo:.1f} BPM", beat_ok))

    # Multi-pitch check: two simultaneous harmonic tones at 220 + 330 Hz
    try:
        from essentia.standard import MultiPitchKlapuri

        mix = (
            0.2 * sum((1.0 / k) * np.sin(2 * np.pi * 220.0 * k * t) for k in range(1, 7))
            + 0.2 * sum((1.0 / k) * np.sin(2 * np.pi * 330.0 * k * t) for k in range(1, 7))
        )
        mix = (mix / (float(np.max(np.abs(mix))) or 1.0)).astype(np.float32)
        mp_algo = MultiPitchKlapuri(
            sampleRate=SR, frameSize=2048, hopSize=1024,
            minFrequency=80.0, maxFrequency=1200.0, numberHarmonics=8,
        )
        mp_frames = mp_algo(mix)
        trim = max(1, len(mp_frames) // 5)
        mid = mp_frames[trim:-trim] if len(mp_frames) > 2 * trim + 2 else mp_frames
        both = 0
        for fr in mid:
            vals = np.asarray(fr, dtype=float)
            if len(vals) == 0:
                continue
            h1 = np.any(np.abs(1200 * np.log2(vals / 220.0)) <= 60)
            h2 = np.any(np.abs(1200 * np.log2(vals / 330.0)) <= 60)
            both += int(h1 and h2)
        frac = both / max(1, len(mid))
        poly_ok = frac > 0.8
        results.append(("multi-pitch 220+330 Hz", f"{frac*100:.0f}% frames detect both", poly_ok))
    except Exception as e:
        results.append(("multi-pitch 220+330 Hz", f"error: {e}", False))

    # Tonal center consistency: CENS vs CQT should agree on A
    notes = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"]
    maj = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
    mino = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])

    def center(profile):
        prof = np.asarray(profile, dtype=float)
        prof = prof / (prof.sum() or 1.0)
        best = (0, -9.0)
        for k in range(12):
            rot = np.roll(prof, -k)
            c = max(float(np.corrcoef(rot, maj)[0, 1]), float(np.corrcoef(rot, mino)[0, 1]))
            if c > best[1]:
                best = (k, c)
        return notes[best[0]], best[1]

    cens = librosa.feature.chroma_cens(y=y, sr=SR, hop_length=2048)
    cqt = librosa.feature.chroma_cqt(y=y, sr=SR, hop_length=2048)
    c1, _ = center(np.mean(cens, axis=1))
    c2, _ = center(np.mean(cqt, axis=1))
    tonal_ok = c1 == "A" and c2 == "A"
    results.append(("tonal center CENS/CQT", f"{c1} / {c2}", tonal_ok))

    results.extend(validate_metadata())

    print("\nSynthetic validation checks")
    print("=" * 68)
    ok_all = True
    for name, detail, ok in results:
        ok_all = ok_all and ok
        print(f"[{'PASS' if ok else 'FAIL'}] {name:30s} {detail}")
    print("=" * 68)
    print("All checks passed." if ok_all else "Some checks failed.")
    return 0 if ok_all else 1


if __name__ == "__main__":
    raise SystemExit(main())
