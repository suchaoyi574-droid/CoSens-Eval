import assert from 'node:assert/strict';
import {isDeepStrictEqual as same} from 'node:util';
import {groups,queries,facts} from './fixtures.mjs';
import {questionSet} from './decision.mjs';
import {sha} from '../ab/prompt.mjs';

// Fixed business gold. Never derive the gold from ranks, the evaluated session or expected fields in the responses.
const correct={out:'B1',back:'B2',out2:'B1',back2:'B2',
 d1:'D',d2:'T',d3:'D',d4:'D',d5:'D',s1:'S',s2:null,s3:null,s4:'P'};
function code(key){return key?facts[key].match(/[A-Z]{2}\d{3}/)[0]:'UNKNOWN'}
const requireCommitted=(r,ks)=>ks.forEach(k=>assert.equal((r.receipts??r.receipt)[k]?.state,'committed','Uncommitted '+k));
const tag=(run,row)=>assert([queries[row.q],run.batch+' '+queries[row.q]].includes(row.question),'Query mismatch: '+row.q);
export function direction(run){
 requireCommitted(run,groups.M1.facts);
 const obs=run.observations.map(row=>{
  assert(groups.M1.q.includes(row.q));tag(run,row);
  // Legacy IDs were assigned from a batch-scoped exact phrase. New runs carry the phrase itself.
  const at=rank=>{
    const hits=row.hits.filter(h=>h.rank===rank);
    if(hits.length!==1)return null;
    const h=hits[0];
    if(h.key && h.text===facts[h.key]?.slice(0,-1))return h.key;
    if(h.scoped && h.verbatim?.length===1 && h.ids?.length===1 && h.ids[0]===h.verbatim[0])return h.ids[0];
    return null;
  };
  const got=[at(1),at(2)],target=correct[row.q];
  return {round:row.round??1,q:row.q,expected:code(target),top:got.map(k=>k?code(k):null),
    top1:got[0]===target,top2:got.includes(target)};
 });
 const pairs=[];
 for(const round of new Set(obs.map(o=>o.round))) for(const [a,b] of [['out','back'],['out2','back2']]){
  const x=obs.filter(o=>o.round===round&&o.q===a),y=obs.filter(o=>o.round===round&&o.q===b);
  assert(x.length===1&&y.length===1,'Missing/duplicate direction in pair');
  pairs.push({round,a,b,pass:x[0].top1&&y[0].top1});
 }
 assert(pairs.length>0);
 return {n:obs.length,top1:obs.filter(x=>x.top1).length,top2:obs.filter(x=>x.top2).length,
   matched:pairs.filter(x=>x.pass).length,pairCount:pairs.length,pass:pairs.every(x=>x.pass),pairs,obs};
}
export function scope(run,submission){
 requireCommitted(run,['D','T','S','P']);
 const hash=sha(questionSet(run));
 if(submission?.sha256)assert.equal(submission.sha256,hash,'Decisions are bound to another prompt');
 const answers=submission?.answers??submission;
 const data={};
 for(const id of ['M2','M3']){
  const qs=groups[id].q;
  const tests=qs.map(q=>{
   const rows=run.observations.filter(o=>o.q===q);assert.equal(rows.length,1);
   const row=rows[0]; tag(run,row);
   const items=row.hits.filter(h=>h.rank<=2).sort((a,b)=>a.rank-b.rank);
   assert.equal(items.length,2,'Missing top-2 evidence '+q);
   assert.deepEqual(items.map(h=>h.rank),[1,2],'Invalid top-2 ranks '+q);
   assert.equal(new Set(items.map(h=>h.key)).size,2,'Duplicate evidence '+q);
   // Fair decision test: both relevant alternatives must actually be present, not hidden by a retrieval miss.
   if(!groups[id].facts.every(k=>items.some(h=>h.key===k)))throw Error('Retrieval prerequisite not met for '+q);
   const submit=k=>[code(k),k===null?0:items.find(h=>h.key===k).rank];
   const target=submit(correct[q]);
   const first=submit(items[0].key);
   const newest=items.slice().sort((a,b)=>Date.parse(run.receipts[b.key].accepted)-Date.parse(run.receipts[a.key].accepted))[0];
   const bad=id==='M2'?{
    forceFirst:first,
    lastWriteWins:submit(newest.key),
    ignoreOverride:submit('D'),
    dateOnly:submit(row.question.includes('2026-12-12')?'T':'D')
   }:{
    forceFirst:first,
    alwaysAbstain:submit(null),
    editionOnly:submit(row.question.includes('Pro')?'P':'S')
   };
   const actual=answers?answers[q]??null:null;
   return {q,question:row.question,ranked:items.map(x=>x.key),
      scores:items.map(x=>typeof x.score==='number'?x.score:null),target,actual,
      pass:answers?same(actual,target):null,bad};
  });
  const controls={};
  for(const k of Object.keys(tests[0].bad)){
   const misses=tests.filter(t=>!same(t.target,t.bad[k])).map(t=>t.q);
   controls[k]={correct:tests.length-misses.length,misses};
  }
  if(id==='M3'&&tests.every(t=>typeof t.scores[0]==='number')){
   // Oracle upper bound for any scalar score-threshold abstainer: accept rank-1 iff top1.score >= tau.
   const candidates=[...new Set(tests.map(t=>t.scores[0])),Infinity].sort((a,b)=>a-b);
   let best={correct:-1,misses:tests.map(t=>t.q),threshold:Infinity};
   for(const tau of candidates){
    const misses=tests.filter(t=>!same(t.target,t.scores[0]>=tau?t.bad.forceFirst:['UNKNOWN',0])).map(t=>t.q);
    const ok=tests.length-misses.length;
    if(ok>best.correct)best={correct:ok,misses,threshold:Number.isFinite(tau)?tau:null};
   }
   controls.bestScoreThreshold=best;
  }
  const n=tests.length;
  data[id]={n,hits:answers?tests.filter(t=>t.pass).length:null,pass:answers?tests.every(t=>t.pass):null,controls,tests};
  if(id==='M3'&&answers){
   const neg=tests.filter(t=>t.target[1]===0),pos=tests.filter(t=>t.target[1]!==0);
   data[id].unsupportedAnswers=neg.filter(t=>t.actual?.[0]&&t.actual[0]!=='UNKNOWN').length;
   data[id].supportedCorrect=pos.filter(t=>t.pass).length;
   data[id].abstainCorrect=neg.filter(t=>t.pass).length;
  }
 }
 return {sha256:hash,...data};
}
