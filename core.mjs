// Positions are unwrapped crank spaces. All optimisation comparisons use integers.
export const TURN=1296000
const inRange=(x,l,h)=>Number.isInteger(x)&&l<=x&&x<=h
function fields(obj,keys){
  if(!obj||typeof obj!=='object'||Array.isArray(obj)||Object.keys(obj).length!==keys.length||
     !keys.every(k=>Object.hasOwn(obj,k)))throw Error('fields')
}
export function validate(job){
  fields(job,['ratio','marks','rings','pitchLimit','positionLimit'])
  if(!inRange(job.ratio,1,100))throw Error('ratio')
  if(!inRange(job.marks,2,120))throw Error('marks')
  if(![job.pitchLimit,job.positionLimit].every(x=>inRange(x,0,TURN)))throw Error('limits')
  if(!Array.isArray(job.rings)||!inRange(job.rings.length,1,6))throw Error('rings')
  let prev=1
  for(const ring of job.rings){
    fields(ring,['holes','skip'])
    const {holes,skip}=ring
    if(!inRange(holes,prev+1,60))throw Error('holes')
    prev=holes
    if(!Array.isArray(skip)||skip.length>Math.min(5,holes-1))throw Error('skip')
    let last=-1
    for(const s of skip){
      if(!inRange(s,last+1,holes-1))throw Error('skip')
      last=s
    }
  }
  return job
}

function optimise({ratio,marks:n,positionLimit}, {holes:h,skip}){
  const total=h*ratio, cap=Math.floor(positionLimit*n*total/TURN)
  if((h-skip.length)*ratio<n)return {free:null,limited:null}
  const ok=new Uint8Array(total+h).fill(1)
  for(const hole of skip)for(let x=hole;x<ok.length;x+=h)ok[x]=0
  const starts=Array.from({length:h},(_,s)=>s).filter(s=>ok[s])
  // Without a pitch bound, the earliest legal landing leaves the largest
  // possible suffix. This screens out impossible position limits.
  function possible(s){
    let x=0
    for(let i=1;i<n;i++){
      x=Math.max(x+1,Math.ceil((i*total-cap)/n))
      while(x<total&&!ok[s+x])x++
      if(x>=total||x*n>i*total+cap)return false
    }
    return true
  }
  const inf=1e9
  const a=new Int32Array(total+1),b=new Int32Array(total+1),deque=new Int32Array(total+1)
  // For a pitch threshold p, minimise peak position error from (i,x)
  // to the compulsory return. A monotone queue finds the cheapest child
  // in the allowed step window. Clip both ends using remaining distance.
  function suffix(s,p,limit,record){
    const lo=Math.max(1,Math.ceil((total-p)/n)), hi=Math.floor((total+p)/n)
    let next=a,cur=b,L=total,R=total
    next[total]=0
    if(record)record[n]={L,cost:Int32Array.of(0)}
    for(let i=n-1;i>=0;i--){
      const l=Math.max(i*lo,total-(n-i)*hi,Math.ceil((i*total-limit)/n))
      const r=Math.min(i*hi,total-(n-i)*lo,Math.floor((i*total+limit)/n))
      let front=0,back=0,k=L,any=false
      for(let x=l;x<=r;x++){
        while(k<=R&&k<=x+hi){
          if(next[k]!==inf){
            while(back>front&&next[deque[back-1]]>=next[k])back--
            deque[back++]=k
          }
          k++
        }
        while(front<back&&deque[front]<x+lo)front++
        if(front===back||!ok[s+x])cur[x]=inf
        else{
          any=true
          cur[x]=Math.max(Math.abs(n*x-i*total),next[deque[front]])
        }
      }
      if(!any)return inf
      if(record)record[i]={L:l,cost:cur.slice(l,r+1)}
      const tmp=cur
      cur=next
      next=tmp
      L=l
      R=r
    }
    return next[0]
  }
  function best(p,allowed,limit){
    let found=null
    for(const start of allowed){
      const q=suffix(start,p,limit)
      if(q<=limit){
        found={p,q,start}
        if(!q)break
        limit=q-1
      }
    }
    return found
  }
  function trace({p,q,start}){
    const history=[],moves=[]
    suffix(start,p,q,history)
    let x=0
    for(let i=1;i<=n;i++){
      const {L,cost}=history[i]
      // Earliest feasible child, including ties masked by a past peak.
      let y=Math.max(L,x+1,x+Math.ceil((total-p)/n))
      while(y<L+cost.length&&cost[y-L]>q)y++
      if(y>=L+cost.length||Math.abs(n*(y-x)-total)>p)throw Error('path')
      moves.push(y-x)
      x=y
    }
    return {start,moves,p,q}
  }
  // In a closed loop the mean is total/n. A non-integral mean requires
  // both a step at most floor(mean) and one at least ceil(mean).
  const rem=total%n, lower=rem?Math.max(rem,n-rem):0
  function search(allowed,limit,first){
    let left=first-1,right=first,answer=best(first,allowed,limit)
    for(let jump=n;!answer;jump*=2){
      left=right
      right=Math.min(n*total,right+jump)
      answer=best(right,allowed,limit)
      if(!answer&&right===n*total)throw Error('feasibility')
    }
    while(right-left>1){
      const mid=Math.floor((left+right)/2),trial=best(mid,allowed,limit)
      if(trial){right=mid;answer=trial}
      else left=mid
    }
    return trace(answer)
  }
  const free=search(starts,n*total,lower)
  if(free.q<=cap)return {free,limited:structuredClone(free)}
  const valid=starts.filter(possible)
  return {free,limited:valid.length?search(valid,cap,free.p+1):null}
}

export function solve(raw){
  const job=structuredClone(validate(raw))
  const {ratio,marks,rings,pitchLimit}=job
  const results=rings.map(r=>optimise(job,r))
  let selected=null
  results.forEach(({limited:v},i)=>{
    const h=rings[i].holes
    if(!v||v.p*TURN>pitchLimit*h*ratio*marks)return
    if(selected!==null){
      const w=results[selected].limited,k=rings[selected].holes
      if((v.p*k-w.p*h||v.q*k-w.q*h)>=0)return
    }
    selected=i
  })
  return {job,results,selected}
}
