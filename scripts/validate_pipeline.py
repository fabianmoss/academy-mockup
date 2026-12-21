#!/usr/bin/env python3
"""Small synthetic sanity checks for the analysis estimators.

Creates a known pulse train + harmonic tone (A3 = 220 Hz, 120 BPM) and checks:
  * DP beat tracker recovers ~120 BPM
  * MultiPitchKlapuri detects both tones in a synthetic 220 + 330 Hz mixture
  * CENS/CQT chroma profiles agree on pitch-class center A
  * Praat formant estimation runs and returns finite values on a synthetic vowel-like signal
"""
import math
import tempfile
from pathlib import Path

import librosa
import numpy as np
import parselmouth
import soundfile as sf

SR = 22050
DUR = 12.0
F0 = 220.0
BPM = 120.0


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

    # Praat formant extraction sanity (finite values on a vowel-like signal)
    try:
        wav_path = Path(tempfile.gettempdir()) / "atlas_validate.wav"
        sf.write(str(wav_path), y, SR, subtype="PCM_16")
        snd = parselmouth.Sound(str(wav_path))
        formant = snd.to_formant_burg(
            time_step=0.02, max_number_of_formants=5, maximum_formant=5500.0,
            window_length=0.025, pre_emphasis_from=50.0,
        )
        vals = []
        for tt in np.arange(0.2, DUR - 0.2, 0.05):
            try:
                f1 = formant.get_value_at_time(1, float(tt))
                f2 = formant.get_value_at_time(2, float(tt))
                if f1 is not None and f2 is not None and np.isfinite(f1) and np.isfinite(f2):
                    vals.append((f1, f2))
            except Exception:
                pass
        formant_ok = len(vals) > 10
        results.append(("Praat formant extraction", f"{len(vals)} finite frames", formant_ok))
        wav_path.unlink(missing_ok=True)
    except Exception as e:
        results.append(("Praat formant extraction", f"error: {e}", False))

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
