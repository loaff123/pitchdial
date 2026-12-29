import {solve,validate,TURN} from './core.mjs'
export function parse(text){
  if(text.length>1048576)throw Error('size')
  const obj=JSON.parse(text)
  // Only plain integer literals and unescaped field names are accepted.
  if(text.replace(/[ \t\n\r]+/g,'')!==JSON.stringify(obj)||text.includes('\\'))throw Error('JSON')
  return validate(obj)
}
function integer(text){
  if(!/^\d{1,7}$/.test(text.trim()))throw Error('number')
  return Number(text)
}
export function edit(ratio,marks,pitchLimit,positionLimit,spec){
  const rings=spec.trim().split(/\r?\n/).map(row=>{
    const [h,...rest]=row.split(':')
    if(rest.length>1)throw Error('rings')
    return {holes:integer(h),skip:rest.length?rest[0].split(',').map(integer):[]}
  })
  return validate({ratio:integer(ratio),marks:integer(marks),rings,
    pitchLimit:integer(pitchLimit),positionLimit:integer(positionLimit)})
}
export function seconds(job,index,ticks){
  return TURN*ticks/(job.marks*job.ratio*job.rings[index].holes)
}
export function passes(job,i,plan){
  const d=job.marks*job.ratio*job.rings[i].holes
  return !!plan&&plan.p*TURN<=d*job.pitchLimit&&plan.q*TURN<=d*job.positionLimit
}
// Reconstruct the physical forward stops without relying on DP labels.
export function sheet(job,index,plan){
  const {ratio,marks}=job,{holes,skip}=job.rings[index],total=ratio*holes
  const {start,moves}=plan
  if(!Number.isInteger(start)||start<0||start>=holes||skip.includes(start)||moves.length!==marks)throw Error('start')
  let x=0,p=0,q=0
  const rows=[]
  for(const [i,move] of moves.entries()){
    if(!Number.isInteger(move)||move<1||move>total)throw Error('move')
    const from=(start+x)%holes
    x+=move
    const to=(start+x)%holes
    if(skip.includes(to))throw Error('excluded')
    const pitch=move*marks-total,position=x*marks-(i+1)*total
    p=Math.max(p,Math.abs(pitch))
    q=Math.max(q,Math.abs(position))
    rows.push({step:i+1,from,to,turns:Math.floor(move/holes),spaces:move%holes,
      cumulative:x,pitch,position})
  }
  if(x!==total)throw Error('closure')
  if(plan.p!==p||plan.q!==q)throw Error('peaks')
  return rows
}
export function report(input){
  const out=solve(input)
  const {job,selected:i,results}=out
  const rows=i===null?[]:sheet(job,i,results[i].limited)
  if(i!==null&&!passes(job,i,results[i].limited))throw Error('tolerance')
  return {...out,rows}
}
export function csv({job,selected:i,rows}){
  if(i===null)throw Error('No plan within limits')
  const header=['ratio','circle','marks','pitch_limit_arcsec','position_limit_arcsec','step','action',
    'from_hole','to_hole','whole_turns','extra_spaces','cumulative_spaces','pitch_arcsec','position_arcsec']
  const fixed=x=>seconds(job,i,x).toFixed(4)
  const list=rows.map(r=>[job.ratio,job.rings[i].holes,job.marks,job.pitchLimit,job.positionLimit,
    r.step,r.step===job.marks?'return':'mark',r.from,r.to,r.turns,r.spaces,r.cumulative,fixed(r.pitch),fixed(r.position)])
  return [header,...list].map(row=>row.join(',')).join('\r\n')+'\r\n'
}
