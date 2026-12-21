#!/usr/bin/env python3
"""Compute beat, pitch, tonal, self-similarity, formant and voice-quality analyses.

Reads the 10 selected clips from public/audio/*.mp3 and writes one compact JSON per
track plus an index to public/data/.
"""
from __future__ import annotations

import json
import math
import sys
import tempfile
import warnings
from pathlib import Path

import numpy as np
import librosa
import soundfile as sf
import parselmouth
from parselmouth.praat import call
from scipy.ndimage import gaussian_filter1d
from scipy.signal import find_peaks

ROOT = Path(__file__).resolve().parent.parent
AUDIO_DIR = ROOT / "public" / "audio"
DATA_DIR = ROOT / "public" / "data"
RAW_DIR = ROOT / ".cache" / "audio_raw"
DATA_DIR.mkdir(parents=True, exist_ok=True)
warnings.filterwarnings("ignore")

NOTE_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"]
SR = 22050
HOP = 1024


def rnd(x, n=3):
    if x is None:
        return None
    if isinstance(x, float):
        if math.isnan(x) or math.isinf(x):
            return None
        return round(x, n)
    return x


def downsample_mean(arr, n):
    """Average a (channels, T) or (T,) array into n roughly equal bins."""
    arr = np.asarray(arr, dtype=float)
    if arr.ndim == 1:
        arr = arr[None, :]
    T = arr.shape[1]
    if T == 0:
        return arr[:, :0]
    edges = np.linspace(0, T, n + 1).astype(int)
    out = np.zeros((arr.shape[0], n), dtype=float)
    for i in range(n):
        a, b = edges[i], edges[i + 1]
        if b <= a:
            b = min(T, a + 1)
        out[:, i] = np.mean(arr[:, a:b], axis=1)
    return out


def sample_series(times, values, n):
    """Pick n representative samples from an irregular series (keeps nulls)."""
    idx = np.linspace(0, len(values) - 1, min(n, len(values))).astype(int)
    return [rnd(float(times[i]), 3) if times[i] is not None else None for i in idx], [
        None if values[i] is None else rnd(float(values[i]), 2) for i in idx
    ]


