import fs from 'node:fs'
import assert from 'node:assert/strict'
import vm from 'node:vm'
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8')
const saved=n=>JSON.parse(read('evidence/'+n+'.json'))
const metrics=JSON.parse(read('results/metrics.json'))
const page=read('CoSens-Demo.html')
assert(!/https?:|fetch\(|localStorage|[\da-f]{20,}|[\w-]{40,}/i.test(page))
const source=page.match(/<script>([\s\S]+)<\/script>/)[1]
const ids={},events={},nav=Array.from({length:5},()=>({setAttribute(k,v){this[k]=v}}))
for(const [,id] of page.matchAll(/\bid="([\w-]+)"/g)){
  ids[id]={open:false,showModal(){this.open=true},close(){this.open=false}}
}
const document={getElementById:id=>ids[id],addEventListener:(type,handler)=>events[type]=handler,querySelectorAll:()=>nav}
const code=vm.createContext({document,window:{scrollTo(){}}})
const run=s=>vm.runInContext(s,code)
run(source)
const val=s=>JSON.parse(run('JSON.stringify('+s+')'))
const press=key=>events.keydown({key,preventDefault(){}})
const click=(dataset,id)=>events.click({target:{closest:()=>({dataset,id})}})
const body=()=>ids.stage.innerHTML
const stripped=s=>s.replace(/<[^>]*>/g,'')
let all=0
for(let i=0;i<5;i++){
  press(String(i+1))
  assert.equal(nav[i]['aria-pressed'],'true')
  assert.equal(run('scene'),i)
  assert.equal(ids.title.textContent,run('views[scene].headline'))
  console.log(i,stripped(ids.score.innerHTML),ids.title.textContent)
  click({},'about')
  const p=run('position')
  press('ArrowRight')
  assert.equal(p,run('position'))
  click({},'close')
  press('ArrowRight')
  assert.equal(run('position'),(p+1)%run('views[scene].count'))
  press('ArrowLeft')
  assert.equal(run('position'),p)
  for(let j=0;j<run('views[scene].count');j++){
    click({pick:j})
    assert.equal(run('position'),j)
    assert(!/NaN|null|undefined/.test(body()))
    all++
    if(i===0){
      for(let m=0;m<2;m++){
        for(const row of saved('direction').observations.filter(x=>x.round===j+1&&x.q.endsWith('2')===Boolean(m))){
          assert(body().includes(row.question.replace(saved('direction').batch+' ','')))
          const clock=new Date(Date.parse(row.time)+8*3600e3).toISOString().slice(11,19)
          assert(body().includes(clock))
        }
        assert.equal((body().match(/方向相反/g)||[]).length,1)
        assert.equal((body().match(/目标记录/g)||[]).length,2)
        press('v')
      }
    }else if(i<3){
      const g=metrics['M'+(i+1)],t=g.tests[j]
      assert(body().includes(t.question.replace(saved('scope').batch+' ','')))
      assert.deepEqual(val('queries.'+t.q+'.slice(-2)'),t.actual)
      assert.deepEqual(val('queries.'+t.q+'[1]'),t.ranked)
      for(const ev of saved('scope').observations.find(x=>x.q===t.q).hits.slice(0,2))assert(stripped(body()).includes(ev.text))
      assert(body().includes(g.hits+'/'+g.n))
      if(t.actual[1]) assert(stripped(body()).includes('引用第 '+t.actual[1]+' 条'+t.actual[0]))
      else assert(body().includes('UNKNOWN'))
    }else if(i===3){
      for(const method of ['row','net']){
        const n=metrics.R1[method].rows[j].actual.split(',').at(-1)
        assert(body().includes('<code>'+n+'</code>件'))
      }
      assert.equal(body().includes('拦截'),j===1)
      press('V')
      assert.equal(run('position'),1-j)
    }else{
      for(const group of Object.values(metrics.R2)){
        const rec=group.pairs[j]
        assert.deepEqual(val('batches['+j+']'),[rec.id,rec.gold])
        assert.deepEqual(rec.gold,rec.A)
        assert.deepEqual(rec.gold,rec.B)
      }
      assert.equal((body().match(/8\/8/g)||[]).length,4)
    }
  }
}
console.log(all+' views checked, plus alternate M1 readings and 5 dialogs.')
