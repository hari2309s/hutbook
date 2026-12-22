"""Builds public/places.txt from GeoNames cities15000.txt (CC BY 4.0).

Download https://download.geonames.org/export/dump/cities15000.zip, unzip,
then: python3 scripts/places.py path/to/cities15000.txt

One place per line, biggest first: name|ascii name|country code|lat|lon
Coordinates are copied as GeoNames gives them, never rounded or moved.
"""
import sys

rows = []
with open(sys.argv[1], encoding="utf-8") as f:
    for line in f:
        c = line.rstrip("\n").split("\t")
        name, ascii_name, lat, lon, country, population = c[1], c[2], c[4], c[5], c[8], int(c[14] or 0)
        clean = lambda s: s.replace("|", " ")
        rows.append((population, f"{clean(name)}|{clean(ascii_name) if ascii_name != name else ''}|{country}|{lat}|{lon}"))
rows.sort(key=lambda r: -r[0])
with open("public/places.txt", "w", encoding="utf-8") as out:
    out.write("\n".join(r[1] for r in rows) + "\n")
print(len(rows), "places")