def analyze_multipitch(mp3_path):
    """Multi-pitch salience + concurrent f0 estimation for every track.

    Uses Essentia's Klapuri-style multi-pitch estimator (harmonic summation) and
    the underlying pitch-salience function. The salience grid is stored as a compact
    quantized matrix (0-99) on a 24-bin/octave log-frequency axis for display.
    """
    from essentia.standard import (
        FrameGenerator,
        MultiPitchKlapuri,
        PitchSalienceFunction,
        SpectralPeaks,
        Spectrum,
        Windowing,
    )

    sr = 44100
    y, _ = librosa.load(str(mp3_path), sr=sr, mono=True)
    y = np.asarray(y, dtype=np.float32)
    peak = float(np.max(np.abs(y))) or 1.0
    y = y / peak
    duration = len(y) / sr

    frame_size = 2048
    hop_size = 1024
    window = Windowing(type="blackmanharris62")
    spectrum = Spectrum()
    peaks = SpectralPeaks(
        magnitudeThreshold=1e-6,
        maxFrequency=4000.0,
        maxPeaks=100,
        sampleRate=sr,
        orderBy="frequency",
    )
    salience = PitchSalienceFunction(
        binResolution=10,
        harmonicWeight=0.8,
        magnitudeCompression=1.0,
        magnitudeThreshold=40,
        numberHarmonics=8,
        referenceFrequency=55.0,
    )

    sal_frames = []
    for frame in FrameGenerator(y, frameSize=frame_size, hopSize=hop_size):
        spec = spectrum(window(frame))
        freqs, mags = peaks(spec)
        if len(freqs):
            valid = freqs > 0
            freqs = freqs[valid]
            mags = mags[valid]
        if len(freqs):
            sal_frames.append(np.asarray(salience(freqs, mags), dtype=np.float32))
        else:
            sal_frames.append(np.zeros(600, dtype=np.float32))
    V = np.stack(sal_frames)  # (frames, 600 cent bins above 55 Hz at 10-cent resolution)

    min_hz, max_hz = 80.0, 1200.0
    bins_per_octave = 24
    n_rows = int(round(math.log2(max_hz / min_hz) * bins_per_octave))
    row_freqs = min_hz * 2.0 ** ((np.arange(n_rows) + 0.5) / bins_per_octave)
    row_bins = np.round(1200.0 * np.log2(row_freqs / 55.0) / 10.0).astype(int)
    half_bins = int(round((1200.0 / bins_per_octave / 2.0) / 10.0))
    grid = np.zeros((V.shape[0], n_rows), dtype=np.float32)
    for r, ci in enumerate(row_bins):
        a = max(0, ci - half_bins)
        b = min(V.shape[1], ci + half_bins + 1)
        grid[:, r] = np.max(V[:, a:b], axis=1) if b > a else 0.0

    # Gate near-silent frames using frame RMS; align to the same hop grid.
    rms = librosa.feature.rms(y=y, frame_length=frame_size, hop_length=hop_size, center=True)[0]
    n_frames = min(len(rms), grid.shape[0])
    grid = grid[:n_frames]
    rms = rms[:n_frames]
    rms_ref = float(np.percentile(rms, 95)) if len(rms) else 0.0
    active = rms > max(0.002, rms_ref * 0.01)
    grid[~active] = 0.0
    grid = gaussian_filter1d(grid, sigma=4.0, axis=0, mode="nearest")
    grid[~active] = 0.0
    del V

    # Downsample time to at most 480 display frames.
    n_time = min(480, n_frames)
    if n_time > 0:
        grid_small = downsample_mean(grid.T, n_time).T  # (n_time, n_rows)
    else:
        grid_small = np.zeros((0, n_rows), dtype=np.float32)
    # Normalize to a global high percentile rather than per frame, so stable
    # tonal bands remain visible across the clip instead of flickering columns.
    scale = float(np.percentile(grid_small, 99.5)) if grid_small.size else 0.0
    quant = np.zeros_like(grid_small, dtype=int)
    if scale > 0:
        quant = np.round(99.0 * np.clip(grid_small / scale, 0, 1) ** 0.8).astype(int)
    edges = np.linspace(0.0, duration, max(1, n_time) + 1)
    sal_times = (edges[:-1] + edges[1:]) / 2.0

    # Concurrent f0 estimates (Essentia MultiPitchKlapuri).
    klapuri = MultiPitchKlapuri(
        sampleRate=sr,
        frameSize=frame_size,
        hopSize=hop_size,
        minFrequency=min_hz,
        maxFrequency=max_hz,
        numberHarmonics=8,
        binResolution=10,
        harmonicWeight=0.8,
        magnitudeCompression=1.0,
        magnitudeThreshold=40,
    )
    raw_pitches = klapuri(y)
    n_det = min(len(raw_pitches), n_frames)
    det_times = []
    det_frames = []
    counts = []
    for i in range(n_det):
        t = min(duration, (i * hop_size + frame_size / 2.0) / sr)
        vals = np.asarray(raw_pitches[i], dtype=float)
        vals = vals[(vals >= min_hz) & (vals <= max_hz)]
        if not active[i]:
            vals = vals[:0]
        vals = np.unique(np.round(vals, 1))
        det_times.append(rnd(float(t), 3))
        det_frames.append([rnd(float(v), 1) for v in vals])
        counts.append(len(vals))
    counts_arr = np.asarray(counts, dtype=float) if counts else np.zeros(1)
    return {
        "method": "Essentia MultiPitchKlapuri + PitchSalienceFunction",
        "sampleRate": sr,
        "frameSize": frame_size,
        "hopSize": hop_size,
        "minHz": min_hz,
        "maxHz": max_hz,
        "binsPerOctave": bins_per_octave,
        "nPitchBins": n_rows,
        "salienceTimes": [rnd(float(t), 3) for t in sal_times],
        "salience": quant.tolist(),
        "times": det_times,
        "frames": det_frames,
        "meanVoices": rnd(float(np.mean(counts_arr)), 2),
        "maxVoices": int(np.max(counts_arr)) if counts else 0,
        "coverage": rnd(float(np.mean(counts_arr >= 1)), 2) if counts else 0.0,
        "multiVoiceFraction": rnd(float(np.mean(counts_arr >= 2)), 2) if counts else 0.0,
    }


