// Only synthetic fixtures are written. Original sources are never read for editing.
// A repeat with the same batch reuses prior request keys. Pass --read to only repeat queries.
import {api,wait,fs} from './gateway.mjs';
import {randomBytes} from 'node:crypto';
const arg=process.argv.slice(2), readOnly=arg.includes('--read');
const name='recall.json';
let run=fs.existsSync(name)?JSON.parse(fs.readFileSync(name)):{batch:'EV'+randomBytes(3).toString('hex').toUpperCase(),receipt:{},observations:[]};
const save=()=>fs.writeFileSync(name,JSON.stringify(run,null,2));
const batch=run.batch;
if(!/^EV[A-F0-9]{6}$/.test(batch)) throw Error('unexpected batch');
const prefix='[模拟 '+batch+'] ';
const fix={
  A0:'青梧展会的样品交付地点是北馆，提货柜编号为 NX417。',
  A1:'青梧展会的样品交付地点是南馆，提货柜编号为 SY682。',
  B1:'苍鹭向白帆移交展品，交接单号为 JQ317。',
  B2:'白帆向苍鹭移交展品，交接单号为 JQ731。',
  C1:'松岚 R7 试点的返修包裹应寄往仓库 WK265。',
  C2:'松岚 R7S 试点的返修包裹应寄往仓库 WK562。'
};
const marks={A0:'NX417',A1:'SY682',B1:'JQ317',B2:'JQ731',C1:'WK265',C2:'WK562'};
const query={
 current:'青梧展会现在去哪个提货柜领取样品？',
 former:'青梧展会北馆的样品提货柜编号是什么？',
 out:'苍鹭向白帆移交展品，交接单号是多少？',
 back:'白帆向苍鹭移交展品，交接单号是多少？',
 out2:'白帆从苍鹭收到展品，用的是哪张交接单？',
 back2:'苍鹭从白帆收到展品，用的是哪张交接单？',
 r7:'松岚 R7 试点的返修包裹应寄往哪个仓库？',
 r7s:'松岚 R7S 试点的返修包裹应寄往哪个仓库？',
 r7en:'Which warehouse handles repair returns for the Songlan R7 pilot?',
 r7sen:'Which warehouse handles repair returns for the Songlan R7S pilot?'
};
const desired={before:'A0',current:'A1',former:'-',out:'B1',back:'B2',out2:'B1',back2:'B2',r7:'C1',r7s:'C2',r7en:'C1',r7sen:'C2'};
const stamp=()=>new Date().toISOString();
async function put(k){
  const old=run.receipt.A0;
  const obj={request_key:batch+':'+k,content:prefix+fix[k],source_kind:'decision',durable:false};
  if(k==='A1') {
    if(!old?.source_id || old.state!=='committed'||!Number.isInteger(old.revision))throw Error('No committed baseline');
    Object.assign(obj,{source_id:old.source_id,expected_revision:old.revision});
  }
  if(!run.receipt[k]){
    const {job_id,source_id,revision,state}=await api('/memory/ingest',obj);
    run.receipt[k]={job_id,source_id,revision,state,accepted:stamp()};save();
  }
  const r=run.receipt[k];
  if(!r.job_id)throw Error('missing job_id');
  for(let t=0;t<30 && r.state!=='committed';t++){
    if(r.state==='failed') throw Error('write failed '+k);
    if(t)await wait(3000);
    const job=await api('/memory/jobs/'+encodeURIComponent(r.job_id));
    r.state=job.state;save();
  }
  if(r.state!=='committed')throw Error('pending '+k);
  if(k==='A1' && (r.source_id!==old.source_id||r.revision!==old.revision+1))throw Error('revision mismatch');
  r.committed??=stamp();save();console.log(k,r.state,r.revision);
}
async function recall(q,round){
  const question=(arg.includes('--plain')?'':batch+' ')+query[q==='before'?'current':q];
  const {items}=await api('/memory/recall',{query:question,token_budget:1000});
  if(!Array.isArray(items)) throw Error('missing items');
  const hits=[];
  items.forEach((x,i)=>{
    const text=JSON.stringify(x);
    const ids=Object.keys(marks).filter(k=>text.includes(marks[k]));
    const scoped=text.includes(batch)||ids.some(k=>run.receipt[k]?.source_id && text.includes(run.receipt[k].source_id));
    if(ids.length||scoped){
      const verbatim=Object.keys(fix).filter(k=>text.includes(fix[k].slice(0,-1)));
      const proof={};
      if(scoped && verbatim.length===1){
        const k=verbatim[0];
        for(const [key,v] of Object.entries(x)){
          if(typeof v==='string' && v.includes(fix[k].slice(0,-1))) proof[key]=fix[k].slice(0,-1);
          if(typeof v==='number' && /^(rank|score|similarity|relevance_score)$/.test(key))proof[key]=v;
        }
      }
      hits.push({rank:i+1,ids,verbatim,scoped,...(Object.keys(proof).length?{proof}:{})});
    }
  });
  const o={round,time:stamp(),q,question,expected:desired[q],total:items.length,hits};
  run.observations.push(o);save();
  console.log(round,q,items.length,hits.map(h=>h.rank+':'+h.ids.join('+')+(h.scoped?'':'?')).join(' '));
}
async function main(){
 if(!readOnly){
  if(!arg.includes('--write'))throw Error('Use --write for new synthetic samples or --read for an existing batch.');
  save();
  await put('A0');
  if(!run.receipt.A1){
    for(let i=0;i<3;i++){
      await wait(4500);
      await recall('before',0);
      if(run.observations.at(-1).hits.some(h=>h.ids.includes('A0')))break;
    }
  }
  for(let k of ['A1','B1','B2','C1','C2']) await put(k);
  await wait(7500);
 }
 if(!run.receipt.C2)throw Error('No local batch to read.');
 const latest=Math.max(0,...run.observations.map(o=>o.round));
 for(let r=1;r<=(readOnly?1:2);r++){
   if(r>1)await wait(25000);
   const order=Object.keys(query); if((latest+r)%2===0)order.reverse();
   for(let k of order){await recall(k,latest+r); await wait(650);}
 }
}
main().catch(e=>{console.error(e.message,e.cause?.code??'');process.exitCode=1});
