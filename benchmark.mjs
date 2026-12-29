// Paired synthetic comparisons. Run node benchmark.mjs with Node 24.
import { strict as assert } from 'node:assert'
import { performance } from 'node:perf_hooks'
import { solve } from './core.mjs'

const turn = 1296000 // arcseconds
const seed = 0x73a12b9e
let state = seed
function draw(lo, hi) {
  state ^= state << 13
  state ^= state >>> 17
  state ^= state << 5
  return lo + Math.floor((state >>> 0) * (hi - lo + 1) / 2 ** 32)
}
const range = n => Array.from({length:n}, (_, i) => i)
const pick = arr => arr[draw(0, arr.length - 1)]
function sample(arr, n) {
  const pool = arr.slice()
  return range(n).map(() => pool.splice(draw(0, pool.length - 1), 1)[0]).sort((a,b) => a-b)
}
const groups = ['divisible', 'fractional', 'isolated', 'clustered', 'choice', 'dense', 'tooFew']
const circles = [15,16,17,18,19,20,21,23,27,29,31,33,37,39,41,43,47,49]
function generate(group) {
  const dense = group === 'dense' || group === 'tooFew'
  const ratio = dense ? draw(1, 3) : 40
  const sizes = dense ? [draw(14, 36)] : sample(circles, group === 'choice' ? 3 : 1)
  const rings = sizes.map(holes => {
    let skip = []
    if (group === 'isolated') skip = [draw(0, holes - 1)]
    else if (group === 'clustered') {
      const start = draw(0, holes - 1)
      skip = range(draw(2,5)).map(i => (start+i)%holes).sort((a,b) => a-b)
    } else if (group === 'choice' || dense) skip = sample(range(holes), draw(2,5))
    return { holes, skip }
  })
  const total = ratio*sizes[0], cap = total-ratio*rings[0].skip.length
  let marks
  if (group === 'tooFew') marks = draw(cap+1, total)
  else if (dense) marks = draw(Math.ceil(cap*.55), cap)
  else if (group === 'divisible' || group === 'fractional') {
    marks = pick(range(114).map(i => i+7).filter(n => (total%n === 0) === (group === 'divisible')))
  } else marks = draw(17,120)
  const positionLimit = Math.floor(turn * pick([.5,.75,1,1.25,2]) / (ratio*sizes.at(-1)))
  return {ratio, marks, rings, pitchLimit:turn, positionLimit}
}

const usable = ({holes,skip}) => range(holes).filter(h => !skip.includes(h))

// A constant integer move can close in exactly one work revolution only
// when the desired step is integral. Never describe an open path as a win.
function constant({ratio,marks,rings}) {
  return rings.map(ring => {
    const {holes, skip} = ring, total = ratio*holes
    const stride = Math.round(total/marks)
    if (stride*marks !== total) return null
    for (const start of usable(ring)) {
      const moves = Array(marks).fill(stride)
      if (moves.every((_,i) => !skip.includes((start+(i+1)*stride)%holes)))
        return {start,moves,p:0,q:0}
    }
    return null
  })
}

function metrics(moves, total) {
  let p = 0, q = 0, at = 0
  const n = moves.length
  for (let i = 0; i < n; i++) {
    at += moves[i]
    p = Math.max(p, Math.abs(moves[i]*n-total))
    q = Math.max(q, Math.abs(at*n-(i+1)*total))
  }
  return {p,q}
}

