import {report,seconds,edit,parse,csv,passes} from './formats.mjs'
const $=id=>document.getElementById(id), put=(id,value)=>$(id).textContent=value
let zh=false,sample,data,step=1,isSample=false
const tr=(en,cn)=>zh?cn:en
function el(parent,name,text){
  const node=document.createElement(name)
  if(text!==undefined)node.textContent=text
  parent.append(node)
  return node
}
function svg(parent,tag,attrs,text){
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag)
  for(const [key,v] of Object.entries(attrs))node.setAttribute(key,v)
  if(text!==undefined)node.textContent=text
  parent.append(node)
}
function dial(ring,r){
  const {holes:h,skip}=ring,d=$('dial')
  d.replaceChildren()
  d.setAttribute('aria-label',$('landing').textContent)
  const point=(i,radius)=>{
    const a=2*Math.PI*i/h
    return [Math.sin(a)*radius,-Math.cos(a)*radius]
  }
  const label=(x,y,name,cls='minor')=>svg(d,'text',{x,y,class:cls},name)
  for(const radius of [94,112,136])svg(d,'circle',{r:radius,fill:'none',stroke:'#466583'})
  for(let i=0;i<h;i++){
    const [cx,cy]=point(i,112),[x,y]=point(i,148)
    const off=skip.includes(i),start=i===r.from,end=i===r.to
    if(i%Math.ceil(h/12)===0)label(x,y,i)
    const [x1,y1]=point(i,124),[x2,y2]=point(i,133)
    svg(d,'line',{x1,y1,x2,y2,stroke:'#839fb6'})
    if(off)svg(d,'path',{d:'M-4 -4L4 4M-4 4L4 -4',transform:'translate('+cx+' '+cy+')',stroke:'#ffbd7f','stroke-width':2.5})
    else{
      if(start)svg(d,'circle',{cx,cy,r:8,fill:'#fff'})
      if(end)svg(d,'rect',{x:cx-5,y:cy-5,width:10,height:10,transform:'rotate(45 '+cx+' '+cy+')',fill:'#66e2cf',stroke:'#122d45'})
      if(!start&&!end)svg(d,'circle',{cx,cy,r:Math.min(6,245/h),fill:'#809fba',stroke:'#122d45'})
    }
  }
  if(r.spaces){
    const path='M'+point(r.from,94).join(' ')+' A94 94 0 '+Number(2*r.spaces>h)+' 1 '+point(r.to,94).join(' ')
    svg(d,'path',{d:path,stroke:'#66e2cf','stroke-width':4,fill:'none'})
    svg(d,'path',{d:'M0 -94 L-10 -100 L-10 -88Z',transform:'rotate('+r.to*360/h+')',fill:'#66e2cf'})
  }
  label(0,-34,tr('HOLE','孔号'))
  label(0,0,r.from+' → '+r.to,'big')
  label(0,35,tr('FORWARD','正向'))
}
function fmt(i,x,signed=false){
  const angle=seconds(data.job,i,x)
  const close=!Number.isInteger(angle)&&Math.abs(angle-Math.round(angle))<=0.005
  return (signed&&x>0?'+':'')+angle.toFixed(close?6:2)+'″'
}
function jump(n,focus=false){
  step=n
  const {job,selected:i,rows}=data,r=rows[n-1]
  $('move').value=n
  put('step',tr('Move ','第 ')+n+' / '+job.marks+tr('',' 步'))
  put('action',n===job.marks?tr('Return only','只回起点'):tr('Mark','划线'))
  put('turns',r.turns)
  put('spaces',r.spaces)
  put('landing',tr('Hole ','孔号 ')+r.from+' → '+r.to+tr(' · Forward',' · 正向'))
  put('hint',n===job.marks?tr('Back at the first mark. Do not mark it twice.','回到第一条线，不再划线。'):
    tr('Count spaces after the starting hole. The arc shows extra spaces only.','从起孔之后开始数孔距。弧线仅示额外孔距。'))
  $('back').disabled=n===1
  put('serve',n===job.marks?tr('Start over','重新开始'):tr('Next move →','下一步 →'))
  dial(job.rings[i],r)
  put('signed',tr('Move ','第 ')+n+tr('',' 步')+'   ·   '+fmt(i,r.position,true))
  const chart=$('chart'),width=1000/job.marks,peak=data.results[i].limited.q||1
  chart.replaceChildren()
  svg(chart,'line',{x1:0,x2:1000,y1:47,y2:47,stroke:'#6e8395'})
  for(const row of rows){
    const height=Math.max(2,43*Math.abs(row.position)/peak)
    const current=row.step===n
    svg(chart,'rect',{x:(row.step-1)*width+width*.09,y:row.position===0?46:row.position>0?47-height:47,width:width*.82,height,
      fill:current?'#b45010':'#28649d'})
    $('rows').children[row.step-1].classList.toggle('active',current)
  }
  if(focus)$('move').focus()
}
function draw(){
  const {job,selected:i,results,rows}=data
  put('tag',isSample?tr('Rosette · Example','花盘 · 样例'):tr('Custom layout','自定义布局'))
  const chosen=i===null?null:results[i].limited
  const exact=chosen&&chosen.p===0
  $('state').className=!chosen?'fail':exact?'':'approx'
  put('state',!chosen?tr('No passing circle','无达标孔圈'):exact?tr('Exact indexing','精确分度'):tr('Approximate · Within limits','近似分度 · 符合上限'))
  put('job',job.ratio+':1   ·   '+job.marks+tr(' marks',' 等分'))
  put('ideal',tr('Ideal pitch ','理想间距 ')+(360/job.marks).toFixed(5)+'°')
  put('limits',tr('Pitch limit ','间距上限 ')+job.pitchLimit+'″   /   '+tr('Position limit ','位置上限 ')+job.positionLimit+'″')
  $('results').replaceChildren()
  results.forEach(({free,limited},k)=>{
    const row=el($('results'),'tr'),ring=job.rings[k]
    if(k===i)row.className='chosen'
    const pair=p=>p?fmt(k,p.p)+' / '+fmt(k,p.q):'—'
    const reason=k===i?tr('Selected','已选'):!free?tr('Too few stops','落点不足'):!limited?tr('Position fails','位置超限'):
      passes(job,k,limited)?tr('Pass','达标'):tr('Pitch fails','间距超限')
    for(const v of [ring.holes,ring.skip.join(', ')||'—',pair(free),pair(limited),reason])el(row,'td',v)
  })
  $('rows').replaceChildren()
  $('schedule').hidden=$('active').hidden=$('csv').disabled=!chosen
  $('empty').hidden=!!chosen
  const warning=tr('No circle meets both limits. Check excluded holes and available circles.','没有孔圈满足两项上限，请检查排除孔和孔圈清单。')
  put('empty',warning)
  if(!chosen){put('instructions',tr('No crank sheet available.','无可用步骤表。'));return}
  const ring=job.rings[i]
  put('circle',ring.holes+tr(' holes',' 孔圈'))
  put('start',tr('Start at ','起孔 ')+chosen.start)
  put('pitch',fmt(i,chosen.p))
  put('position',fmt(i,chosen.q))
  put('pcap',tr('Limit ','上限 ')+job.pitchLimit+'″')
  put('qcap',tr('Limit ','上限 ')+job.positionLimit+'″')
  put('instructions',ring.holes+tr(' holes · ',' 孔圈 · ')+tr('Mark the start at hole ','先在起孔 ')+chosen.start+tr('. Move forward. The final row closes the loop without another mark.',' 划线。正向移动，末行只闭合，不再划线。'))
  for(const r of rows){
    const row=el($('rows'),'tr')
    const button=el(el(row,'td'),'button',r.step===job.marks?r.step+' ↺':r.step)
    button.onclick=()=>jump(r.step,true)
    button.ariaLabel=tr('Inspect move ','查看步骤 ')+r.step
    for(const v of [r.from,r.turns,r.spaces,r.to,fmt(i,r.pitch,true),fmt(i,r.position,true)])el(row,'td',v)
  }
  $('move').max=job.marks
  jump(step)
}
function language(){
  document.documentElement.lang=tr('en','zh-CN')
  for(const node of document.querySelectorAll('[data-t]'))node.textContent=tr(...node.dataset.t.split('|'))
  document.title='PitchDial · '+document.querySelector('h1').textContent
  put('lang',tr('简体中文','English'))
  if(data)draw()
  else put('error',tr('Example unavailable. Enter a setup.','样例不可用，请输入参数。'))
}
function load(job){
  data=report(job)
  isSample=sample===job
  put('error','')
  $('work').hidden=false
  step=1
  draw()
}
$('back').onclick=()=>jump(step-1)
$('serve').onclick=()=>jump(step===data.job.marks?1:step+1)
$('move').oninput=e=>jump(+e.target.value)
$('help').onclick=()=>$('guide').showModal()
$('close').onclick=()=>$('guide').close()
$('lang').onclick=()=>{zh=!zh;language()}
$('reset').onclick=()=>load(sample)
$('edit').onclick=()=>{
  const j=data?.job
  $('ratio').value=j?.ratio??40
  $('marks').value=j?.marks??7
  $('p').value=j?.pitchLimit??0
  $('q').value=j?.positionLimit??0
  $('rings').value=j?.rings.map(r=>r.holes+(r.skip.length?':'+r.skip.join(','):'')).join('\n')??'21'
  put('invalid','')
  $('editor').showModal()
}
$('cancel').onclick=()=>$('editor').close()
$('form').onsubmit=e=>{
  e.preventDefault()
  try{
    load(edit(...['ratio','marks','p','q','rings'].map(id=>$(id).value)))
    $('editor').close()
  }catch(err){
    const messages={
      skip:['Check excluded hole numbers and order.','请检查排除孔的编号和顺序。'],
      holes:['Check circle sizes and order.','请检查孔数和顺序。'],
      rings:['Use up to six circles.','最多六个孔圈。'],
      ratio:['Check ratio.','请检查传动比。'],marks:['Check mark count.','请检查等分数。'],
      limits:['Check error limits.','请检查误差上限。'],number:['Use whole numbers.','请填写整数。']
    }
    put('invalid',tr(...(messages[err.message]??['Cannot calculate.','无法计算。'])))
  }
}
for(const id of ['csv','report','input'])$(id).onclick=()=>{
  const a=document.createElement('a'),isCSV=id==='csv'
  const body=isCSV?csv(data):JSON.stringify(id==='input'?data.job:data)+'\n'
  a.href=URL.createObjectURL(new Blob([body],{type:isCSV?'text/csv':'application/json'}))
  a.download='pitchdial-'+data.job.marks+'-'+id+(isCSV?'.csv':'.json')
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
try{
  const raw=await fetch('./examples/rosette.json')
  if(!raw.ok)throw Error('example')
  sample=parse(await raw.text())
  load(sample)
  $('reset').disabled=false
}catch{sample=null}
$('edit').disabled=false
language()