def analyze_track(track):
    tid = track["id"]
    mp3_path = AUDIO_DIR / f"{tid}.mp3"
    raw_path = RAW_DIR / f"{tid}.m4a"
    if not mp3_path.exists():
        raise FileNotFoundError(mp3_path)
    print(f"[analyze] {tid}", flush=True)
    y, sr = librosa.load(str(mp3_path), sr=SR, mono=True)
    y = np.asarray(y, dtype=np.float32)
    peak = float(np.max(np.abs(y))) or 1.0
    y = y / peak
    duration = len(y) / sr

    # ---------- waveform peaks ----------
    n_wave = 260
    chunks = np.array_split(y, n_wave)
    waveform = []
    for c in chunks:
        waveform.append(round(float(np.sqrt(np.mean(c * c))) if len(c) else 0.0, 4))
    wmax = max(waveform) or 1.0
    waveform = [round(v / wmax, 4) for v in waveform]

    # ---------- beat & tempo ----------
    oenv = librosa.onset.onset_strength(y=y, sr=sr, hop_length=512)
    tempo_raw, beat_times = librosa.beat.beat_track(
        onset_envelope=oenv, sr=sr, hop_length=512, units="time", trim=False
    )
    tempo = float(np.atleast_1d(tempo_raw)[0])
    # pulse clarity from autocorrelation of onset envelope in 50-220 BPM
    oenv_norm = oenv - np.mean(oenv)
    ac = librosa.autocorrelate(oenv_norm, max_size=len(oenv_norm) // 2)
    ac0 = float(ac[0]) or 1.0
    ac = ac / ac0
    fps_o = sr / 512.0
    lag_lo = int(math.floor(fps_o * 60.0 / 220.0))
    lag_hi = min(len(ac) - 1, int(math.ceil(fps_o * 60.0 / 50.0)))
    if lag_hi > lag_lo:
        seg = ac[lag_lo:lag_hi + 1]
        pulse_peak = int(np.argmax(seg)) + lag_lo
        confidence = float(max(0.0, seg.max()))
    else:
        pulse_peak = 0
        confidence = 0.0
    confidence = min(1.0, confidence * 1.3)
    # tempogram candidates
    try:
        tg = librosa.feature.tempogram(onset_envelope=oenv, sr=sr, hop_length=512, win_length=256)
        tfreqs = librosa.tempo_frequencies(tg.shape[0], sr=sr, hop_length=512)
        tmean = np.mean(tg, axis=1)
        valid = (tfreqs >= 45) & (tfreqs <= 220)
        cands = []
        tmean_v = tmean.copy()
        tmean_v[~valid] = -1
        for _ in range(3):
            idx = int(np.argmax(tmean_v))
            if tmean_v[idx] <= 0:
                break
            cands.append({"bpm": round(float(tfreqs[idx]), 1), "strength": round(float(tmean_v[idx]), 3)})
            lo = max(0, idx - 4); hi = min(len(tmean_v), idx + 5)
            tmean_v[lo:hi] = -1
    except Exception:
        cands = [{"bpm": round(tempo, 1), "strength": round(confidence, 3)}]
    onset_times = librosa.times_like(oenv, sr=sr, hop_length=512)
    env_down = downsample_mean(oenv, 160)[0]
    emax = float(np.max(env_down)) or 1.0
    # independent tempo estimators for an agreement diagnostic
    try:
        plp_env = librosa.beat.plp(onset_envelope=oenv, sr=sr, hop_length=512, tempo_min=50, tempo_max=220)
        plp_tempo_series = librosa.feature.tempo(
            onset_envelope=plp_env, sr=sr, hop_length=512, std_bpm=4.0, aggregate=None
        )
        plp_bpm = float(np.nanmedian(np.atleast_1d(plp_tempo_series)))
    except Exception:
        plp_bpm = tempo
    autocorr_bpm = (60.0 * fps_o / pulse_peak) if pulse_peak > 0 else tempo
    estimators = [
        {"name": "DP beat tracker", "bpm": rnd(tempo, 1)},
        {"name": "PLP pulse", "bpm": rnd(plp_bpm, 1)},
        {"name": "Onset autocorr.", "bpm": rnd(autocorr_bpm, 1)},
    ]
    def tempo_matches(a, b):
        if not a or not b or min(a, b) <= 0:
            return False
        ratio = max(a, b) / min(a, b)
        return ratio <= 1.08 or abs(ratio - 2.0) <= 0.16
    pairs = [(tempo, plp_bpm), (tempo, autocorr_bpm), (plp_bpm, autocorr_bpm)]
    beat_agreement = sum(1 for a, b in pairs if tempo_matches(a, b)) / len(pairs)
    beat = {
        "bpm": rnd(tempo, 1),
        "confidence": rnd(confidence, 2),
        "stable": bool(confidence >= 0.32),
        "estimators": estimators,
        "estimatorAgreement": rnd(beat_agreement, 2),
        "beatTimes": [rnd(float(t), 2) for t in beat_times if 0 <= t <= duration],
        "onsetTimes": [rnd(float(t), 2) for t in librosa.onset.onset_detect(onset_envelope=oenv, sr=sr, hop_length=512, units="time")],
        "envelopeTimes": [rnd(float(t), 2) for t in np.linspace(0, duration, len(env_down))],
        "envelope": [rnd(float(v / emax), 3) for v in env_down],
        "tempoCandidates": cands,
    }

    # ---------- pitch / multi-pitch analysis ----------
    try:
        S_peaks = np.abs(librosa.stft(y, n_fft=2048, hop_length=2048))
        freqs_p = librosa.fft_frequencies(sr=sr, n_fft=2048)
        band = (freqs_p >= 60) & (freqs_p <= 4000)
        counts_p = []
        for frame in S_peaks[band].T:
            mx = float(np.max(frame))
            if mx < 1e-7:
                continue
            pks, _ = find_peaks(frame, height=0.08 * mx, distance=3)
            counts_p.append(len(pks))
        if counts_p:
            spectral_peaks_median = float(np.median(counts_p))
            spectral_peaks_p90 = float(np.percentile(counts_p, 90))
        else:
            spectral_peaks_median = spectral_peaks_p90 = 0.0
    except Exception:
        spectral_peaks_median = spectral_peaks_p90 = 0.0
    pitch = analyze_multipitch(mp3_path)
    pitch["spectralPeaksPerFrame"] = rnd(spectral_peaks_median, 1)
    pitch["spectralPeaksP90"] = rnd(spectral_peaks_p90, 1)

    # ---------- tonal center & chroma ----------
    chroma = librosa.feature.chroma_cens(y=y, sr=sr, hop_length=2048)
    chroma_mean = np.mean(chroma, axis=1)
    chroma_mean = chroma_mean / (chroma_mean.sum() or 1.0)
    tuning = float(librosa.estimate_tuning(y=y, sr=sr))
    tuning_cents = tuning * 100.0
    # Krumhansl-Schmuckler pitch-class profiles (used only for a pitch-class center, not key labels)
    maj = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
    mino = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])
    def corr(a, b):
        if np.std(a) == 0 or np.std(b) == 0:
            return 0.0
        return float(np.corrcoef(a, b)[0, 1])
    def rank_centers(profile):
        prof = np.asarray(profile, dtype=float)
        prof = prof / (prof.sum() or 1.0)
        sc = []
        for k2 in range(12):
            rot2 = np.roll(prof, -k2)
            sc.append((k2, max(corr(rot2, maj), corr(rot2, mino))))
        sc_sorted = sorted(sc, key=lambda x: x[1], reverse=True)
        return sc_sorted

    scores_sorted = rank_centers(chroma_mean)
    best_k, best_score = scores_sorted[0]
    second_score = scores_sorted[1][1] if len(scores_sorted) > 1 else 0.0
    # temporal stability: split the clip into four quarters and re-estimate the center in each
    n_chroma = chroma.shape[1]
    quarter_centers = []
    if n_chroma >= 8:
        q_edges = np.linspace(0, n_chroma, 5).astype(int)
        for qi in range(4):
            a, b = q_edges[qi], q_edges[qi + 1]
            if b <= a:
                quarter_centers.append(None)
                continue
            seg_prof = np.mean(chroma[:, a:b], axis=1)
            qk, qs = rank_centers(seg_prof)[0]
            quarter_centers.append({"name": NOTE_NAMES[qk], "pc": int(qk), "score": rnd(float(qs), 3)})
    valid_quarters = [q for q in quarter_centers if q is not None]
    tonal_stability = (
        sum(1 for q in valid_quarters if q["pc"] == best_k) / len(valid_quarters)
        if valid_quarters else 0.0
    )
    # independent profile and fine-grained time display from chroma_cqt
    display_chroma = chroma
    try:
        chroma_cqt = librosa.feature.chroma_cqt(y=y, sr=sr, hop_length=2048)
        cqt_mean = np.mean(chroma_cqt, axis=1)
        cqt_mean = cqt_mean / (cqt_mean.sum() or 1.0)
        alt_k, alt_score = rank_centers(cqt_mean)[0]
        alt_center_name = NOTE_NAMES[alt_k]
        profile_agreement = 1.0 if alt_k == best_k else 0.0
        profile_correlation = corr(chroma_mean, cqt_mean)
        display_chroma = chroma_cqt
    except Exception:
        alt_center_name = NOTE_NAMES[best_k]
        profile_agreement = 0.0
        profile_correlation = 0.0
    tonal_confidence = float(np.clip(
        0.45 * max(0.0, best_score)
        + 0.25 * max(0.0, best_score - second_score) / 0.35
        + 0.20 * tonal_stability
        + 0.10 * profile_agreement,
        0, 1,
    ))
    # circular concentration (how sharply pitch classes cluster)
    idx = np.arange(12)
    circ = chroma_mean * np.exp(1j * 2 * np.pi * idx / 12)
    concentration = float(abs(circ.sum()))
    candidates = [
        {"name": NOTE_NAMES[k], "score": rnd(float(s), 3), "pc": int(k)}
        for k, s in scores_sorted[:3]
    ]
    # finer display resolution: up to 480 frames, using responsive CQT chroma with
    # light temporal smoothing so local pitch-class movement is visible without flicker
    display_chroma = gaussian_filter1d(display_chroma, sigma=2.0, axis=1, mode="nearest")
    n_display = min(480, display_chroma.shape[1])
    chroma_frames = downsample_mean(display_chroma, n_display)
    # normalize each frame for display heatmap
    cf_list = []
    for i in range(chroma_frames.shape[1]):
        col = chroma_frames[:, i]
        cmax = float(np.max(col)) or 1.0
        cf_list.append([rnd(float(v / cmax), 2) for v in col])
    edge_times = np.linspace(0.0, duration, chroma_frames.shape[1] + 1)
    chroma_times = (edge_times[:-1] + edge_times[1:]) / 2.0
    tonal = {
        "centerName": NOTE_NAMES[best_k],
        "centerPc": int(best_k),
        "confidence": rnd(tonal_confidence, 2),
        "concentration": rnd(concentration, 2),
        "tuningCents": rnd(tuning_cents, 1),
        "pitchClassProfile": [rnd(float(v), 3) for v in chroma_mean],
        "candidates": candidates,
        "quarterCenters": quarter_centers,
        "stability": rnd(tonal_stability, 2),
        "alternativeCenterName": alt_center_name,
        "profileAgreement": rnd(profile_agreement, 2),
        "profileCorrelation": rnd(profile_correlation, 2),
        "chromaTimes": [rnd(float(t), 3) for t in chroma_times],
        "chromaFrames": cf_list,  # time-major: [frame][12]
    }

    # ---------- self-similarity matrix ----------
    ssm_n = 120
    # combine CENS chroma + MFCC for structure (timbre + harmony)
    mfcc = librosa.feature.mfcc(y=y, sr=sr, n_mfcc=13, hop_length=2048)
    # align lengths
    T = min(chroma.shape[1], mfcc.shape[1])
    feats = np.vstack([chroma[:, :T], mfcc[:, :T]])
    feats_d = downsample_mean(feats, ssm_n)
    # z-score each dimension across time, then L2-normalize columns
    mu = feats_d.mean(axis=1, keepdims=True)
    sd = feats_d.std(axis=1, keepdims=True)
    sd[sd == 0] = 1.0
    feats_z = (feats_d - mu) / sd
    norms = np.linalg.norm(feats_z, axis=0, keepdims=True)
    norms[norms == 0] = 1.0
    feats_z = feats_z / norms
    sim = feats_z.T @ feats_z
    sim = np.clip(sim, 0.0, 1.0)
    matrix_u8 = np.round(sim * 255).astype(int).tolist()
    # checkerboard novelty along diagonal
    L = 10
    sigma = 5.0
    ax = np.arange(-L, L + 1)
    g = np.exp(-(ax ** 2) / (2 * sigma ** 2))
    K = np.sign(np.outer(ax, ax)) * np.outer(g, g)
    novelty = []
    for i in range(ssm_n):
        s = 0.0
        w = 0.0
        for a in range(-L, L + 1):
            for b in range(-L, L + 1):
                ia, ib = i + a, i + b
                if 0 <= ia < ssm_n and 0 <= ib < ssm_n:
                    s += K[a + L, b + L] * sim[ia, ib]
                    w += abs(K[a + L, b + L])
        novelty.append(s / (w or 1.0))
    nov = np.maximum(0.0, np.array(novelty))
    nov = gaussian_filter1d(nov, 1.2)
    # edge padding produces artificial boundary peaks; suppress them and normalize interior
    nov[:L] = 0.0
    nov[-L:] = 0.0
    nmax = float(nov.max()) or 1.0
    novelty = [rnd(float(v / nmax), 3) for v in nov]
    ssm = {
        "n": ssm_n,
        "times": [rnd(float(t), 2) for t in np.linspace(0, duration, ssm_n)],
        "matrix": matrix_u8,  # row = time i, col = time j
        "novelty": novelty,
    }

    # ---------- praat formants & voice quality ----------
    wav_path = Path(tempfile.gettempdir()) / f"atlas_{tid}.wav"
    sf.write(str(wav_path), y, sr, subtype="PCM_16")
    snd = parselmouth.Sound(str(wav_path))
    try:
        formant = snd.to_formant_burg(
            time_step=0.02, max_number_of_formants=5, maximum_formant=5500.0,
            window_length=0.025, pre_emphasis_from=50.0,
        )
        ftimes = np.arange(0.02, duration, 0.03)
        pts = []
        valid_formant_frames = 0
        for t in ftimes:
            try:
                f1 = formant.get_value_at_time(1, float(t))
                f2 = formant.get_value_at_time(2, float(t))
            except Exception:
                continue
            if f1 is None or f2 is None or math.isnan(f1) or math.isnan(f2):
                continue
            if 180.0 <= f1 <= 1200.0 and 500.0 <= f2 <= 3200.0:
                valid_formant_frames += 1
                pts.append([rnd(float(t), 2), rnd(float(f1), 1), rnd(float(f2), 1)])
        # cap points for compact payload
        if len(pts) > 1600:
            sel = np.linspace(0, len(pts) - 1, 1600).astype(int)
            pts = [pts[i] for i in sel]
    except Exception as e:
        print("formant error", tid, e, flush=True)
        pts = []
        valid_formant_frames = 0
        ftimes = np.array([])
    total_formant_frames = max(1, len(ftimes))
    reliable_fraction = valid_formant_frames / total_formant_frames
    if pts:
        f1s = np.array([p[1] for p in pts], dtype=float)
        f2s = np.array([p[2] for p in pts], dtype=float)
        f1_med = float(np.median(f1s))
        f2_med = float(np.median(f2s))
        formants = {
            "points": pts,
            "f1Min": rnd(float(np.percentile(f1s, 5)), 0),
            "f1Max": rnd(float(np.percentile(f1s, 95)), 0),
            "f2Min": rnd(float(np.percentile(f2s, 5)), 0),
            "f2Max": rnd(float(np.percentile(f2s, 95)), 0),
            "f1Median": rnd(f1_med, 0),
            "f2Median": rnd(f2_med, 0),
            "f1Mad": rnd(float(np.median(np.abs(f1s - f1_med))), 0),
            "f2Mad": rnd(float(np.median(np.abs(f2s - f2_med))), 0),
            "validFrames": int(valid_formant_frames),
            "totalFrames": int(total_formant_frames),
            "reliableFraction": rnd(reliable_fraction, 2),
        }
    else:
        formants = {
            "points": [], "f1Min": None, "f1Max": None, "f2Min": None, "f2Max": None,
            "f1Median": None, "f2Median": None, "f1Mad": None, "f2Mad": None,
            "validFrames": 0, "totalFrames": int(total_formant_frames), "reliableFraction": 0.0,
        }

    # harmonicity (HNR)
    try:
        harm = snd.to_harmonicity(time_step=0.02, minimum_pitch=60.0)
        raw_h = np.asarray(harm.values, dtype=float).flatten()
        htimes = np.arange(len(raw_h)) * 0.02 + 0.02
        hvals = []
        for v in raw_h:
            if math.isnan(v) or v < -40 or v <= -199:
                hvals.append(None)
            else:
                hvals.append(float(v))
    except Exception:
        htimes = np.array([]); hvals = []
    valid_h = [v for v in hvals if v is not None]
    hnr_median = float(np.median(valid_h)) if valid_h else None
    # spectral features
    centroid = librosa.feature.spectral_centroid(y=y, sr=sr, hop_length=HOP)[0]
    S_flat = np.abs(librosa.stft(y, n_fft=2048, hop_length=HOP))
    flatness = librosa.feature.spectral_flatness(S=S_flat)[0]
    ctimes = librosa.times_like(centroid, sr=sr, hop_length=HOP)
    # sample both HNR and spectral features on a common ~160-point grid
    n_q = 160
    qtimes = np.linspace(0, duration, n_q)
    def sample_at(src_t, src_v, q):
        out = []
        for t in q:
            if len(src_t) == 0:
                out.append(None); continue
            i = int(np.argmin(np.abs(src_t - t)))
            if abs(src_t[i] - t) > max(0.1, (src_t[-1] - src_t[0]) / max(1, len(src_t)) * 2.5):
                out.append(None)
            else:
                v = src_v[i]
                out.append(None if v is None or (isinstance(v, float) and math.isnan(v)) else round(float(v), 2))
        return out
    hnr_coverage = len(valid_h) / max(1, len(hvals))
    quality = {
        "times": [rnd(float(t), 2) for t in qtimes],
        "hnr": sample_at(htimes, hvals, qtimes),
        "hnrCoverage": rnd(hnr_coverage, 2),
        "centroid": sample_at(ctimes, centroid, qtimes),
        "flatness": sample_at(ctimes, flatness, qtimes),
        "hnrMedian": rnd(hnr_median, 1),
        "centroidMedian": rnd(float(np.median(centroid)), 0),
        "flatnessMedian": rnd(float(np.median(flatness)), 4),
    }
    try:
        wav_path.unlink(missing_ok=True)
    except Exception:
        pass

    result = {
        "id": tid,
        "num": track["num"],
        "title": track["title"],
        "region": track["region"],
        "note": track.get("note", ""),
        "albumStart": track["start"],
        "albumEnd": track["end"],
        "duration": round(duration, 2),
        "audio": f"/audio/{tid}.mp3",
        "waveform": waveform,
        "beat": beat,
        "pitch": pitch,
        "tonal": tonal,
        "ssm": ssm,
        "formants": formants,
        "quality": quality,
    }
    out_path = DATA_DIR / f"{tid}.json"
    out_path.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")))
    print(f"[done] {tid} duration={duration:.1f}s bpm={beat['bpm']} conf={beat['confidence']} center={tonal['centerName']} ({tonal['confidence']}) json={out_path.stat().st_size//1024}KB", flush=True)
    return {
        "id": tid, "num": track["num"], "title": track["title"], "region": track["region"],
        "albumStart": track["start"], "albumEnd": track["end"], "duration": round(duration, 2),
        "audio": f"/audio/{tid}.mp3", "data": f"/data/{tid}.json",
        "summary": {
            "bpm": beat["bpm"], "beatConfidence": beat["confidence"],
            "centerName": tonal["centerName"], "tonalConfidence": tonal["confidence"],
            "pitchMeanVoices": pitch["meanVoices"], "pitchMultiFraction": pitch["multiVoiceFraction"],
            "hnrMedian": quality["hnrMedian"],
        },
    }