// Round absolute targets instead of rounding each step. Allow any forward
// landing but reserve enough usable future stops, including the final return.
// Try two runs per start, always rounding ties down or always rounding up.
function cumulative({ratio,marks,rings}, firstOnly=false) {
  return rings.map(ring => {
    const {holes} = ring
    const good = usable(ring), capacity = ratio*good.length
    if (capacity < marks) return null
    const at = rank => holes*Math.floor(rank/good.length)+good[rank%good.length]
    let best = null
    for (let base = 0; base < (firstOnly ? 1 : good.length); base++) {
      const start = at(base)
      for (const tieUp of [false,true]) {
        const moves = []
        let prev = base
        for (let i = 1; i <= marks; i++) {
          const target = start*marks + i*ratio*holes
          let lo = prev+1, hi = base+capacity-(marks-i)
          while (lo < hi) {
            const mid = (lo+hi) >>> 1
            if (at(mid)*marks < target) lo = mid+1
            else hi = mid
          }
          if (lo > prev+1) {
            const midTwice = (at(lo-1)+at(lo))*marks
            if (midTwice > 2*target || (!tieUp && midTwice === 2*target)) lo--
          }
          moves.push(at(lo)-at(prev))
          prev = lo
        }
        const {p,q} = metrics(moves,ratio*holes)
        if (!best || p < best.p || (p === best.p && q < best.q)) best = {start,moves,p,q}
      }
    }
    return best
  })
}

// For a fixed job, both angular errors are proportional to the numerator
// divided by the hole count. Compare exactly across rings.
const delta = (a,b,key) => a[key]*b.holes-b[key]*a.holes
const compare = (a,b) => delta(a,b,'p') || delta(a,b,'q') || a.holes-b.holes
function audit(job, plans) {
  assert.equal(plans.length,job.rings.length)
  const valid = []
  plans.forEach((plan,index) => {
    if (!plan) return
    const {holes,skip} = job.rings[index]
    const {moves,start,p,q} = plan
    assert.ok(Number.isInteger(start) && start>=0 && start<holes && !skip.includes(start))
    assert.equal(moves.length,job.marks)
    let pos = start
    for (const step of moves) {
      assert.ok(Number.isSafeInteger(step) && step>0)
      pos += step
      assert.ok(!skip.includes(pos%holes))
    }
    assert.equal(pos-start,job.ratio*holes)
    assert.deepEqual(metrics(moves,pos-start),{p,q})
    valid.push({index,holes,...plan})
  })
  return valid.sort(compare)
}
function paired(group,job,order) {
  const outputs = {}, ms = {}
  for (const [name,run] of order) {
    const start = performance.now()
    outputs[name] = run(job)
    ms[name] = performance.now()-start
  }
  const {results,selected} = outputs.exact
  assert.equal(results.length, job.rings.length)
  const free = audit(job,results.map(r=>r.free))
  const limited = audit(job,results.map(r=>r.limited))
  const rounded = audit(job,outputs.rounded)
  const fixed = audit(job,outputs.fixed)
  const first = audit(job,outputs.first)
  const fits = plan => plan.q*turn <= job.positionLimit*job.marks*job.ratio*plan.holes
  assert.ok(limited.every(fits))
  assert.equal(selected, limited[0]?.index ?? null)
  for (const [i,ring] of job.rings.entries()) {
    const possible = (ring.holes-ring.skip.length)*job.ratio >= job.marks
    assert.equal(Boolean(results[i].free),possible)
    assert.equal(Boolean(outputs.rounded[i]),possible)
    assert.equal(Boolean(outputs.first[i]),possible)
    const best = free.find(p=>p.index===i)
    if (!possible) {
      assert.equal(results[i].limited,null)
      continue
    }
    const bounded = limited.find(p=>p.index===i)
    const base = rounded.find(p=>p.index===i)
    assert.ok(compare(best,base)<=0)
    assert.equal(Boolean(outputs.fixed[i]), best.p===0)
    if (fits(best)) assert.deepEqual(bounded,best)
    if (fits(base)) assert.ok(bounded && compare(bounded,base)<=0)
    if (bounded) assert.ok(compare(best,bounded)<=0)
  }
  const best = free[0], baseline = rounded[0]
  if (!best) {
    assert.equal(group,'tooFew')
    return {group,job,impossible:true,ms}
  }
  assert.ok(compare(baseline,first[0])<=0)
  const pitchWin = delta(best,baseline,'p') < 0
  const position = delta(best,baseline,'q')
  return {group,job,best,baseline,constantClosed:fixed.length>0,
    nonIntegral:job.rings.every(r=>job.ratio*r.holes%job.marks!==0),
    pitchWin,positionWinAtTie:!pitchWin && position<0,
    tied:!pitchWin && position===0,positionTrade:pitchWin && position>0,
    startSearchHelped:delta(baseline,first[0],'p')<0 ||
      (delta(baseline,first[0],'p')===0 && delta(baseline,first[0],'q')<0),
    capPass:!!limited.length,freePass:free.some(fits),
    rescued:!!limited.length && !free.some(fits),bounded:limited[0]??null,ms}
}
const methods = Object.entries({fixed:constant,rounded:cumulative,first:j=>cumulative(j,true),exact:solve})
function orders(items) {
  return !items.length ? [[]] : items.flatMap(item =>
    orders(items.filter(x => x!==item)).map(tail => [item,...tail]))
}
const runs = orders(methods)
const cases = []
for (let i = 0; i < 96; i++) for (const group of groups)
  cases.push([group,generate(group),runs[i%runs.length]])
