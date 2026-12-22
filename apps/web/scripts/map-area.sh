#!/bin/sh
# Builds one offline map area from Protomaps' daily OpenStreetMap build and
# prints its catalogue entry. Needs the pmtiles tool:
# https://github.com/protomaps/go-pmtiles/releases
#
#   scripts/map-area.sh rugen "Rügen" "Roads, paths, water and places" 13.05,54.2,13.75,54.7
#
# Then upload <id>.pmtiles and an updated areas.json to Vercel Blob under maps/
# (docs/HOSTING.md, "Offline map areas").
set -eu
id=$1 name=$2 about=$3 bbox=$4
build=$(curl -sS https://build-metadata.protomaps.dev/builds.json | python3 -c "import sys,json;print(json.load(sys.stdin)[-1]['key'])")
pmtiles extract "https://build.protomaps.com/$build" "$id.pmtiles" --bbox="$bbox" --maxzoom=14
bytes=$(wc -c < "$id.pmtiles" | tr -d ' ')
day=$(echo "$build" | sed -E 's/^([0-9]{4})([0-9]{2})([0-9]{2}).*/\1-\2-\3/')
python3 -c "
import json,sys
w,s,e,n=map(float,'$bbox'.split(','))
print(json.dumps({'id':'$id','name':sys.argv[1],'about':sys.argv[2],'bounds':[w,s,e,n],'bytes':$bytes,'builtAt':'$day','source':'OpenStreetMap','file':'$id.pmtiles'},ensure_ascii=False))
" "$name" "$about"
