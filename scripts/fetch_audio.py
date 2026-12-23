#!/usr/bin/env python3
"""Download the selected album segments from YouTube and prepare playback/analysis audio."""
import json, subprocess, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "audio"
RAW = ROOT / ".cache" / "audio_raw"
OUT.mkdir(parents=True, exist_ok=True)
RAW.mkdir(parents=True, exist_ok=True)
VIDEO = "https://www.youtube.com/watch?v=l2_6FqiNfdU"
track_filter = sys.argv[1:] if len(sys.argv) > 1 else None
tracks = json.loads((ROOT / "scripts" / "tracks.json").read_text())

def ts(sec):
    m, s = divmod(int(sec), 60)
    return f"{m}:{s:02d}"

def valid_audio(path):
    if not path.exists() or path.stat().st_size < 10000:
        return False
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)], capture_output=True, text=True)
    try:
        return r.returncode == 0 and float(r.stdout.strip()) > 1
    except Exception:
        return False

for t in tracks:
    if track_filter and t["id"] not in track_filter:
        continue
    raw = RAW / f"{t['id']}.m4a"
    mp3 = OUT / f"{t['id']}.mp3"
    if not valid_audio(raw):
        raw.unlink(missing_ok=True)
        for attempt in range(1, 5):
            print(f"[fetch] {t['id']} attempt {attempt}", flush=True)
            cmd = [
                str(ROOT / ".venv" / "bin" / "yt-dlp"), "-4", "-f", "140",
                "--download-sections", f"*{ts(t['start'])}-{ts(t['end'])}",
                "--force-keyframes-at-cuts", "--no-part",
                "-o", str(raw), "--force-overwrites", t.get("sourceUrl", VIDEO),
            ]
            r = subprocess.run(cmd, cwd=RAW, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
            if valid_audio(raw):
                break
            print(r.stderr[-400:], flush=True)
            time.sleep(2 * attempt)
    if valid_audio(raw):
        subprocess.run([
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(raw),
            "-ac", "1", "-ar", "44100", "-b:a", "96k", str(mp3)
        ], check=True)
        print(f"[ok] {t['id']} ({mp3.stat().st_size//1024} KiB)", flush=True)
    else:
        print(f"[fail] {t['id']}", flush=True)