def main():
    tracks = json.loads((ROOT / "scripts" / "tracks.json").read_text())
    args = set(sys.argv[1:])
    if args:
        tracks = [t for t in tracks if t["id"] in args]
    index_path = DATA_DIR / "index.json"
    existing = {}
    if args and index_path.exists():
        try:
            existing = {t["id"]: t for t in json.loads(index_path.read_text())["tracks"]}
        except Exception:
            existing = {}
    results = []
    for t in tracks:
        try:
            results.append(analyze_track(t))
        except Exception as e:
            print(f"[error] {t['id']}: {e}", flush=True)
            import traceback; traceback.print_exc()
    for r in results:
        existing[r["id"]] = r
    ordered = []
    for t in json.loads((ROOT / "scripts" / "tracks.json").read_text()):
        if t["id"] in existing:
            ordered.append(existing[t["id"]])
    index = {
        "album": {
            "title": "Les Voix du Monde",
            "subtitle": "Une anthologie des expressions vocales / Voices of the World",
            "year": 1996,
            "label": "Le Chant du Monde",
            "sourceUrl": "https://www.youtube.com/watch?v=l2_6FqiNfdU",
            "methodNotes": "Analyses computed from audio split at the track timestamps in the album video description. Estimates are exploratory and not definitive; pitch and tonal-center labels use 12-TET note names only as approximate reference points. Multi-estimator diagnostics (DP/PLP/autocorrelation tempo, CENS/CQT center, quarter stability, formant spread) and a multi-pitch salience/pitch-candidate analysis (Essentia MultiPitchKlapuri + PitchSalienceFunction) applied to every track expose where the evidence is weak or conflicting.",
        },
        "tracks": ordered,
    }
    index_path.write_text(json.dumps(index, ensure_ascii=False, indent=2))
    print(f"[index] wrote {index_path} with {len(ordered)} tracks", flush=True)


if __name__ == "__main__":
    main()
