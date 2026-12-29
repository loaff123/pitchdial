"""Exhaustive small-circle oracle. Run python3 -I -B reference.py with Node on PATH."""

from copy import deepcopy
from fractions import Fraction
from itertools import combinations, pairwise
import json
from math import comb
from pathlib import Path
from random import Random
import subprocess

REV = 360 * 60 * 60
SEED = 20261229


def _circle(job, ring):
    """Try every subset of permitted stops on an unrolled revolution."""
    holes = ring['holes']
    n = job['marks']
    total = holes * job['ratio']
    allowed = sorted(set(range(holes)).difference(ring['skip']))
    # One visit to each usable hole per crank revolution. The terminal
    # visit is forced, leaving exactly this many interior candidates.
    internal = len(allowed) * job['ratio'] - 1
    if len(allowed) * comb(internal, n - 1) > 200_000:
        raise ValueError('Input too large for exhaustive reference')

    cap = Fraction(job['positionLimit'], REV)
    free = limited = None
    for zero in allowed:
        stops = [x for x in range(1, total) if (x + zero) % holes in allowed]
        for middle in combinations(stops, n - 1):
            positions = (0, *middle, total)
            strides = tuple(b - a for a, b in pairwise(positions))
            # Compare gaps and positions on a grid of n*total equal ticks.
            pitch = max(abs(gap * n - total) for gap in strides)
            location = max(abs(stop * n - k * total)
                           for k, stop in enumerate(positions))
            score = pitch, location, zero, strides
            if free is None or score < free:
                free = score
            if (limited is None or score < limited) and Fraction(location, n * total) <= cap:
                limited = score

    def plan(score):
        if score is None:
            return None
        p, q, start, moves = score
        return dict(start=start, moves=list(moves), p=p, q=q)

    return dict(free=plan(free), limited=plan(limited))


def oracle(job):
    """Return the entire expected result for a valid small input."""
    results = [_circle(job, ring) for ring in job['rings']]
    choices = []
    for i, (entry, ring) in enumerate(zip(results, job['rings'], strict=True)):
        plan = entry['limited']
        if plan is None:
            continue
        tick = Fraction(REV, job['marks'] * job['ratio'] * ring['holes'])
        if tick * plan['p'] <= job['pitchLimit']:
            choices.append((tick * plan['p'], tick * plan['q'], ring['holes'], i))
    return dict(job=job, results=results, selected=min(choices)[-1] if choices else None)


def _job(ratio, marks, rings, pitch=REV, position=REV):
    return dict(ratio=ratio, marks=marks, pitchLimit=pitch, positionLimit=position,
                rings=[dict(holes=h, skip=list(skip)) for h, skip in rings])


def _examples():
    # Five whole turns and fifteen spaces per stroke on a 21-hole ring.
    # This fixture is hand calculated because enumerating C(839,6) is impractical.
    job = _job(40, 7, [(21, [])], 0, 0)
    exact = dict(start=0, moves=[120] * 7, p=0, q=0)
    yield dict(job=job, results=[dict(free=exact, limited=exact)], selected=0)
    for pitch, position in [(108000, 54000), (107999, 54000), (108000, 53999)]:
        result = oracle(_job(1, 3, [(8, [])], pitch, position))
        assert result['results'][0]['free'] == dict(start=0, moves=[3, 2, 3], p=2, q=1)
        assert result['selected'] == (0 if pitch == 108000 and position == 54000 else None)
        yield result
    # Tightening the position cap forces a worse peak pitch.
    case = oracle(_job(1, 5, [(13, [0, 1, 2, 5])], 160000, 80000))
    pair = case['results'][0]
    assert (pair['free']['p'], pair['free']['q']) == (7, 6)
    assert (pair['limited']['p'], pair['limited']['q']) == (8, 4)
    yield case
    yield oracle(_job(1, 3, [(3, []), (6, []), (7, [])], 0, 0))
    yield oracle(_job(1, 7, [(2, []), (6, [1]), (7, [2])]))
    yield oracle(_job(2, 4, [(4, [0, 2]), (5, [0, 1, 3])]))
    yield oracle(_job(3, 9, [(4, [0]), (5, [1, 2]), (6, [0, 2, 4])]))
    yield oracle(_job(1, 2, [(k, []) for k in range(2, 8)]))
    yield oracle(_job(100, 100, [(6, [0, 1, 2, 4, 5])], 0, 0))
    yield oracle(_job(2, 120, [(60, [])], 0, 0))


def _seeded(count=540):
    rng = Random(SEED)
    for i in range(count):
        ratio = rng.choice((1, 1, 2, 2, 3))
        circles = sorted(rng.sample(range(2, 16 // ratio + 1), 1 + i % 3))
        n = rng.randint(2, min(9, ratio * circles[-1] + 1))
        rings = []
        for h in circles:
            missing = 0 if i % 7 == 0 else rng.randint(0, min(5, h - 1))
            while (h - missing) * comb((h - missing) * ratio - 1, n - 1) > 8_000:
                missing += 1
            rings.append((h, sorted(rng.sample(range(h), missing))))
        caps = (0, REV, 36000, 54000, 108000, rng.randint(1, 200000))
        yield oracle(_job(ratio, n, rings, rng.choice(caps), rng.choice(caps)))


def _compare(actual, expected):
    if json.dumps(actual, sort_keys=True) != json.dumps(expected, sort_keys=True):
        raise AssertionError(f'Expected {expected!r}, got {actual!r}')


def _mutations(examples):
    # First two changes preserve closure. The second even preserves both
    # error maxima, violating only the tie-break on the starting hole.
    mutations = [(1, 'free', 'moves', [2, 3, 3]), (1, 'limited', 'start', 1),
                 (1, 'free', 'q', 0), (1, 'limited', 'p', 1),
                 (4, 'limited', 'start', 0), (0, 'free', 'moves', [120] * 6)]
    broken = []
    for i, kind, field, bad in mutations:
        copy = deepcopy(examples[i])
        copy['results'][0][kind][field] = bad
        broken.append((copy, examples[i]))
    for i, wrong in [(2, 0), (3, 0), (5, 1)]:
        copy = deepcopy(examples[i])
        copy['selected'] = wrong
        broken.append((copy, examples[i]))
    for copy, original in broken:
        try:
            _compare(copy, original)
        except AssertionError:
            continue
        raise AssertionError('Missed a corrupted plan')
    return len(broken)


def main():
    fixtures = list(_examples())
    caught = _mutations(fixtures)
    expected = fixtures + list(_seeded())
    program = """
      import {readFileSync} from 'node:fs'
      import {solve} from './core.mjs'
      const jobs = JSON.parse(readFileSync(0,'utf8'))
      console.log(JSON.stringify(jobs.map(job=>solve(job))))
    """
    raw = subprocess.check_output(['node', '--input-type=module', '-e', program],
                                  cwd=Path(__file__).resolve().parent, text=True,
                                  input=json.dumps([x['job'] for x in expected]))
    for got, wanted in zip(json.loads(raw), expected, strict=True):
        _compare(got, wanted)
    rings = [r for ans in expected for r in ans['results']]
    print(f'PASS seed {SEED}, {len(fixtures)} fixtures, {len(expected)-len(fixtures)} seeded jobs, '
          f'{len(rings)} circles, {sum(r["free"] != r["limited"] for r in rings)} changed or '
          f'excluded by position limit, {sum(x["selected"] is None for x in expected)} jobs '
          f'without a passing circle, {caught} corruptions caught.')


if __name__ == '__main__':
    main()
