"""Independent forward reachability checks for medium and large jobs."""
from pathlib import Path
from random import Random
import json
import subprocess

ROOT = Path(__file__).resolve().parent
TURN = 1296000


def first(job, ring, p, q):
    """Return the lowest feasible start. A bit represents a cumulative space."""
    if min(p, q) < 0:
        return None
    n, h = job['marks'], ring['holes']
    total = h * job['ratio']
    minimum = max(1, (total - p + n - 1) // n)
    maximum = (total + p) // n
    if not minimum * n <= total <= maximum * n:
        return None
    masks = []
    for i in range(1, n):
        lo = max(1, (i * total - q + n - 1) // n)
        hi = min(total - 1, (i * total + q) // n)
        if hi < lo:
            return None
        masks.append(((1 << (hi + 1)) - (1 << lo)))
    masks.append(1 << total)
    period = ((1 << h) - 1) ^ sum(1 << k for k in ring['skip'])
    legal = period * (((1 << (total + h)) - 1) // ((1 << h) - 1))
    for start in range(h):
        if start in ring['skip']:
            continue
        ok = legal >> start
        reachable = 1
        for mask in masks:
            # Union of all shifts from minimum through maximum.
            reachable <<= minimum
            width = 1
            while width <= maximum - minimum:
                jump = min(width, maximum - minimum + 1 - width)
                reachable |= reachable << jump
                width += jump
            reachable &= mask & ok
            if not reachable:
                break
        if reachable:
            return start
    return None


def main():
    rng = Random(479)
    jobs = [json.loads((ROOT/'examples/rosette.json').read_text()),
            json.loads((ROOT/'evidence/benchmark.json').read_text())['stress']['job']]
    for _ in range(120):
        h = rng.randint(15, 60)
        ratio = rng.choice([4, 20, 40, 60, 90, 100])
        jobs.append(dict(ratio=ratio, marks=rng.randint(31, 120), pitchLimit=TURN,
                         positionLimit=rng.randrange(1, 4 * TURN // (ratio*h)),
                         rings=[dict(holes=h, skip=sorted(rng.sample(range(h), rng.randrange(6))))]))
    js = """import {solve} from './core.mjs'
    import {readFileSync} from 'node:fs'
    console.log(JSON.stringify(JSON.parse(readFileSync(0,'utf8')).map(solve)))"""
    answers = json.loads(subprocess.check_output(['node','--input-type=module','-e',js],
                                                cwd=ROOT, text=True, input=json.dumps(jobs)))
    plans = rejected = 0
    for job, answer in zip(jobs, answers, strict=True):
        for ring, entry in zip(job['rings'], answer['results'], strict=True):
            full = job['marks'] * ring['holes'] * job['ratio']
            for name, limit in [('free',full), ('limited',full * job['positionLimit'] // TURN)]:
                plan = entry[name]
                if plan is None:
                    assert first(job, ring, full, limit) is None
                    rejected += 1
                    continue
                p, q = plan['p'], plan['q']
                assert q <= limit and first(job, ring, p, q) == plan['start']
                assert first(job, ring, p-1, limit) is None
                assert first(job, ring, p, q-1) is None
                plans += 1
    print(f'PASS seed 479, {len(jobs)} jobs, {plans} optimal peak pairs and starts, {rejected} refusals')


if __name__ == '__main__':
    main()
