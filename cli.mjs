import {readFileSync,statSync} from 'node:fs'
import {isDeepStrictEqual} from 'node:util'
import {report,csv,parse,seconds} from './formats.mjs'
import sample from './examples/rosette.json' with {type:'json'}
function read(path){
  const stat=statSync(path)
  if(!stat.isFile()||stat.size>1048576)throw Error('Invalid file or too large')
  return new TextDecoder('utf8',{fatal:true}).decode(readFileSync(path))
}
try{
  const [cmd,...args]=process.argv.slice(2)
  if(!(cmd==='demo'&&!args.length||cmd==='verify'&&args.length===2||
    ['plan','csv'].includes(cmd)&&args.length===1))
    throw Error('demo | plan job.json | csv job.json | verify job.json report.json')
  const r=report(cmd==='demo'?sample:parse(read(args[0])))
  if(cmd==='demo'){
    const {job,selected:i,results,rows}=r
    const {start,p,q}=results[i].limited
    console.log('Marks',job.marks,'Circle',job.rings[i].holes,'Start',start)
    console.log('Peak pitch / position (arcsec)',...[p,q].map(v=>seconds(job,i,v).toFixed(4)))
    console.log('First moves',results[i].limited.moves.slice(0,5).join(','))
    console.log('Return to',rows.at(-1).to,'after',rows.at(-1).cumulative,'spaces')
  }else if(cmd==='csv')process.stdout.write(csv(r))
  else if(cmd==='plan')console.log(JSON.stringify(r))
  else {
    const text=read(args[1]),saved=JSON.parse(text)
    if(text.trim()!==JSON.stringify(saved)||!isDeepStrictEqual(r,saved))throw Error('Report mismatch')
    console.log('Verified')
  }
}catch(err){
  console.error(err instanceof SyntaxError?'Invalid JSON':err.code?'Cannot read file':err.message)
  process.exitCode=1
}
