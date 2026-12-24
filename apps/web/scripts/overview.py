"""Builds public/overview/<layer>.json, the world map under the trips (decision D17).

Natural Earth 1:50m (public domain): land, country borders on land, lakes and
rivers. Only shapes are kept, and positions are written to 3 decimals (about
100 m). That is finer than the 1:50m data itself, so nothing visible moves.
One file per layer, so a map loads each by its address and MapLibre's worker
reads it, off the main thread.

Usage: python3 -I scripts/overview.py <folder with the ne_50m_*.geojson files>
Source: https://github.com/nvkelso/natural-earth-vector/tree/master/geojson
"""
import json, os, sys

LAYERS = {
    "land": "ne_50m_land",
    "borders": "ne_50m_admin_0_boundary_lines_land",
    "lakes": "ne_50m_lakes",
    "rivers": "ne_50m_rivers_lake_centerlines",
}

def rnd(c):
    if not c:
        return c
    if isinstance(c[0], (int, float)):
        return [round(c[0], 3), round(c[1], 3)]
    out = [rnd(x) for x in c]
    # Drop points that became the same as the one before.
    if out and isinstance(out[0][0], (int, float)):
        out = [p for i, p in enumerate(out) if i == 0 or p != out[i - 1]]
    return out

src = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
folder = os.path.join(here, "..", "public", "overview")
os.makedirs(folder, exist_ok=True)
for key, name in LAYERS.items():
    with open(os.path.join(src, name + ".geojson")) as f:
        fc = json.load(f)
    feats = []
    for ft in fc["features"]:
        g = ft["geometry"]
        if not g:
            continue
        feats.append({"type": "Feature", "properties": {}, "geometry": {"type": g["type"], "coordinates": rnd(g["coordinates"])}})
    out = os.path.join(folder, key + ".json")
    with open(out, "w") as f:
        json.dump({"type": "FeatureCollection", "features": feats}, f, separators=(",", ":"))
    print(out, os.path.getsize(out))
