import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {solve,TURN} from './core.mjs'
import {report,csv,seconds,edit,parse,sheet} from './formats.mjs'
import sample from './examples/rosette.json' with {type:'json'}
const ring=(holes,skip=[])=>({holes,skip})
const job=(ratio,marks,...rings)=>({ratio,marks,rings,pitchLimit:TURN,positionLimit:TURN})
const read=file=>readFileSync(new URL(file,import.meta.url),'utf8')
test('40 to 1 head, 7 flutes, 21 holes',()=>{
  const r=report({...job(40,7,ring(21)),pitchLimit:0,positionLimit:0})
  assert.equal(r.rows.length,7)
  for(const row of r.rows)assert.deepEqual([row.turns,row.spaces,row.pitch,row.position],[5,15,0,0])
  assert.deepEqual(r.rows.map(r=>r.to),[15,9,3,18,12,6,0])
})
test('sample optimum respects both limits and moves 1960 spaces',()=>{
  const {selected,rows,results}=report(sample)
  assert.equal(selected,2)
  assert.deepEqual(results.map(r=>[r.free.p,r.free.q,r.limited?.p,r.limited?.q]),
    [[43,23,43,23],[28,49,undefined,undefined],[33,63,61,53]])
  assert.equal(rows[0].from,17)
  assert.equal(rows.at(-1).to,17)
  assert.equal(rows.at(-1).cumulative,1960)
  assert.ok(rows.every(r=>![5,13,14,20].includes(r.to)))
  assert.equal(solve({...sample,positionLimit:900}).selected,1)
})
test('binding limit can require a different optimum on the same circle',()=>{
  const j={...job(1,5,ring(13,[0,1,2,5])),positionLimit:80000,pitchLimit:160000}
  const {free,limited}=solve(j).results[0]
  assert.deepEqual(free,{p:7,q:6,start:8,moves:[2,2,4,3,2]})
  assert.deepEqual(limited,{p:8,q:4,start:10,moves:[2,4,1,3,3]})
  assert.equal(solve({...j,pitchLimit:159507}).selected,null)
})
test('acceptance uses integer inequalities, never rounded display angles',()=>{
  const j=job(40,79,ring(17))
  const r=solve({...j,pitchLimit:1158})
  assert.equal(seconds(j,0,r.results[0].free.p).toFixed(2),'1158.00')
  assert.equal(r.selected,null)
  assert.equal(solve({...j,pitchLimit:1159}).selected,0)
  const equal={...job(1,2,ring(3)),positionLimit:216000,pitchLimit:216000}
  assert.equal(solve(equal).selected,0)
  assert.equal(solve({...equal,positionLimit:215999}).selected,null)
})
test('constant stride can be blocked despite exact divisibility',()=>{
  const r=solve(job(1,4,ring(8,[0,1])))
  assert.ok(r.results[0].free.p>0)
})
test('no stops, no export',()=>{
  const r=report(job(1,3,ring(4,[1,2])))
  assert.deepEqual(r.results,[{free:null,limited:null}])
  assert.deepEqual(r.rows,[])
  assert.throws(()=>csv(r),/No plan/)
})
test('smallest ring, origin and lexicographic sequence resolve ties',()=>{
  const r=solve(job(1,2,ring(3)))
  assert.deepEqual(r.results[0].free,{start:0,moves:[1,2],p:1,q:1})
  assert.equal(solve(job(40,8,ring(15),ring(49))).selected,0)
})
test('whole turns return to the same detent',()=>{
  const r=report(job(100,2,ring(60,[0,1,2,3,4])))
  assert.ok(r.rows.every(r=>r.turns===50&&r.spaces===0&&r.from===5&&r.to===5))
})
test('a wrong physical landing or turn count fails replay',()=>{
  const j=job(1,3,ring(6,[1]))
  const plan=solve(j).results[0].free
  assert.throws(()=>sheet(j,0,{...plan,moves:[1,3,2]}),/excluded/)
  assert.throws(()=>sheet(j,0,{...plan,moves:[2,2,1]}),/closure/)
  assert.throws(()=>sheet(j,0,{...plan,p:1}),/peaks/)
})
test('no input or output aliasing across runs',()=>{
  const j=structuredClone(sample)
  const r=solve(j)
  j.rings[0].skip.push(2)
  r.results[0].limited.moves.fill(0)
  assert.deepEqual(r.job,sample)
  assert.deepEqual(r.results[0].free,solve(sample).results[0].limited)
})
test('strict integer and ring contract',()=>{
  for(const patch of [{ratio:0},{marks:121},{marks:2.1},{ratio:101},{positionLimit:-1},{pitchLimit:TURN+1},
    {rings:[]},{rings:[ring(1)]},{rings:[ring(61)]},{rings:[ring(3,[1,1])]},
    {rings:[ring(2,[0,1])]},{rings:[ring(4,[4])]},{rings:[ring(6),ring(5)]},
    {rings:[ring(8,[0,1,2,3,4,5])]},{rings:[ring(8,[1,0])]},{extra:true}])
    assert.throws(()=>solve({...sample,...patch}))
})
test('reject ambiguous JSON and invalid editor input',()=>{
  assert.deepEqual(edit('40','47','900','750','33\n43:3,4\n49:5,13,14,20'),sample)
  const text=JSON.stringify(sample)
  for(const t of ['"ratio":40,','"ratio":4e1,','"marks":47.0,'])
    assert.throws(()=>parse('{'+t+text.slice(1)))
  assert.throws(()=>parse(text.replace('40','4e1')))
  assert.throws(()=>edit('40','7','0','0','21:1,,2'))
})
test('CLI downloads, report acceptance and closed but damaged negative control',()=>{
  const cli=(cmd,...args)=>spawnSync(process.execPath,['cli.mjs',cmd,'examples/rosette.json',...args],
    {encoding:'utf8',cwd:new URL('.',import.meta.url)})
  assert.equal(cli('plan').stdout,read('evidence/plan.json'))
  assert.equal(cli('verify','evidence/plan.json').status,0)
  const damaged=JSON.parse(read('evidence/damaged.json'))
  assert.equal(damaged.rows.reduce((s,r)=>s+r.turns*49+r.spaces,0),1960)
  const bad=cli('verify','evidence/damaged.json')
  assert.equal(bad.status,1)
  assert.match(bad.stderr,/mismatch/)
  const rows=cli('csv').stdout.trim().split('\r\n')
  assert.equal(rows.length,48)
  assert.equal(rows.filter(row=>row.includes(',mark,')).length,46)
  assert.match(rows.at(-1),/,return,/)
})
