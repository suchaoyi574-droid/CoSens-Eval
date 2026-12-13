// node live/memory.mjs --write [--direction] | --read. Run at repository root.
import {api,wait,fs} from './gateway.mjs';
import {randomBytes} from 'node:crypto';
import {facts, queries, groups} from '../lib/fixtures.mjs';
const has=key=>process.argv.includes(key);
const local='.local', privatePath=local+'/jobs.json';
const path=local+(has('--direction')?'/direction.json':'/recall.json');
const now=()=>new Date().toISOString();
const persist=(file,x)=>fs.writeFileSync(file,JSON.stringify(x,null,2)+'\n',{mode:0o600});
async function main(){
 if(has('--write')===has('--read')) throw Error('Choose --write OR --read');
 if(!has('--write')&&!fs.existsSync(privatePath))throw Error('Missing .local/jobs.json');
 await api('/memory/items?limit=1');
 console.log('Memory read OK');
 fs.mkdirSync(local,{recursive:true});
 const run=fs.existsSync(privatePath)?JSON.parse(fs.readFileSync(privatePath)):
  {batch:'MX'+randomBytes(3).toString('hex').toUpperCase(),jobs:{}};
 if(!/^MX[A-F0-9]{6}$/.test(run.batch))throw Error('Bad batch');
 const cases=has('--direction')?['M1']:['M2','M3'];
 const keys=cases.flatMap(c=>groups[c].facts);
 persist(privatePath,run);
 if(has('--write'))for(const k of keys){
   if(run.jobs[k])continue;
   const {job_id,source_id,revision,state}=await api('/memory/ingest',{
    content:'[模拟 '+run.batch+'] '+facts[k],request_key:run.batch+':'+k,
    source_kind:has('--direction')?'decision':'rule',durable:false});
   if(!job_id||!source_id)throw Error('Missing receipt');
   run.jobs[k]={job_id,source_id,revision,state,accepted:now()};persist(privatePath,run);
   console.log(k,state);await wait(900);
 }
 for(const k of keys){
   const job=run.jobs[k];if(!job)throw Error('Missing job for '+k);
   for(let p=0;p<55&&job.state!=='committed';p++){
     if(job.state==='failed')throw Error('Ingestion failed: '+k);
     if(p)await wait(4000);
     job.state=(await api('/memory/jobs/'+encodeURIComponent(job.job_id))).state;
     persist(privatePath,run);
   }
   if(job.state!=='committed')throw Error('Pending writes, use --read later');
   job.committed??=now(); persist(privatePath,run);console.log(k,'committed');
 }
 if(has('--write'))await wait(6500);
 const output={batch:run.batch,token_budget:1000,receipts:{},observations:[]};
 for(const k of keys){
  const {revision,state,accepted,committed}=run.jobs[k];
  output.receipts[k]={revision,state,accepted,committed};
 }
 for(const c of cases)for(const q of groups[c].q){
  const question=run.batch+' '+queries[q];
  const {items}=await api('/memory/recall',{query:question,token_budget:1000});
  if(!Array.isArray(items))throw Error('Invalid response');
  const hits=[];
  items.forEach((item,i)=>{
   const text=String(item.text??''), raw=JSON.stringify(item);
   for(const k of keys){
    const phrase=facts[k].slice(0,-1);
    if((raw.includes(run.batch)||raw.includes(run.jobs[k].source_id))&&text.includes(phrase)){
      hits.push({rank:i+1,key:k,text:phrase,score:typeof item.score==='number'?item.score:null});
    }
   }
  });
  output.observations.push({q,question,time:now(),total:items.length,hits});
  console.log(q,items.length,hits.map(h=>h.rank+'='+h.key).join(' '));
  persist(path,output); await wait(750);
 }
 console.log('Saved '+path);
}
main().catch(e=>{console.error(e.message,e.cause?.code??'');process.exitCode=1});