for (const row of cases.slice(0,28)) paired(...row)
const rows = cases.map(row => paired(...row))
function summarize(subset) {
  const ok = subset.filter(r=>!r.impossible)
  const count = key => ok.filter(r=>r[key]).length
  const keys = ['constantClosed','nonIntegral','pitchWin','positionWinAtTie','tied',
    'positionTrade','startSearchHelped','capPass','freePass','rescued']
  assert.equal(count('pitchWin')+count('positionWinAtTie')+count('tied'),ok.length)
  return {cases:subset.length,feasible:ok.length,impossible:subset.length-ok.length,
    ...Object.fromEntries(keys.map(key=>[key,count(key)]))}
}
function times(method) {
  const ms = rows.map(row=>row.ms[method]).sort((a,b)=>a-b)
  const pct = q => +ms[Math.ceil(q*ms.length)-1].toFixed(5)
  return {p50:pct(.5),p95:pct(.95),max:pct(1)}
}
const ms = Object.fromEntries(methods.map(([key])=>[key,times(key)]))
const job = {ratio:61,marks:120,pitchLimit:turn,positionLimit:1100,
  rings:[49,51,53,55,57,59].map(holes=>({holes,skip:[0,1,2,3,4]}))}
const start = performance.now()
const stress = solve(job)
ms.stress = +(performance.now()-start).toFixed(5)
const winner = audit(job,stress.results.map(r=>r.free))[0]
assert.ok(winner)
assert.equal(stress.selected,winner.index)
assert.ok(winner.q*turn<=job.positionLimit*job.marks*job.ratio*winner.holes)
const rssKiB = process.resourceUsage().maxRSS
function witness(match) {
  const found = rows.find(match)
  if (!found) return null
  const {ms,...stable} = found
  return stable
}
console.log(JSON.stringify({
  seed,groups,warmups:28,
  design:'96 synthetic jobs per group. All 24 method orders run four times within each group. Single thread, no time cutoffs. Same inputs for all methods.',
  scope:'Free angles compared across rings using p and q divided by hole count. Only the exact planner additionally optimises with the position limit. Its time includes both tasks. Timing excludes audits. Peak RSS covers this process.',
  measures:'Wins and ties compare with nearest cumulative landing. positionTrade counts pitch wins with worse peak position. startSearchHelped compares cumulative rounding with just its first usable start per ring. rescued counts jobs solved with the position cap where no free per-ring winner qualified.',
  all:summarize(rows),byGroup:Object.fromEntries(groups.map(g=>[g,summarize(rows.filter(r=>r.group===g))])),
  examples:{pitch:witness(r=>r.pitchWin),trade:witness(r=>r.positionTrade),
    tie:witness(r=>r.tied&&!r.constantClosed),rescue:witness(r=>r.rescued),
    blockedConstant:witness(r=>!r.impossible&&!r.nonIntegral&&!r.constantClosed),
    impossible:witness(r=>r.impossible)},
  stress:{job,winner},ms,rssKiB
},null,2))
if (ms.stress>=5000 || rssKiB>=384*1024) process.exitCode=1
