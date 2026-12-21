#!/usr/bin/env python3
"""Build public/data/album.json with the full timestamped tracklist from the video description."""
import html, json, re, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
URL = "https://www.youtube.com/watch?v=l2_6FqiNfdU"
OUT = ROOT / "public" / "data" / "album.json"
OUT.parent.mkdir(parents=True, exist_ok=True)

req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0"})
page = urllib.request.urlopen(req, timeout=30).read().decode("utf-8", "replace")
m = re.search(r'"shortDescription":"(.*?)","isCrawlable"', page)
desc = json.loads('"' + m.group(1) + '"') if m else ""
lines = [l.strip() for l in desc.splitlines() if l.strip()]
tracks = []
for line in lines:
    tm = re.search(r"((?:\d{1,2}:)?\d{2}:\d{2})\s*$", line)
    if not tm:
        continue
    stamp = tm.group(1)
    parts = [int(x) for x in stamp.split(":")]
    sec = parts[0] * 3600 + parts[1] * 60 + parts[2] if len(parts) == 3 else parts[0] * 60 + parts[1]
    label = line[:tm.start()].strip()
    tracks.append({"label": label, "timestamp": stamp, "start": sec})
# Determine durations by next timestamp in description order (sorted fallback for anomalies)
ordered = sorted(tracks, key=lambda t: t["start"])
durations = {}
for i, t in enumerate(ordered):
    nxt = ordered[i + 1]["start"] if i + 1 < len(ordered) else 12846
    durations[id(t)] = max(0, nxt - t["start"])

selected = {t["id"]: t for t in json.loads((ROOT / "scripts" / "tracks.json").read_text())}
sel_by_start = {v["start"]: v for v in selected.values()}
result = []
for i, t in enumerate(tracks):
    sel = sel_by_start.get(t["start"])
    result.append({
        "index": i + 1,
        "label": t["label"],
        "timestamp": t["timestamp"],
        "start": t["start"],
        "duration": durations.get(id(t), 0),
        "selectedId": sel["id"] if sel else None,
    })
OUT.write_text(json.dumps({"trackCount": len(result), "tracks": result}, ensure_ascii=False, indent=2))
print(f"wrote {OUT} with {len(result)} entries")
