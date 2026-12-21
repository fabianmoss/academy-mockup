#!/usr/bin/env python3
"""Rebuild public/data/index.json from the per-track analysis JSON files."""
import json
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "public" / "data"
tracks = json.loads((ROOT / "scripts" / "tracks.json").read_text())
out = []
for t in tracks:
    p = DATA / f"{t['id']}.json"
    if not p.exists():
        continue
    d = json.loads(p.read_text())
    out.append({
        "id": d["id"], "num": d["num"], "title": d["title"], "region": d["region"],
        "note": d.get("note", ""),
        "albumStart": d["albumStart"], "albumEnd": d["albumEnd"], "duration": d["duration"],
        "audio": d["audio"], "data": f"/data/{t['id']}.json",
        "summary": {
            "bpm": d["beat"]["bpm"], "beatConfidence": d["beat"]["confidence"],
            "centerName": d["tonal"]["centerName"], "tonalConfidence": d["tonal"]["confidence"],
            "pitchMeanVoices": d["pitch"]["meanVoices"],
            "pitchMultiFraction": d["pitch"]["multiVoiceFraction"],
            "hnrMedian": d["quality"]["hnrMedian"],
        },
    })
index = {
    "album": {
        "title": "Les Voix du Monde",
        "subtitle": "Une anthologie des expressions vocales / Voices of the World",
        "year": 1996,
        "label": "Le Chant du Monde",
        "sourceUrl": "https://www.youtube.com/watch?v=l2_6FqiNfdU",
        "methodNotes": "Analyses computed from audio split at the track timestamps in the album video description. Estimates are exploratory and not definitive; pitch and tonal-center labels use 12-TET note names only as approximate reference points. Multi-estimator diagnostics (DP/PLP/autocorrelation tempo, CENS/CQT center, quarter stability, formant spread) and a multi-pitch salience/pitch-candidate analysis (Essentia MultiPitchKlapuri + PitchSalienceFunction) applied to every track expose where the evidence is weak or conflicting.",
    },
    "tracks": out,
}
(DATA / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=2))
print(f"rebuilt index with {len(out)} tracks:", ", ".join(x["id"] for x in out))
