"""Build a shared-arc municipal map from the local N03 TopoJSON."""
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SITE = ROOT / 'site'
SCALE = 3000  # units per degree at the equator


def project_arcs(source):
    sx, sy = source['transform']['scale']
    ox, oy = source['transform']['translate']
    for arc in source['arcs']:
        x = y = 0
        points = []
        for dx, dy in arc:
            x += dx
            y += dy
            lat = math.radians(oy + y * sy)
            p = (round((ox + x * sx - 135) * SCALE),
                 round(-math.degrees(math.asinh(math.tan(lat))) * SCALE))
            if not points or p != points[-1]:
                points.append(p)
        yield points


def delta(points):
    x = y = 0
    result = []
    for u, v in points:
        result.extend((u-x, v-y))
        x, y = u, v
    return result


def ring_points(ring, arcs):
    return [p for i in ring for p in (arcs[i] if i >= 0 else reversed(arcs[~i]))]


def edges(ring):
    return zip(ring, ring[1:])


def area(ring):
    return abs(sum(x*v-y*u for (x, y), (u, v) in edges(ring)))


def interior(poly):
    # Even-odd scan lines account for holes. Avoid vertices and horizontal edges.
    ys = [p[1] for p in poly[0]]
    lo, hi = min(ys), max(ys)
    best = (0, None)
    for i in range(1, 20):
        y = min(hi-1, lo+(hi-lo)*i//20) + .5
        xs = sorted(x+(y-a)*(u-x)/(b-a) for ring in poly
                    for (x, a), (u, b) in edges(ring) if (a > y) != (b > y))
        for left, right in zip(xs[::2], xs[1::2]):
            score = (right-left) * (1-abs(i-10)/16)
            if score > best[0]:
                best = score, [(left+right)/2, y]
    if not best[1]:
        raise ValueError('面の内部にラベルを置けません')
    return best[1]


def municipality(g, arcs, pref, owners):
    props = g['properties']
    parent, city = props['N03_003'] or '', props['N03_004']
    ward = ''
    if parent.endswith('市') and city.endswith('区'):
        city, ward = parent, city
    refs = [g['arcs']] if g['type'] == 'Polygon' else g['arcs']
    for poly in refs:
        for ring in poly:
            for i in ring:
                owners[i if i >= 0 else ~i].add(pref)
    faces = [[ring_points(r, arcs) for r in p] for p in refs]
    largest = max(faces, key=lambda p: area(p[0])-sum(map(area, p[1:])))
    xs, ys = zip(*(v for p in faces for r in p for v in r))
    return dict(pref=pref, city=city, ward=ward, code=props['N03_007'], arcs=refs,
                box=[min(xs), min(ys), max(xs), max(ys)], label=interior(largest))


def key(pref, city, ward=''):
    return '|'.join((pref, city, ward or '')).translate(str.maketrans('ヶ條龍', 'ケ条竜'))


def verify(data, prefs, places):
    names = {key(prefs[m['pref']-1], m['city'], w)
             for m in places for w in ('', m['ward'])}
    areas = [a for m in data['media'] for a in m['areas']]
    missing = [a for a in areas if key(a['pref'], a['city'], a.get('ward')) not in names]
    if missing:
        raise SystemExit(f'地図にない配布エリア {missing}')
    unique = {(a['pref'], a['city'], a.get('ward', '')) for a in areas}
    normalized = {key(*a) for a in unique}
    print(f'{len(places)}件、{len(unique)}配布エリア照合済み'
          f'（表記統一後{len(normalized)}地域、延べ{len(areas)}件）')


def compact(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'))


def lines(items):
    return '[\n' + ',\n'.join(map(compact, items)) + '\n]'


def main():
    source = json.loads((ROOT/'data/source/geo/N03-21_210101.json').read_text('utf8'))
    geos = next(iter(source['objects'].values()))['geometries']
    numbers = {p['N03_001']: int(p['N03_007'][:2]) for p in
               (g['properties'] for g in geos) if p['N03_007']}
    prefs = sorted(numbers, key=numbers.get)
    arcs = list(project_arcs(source))
    owners = [set() for _ in arcs]
    places = [municipality(g, arcs, numbers[g['properties']['N03_001']], owners)
              for g in geos]
    borders = [i for i, s in enumerate(owners) if len(s) > 1]
    verify(json.loads((SITE/'data.json').read_text('utf8')), prefs, places)
    content = ('{"prefs":' + compact(prefs) + ',\n"arcs":' + lines(map(delta, arcs))
               + ',\n"borders":' + compact(borders) + ',\n"places":' + lines(places) + '}\n')
    (SITE/'map.json').write_bytes(content.encode('utf8'))


if __name__ == '__main__':
    main()
