// Node 20+, offline. Reads only the synthetic files in this directory.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const read=f=>fs.readFileSync(new URL(f,import.meta.url),'utf8').replace(/^\uFEFF/,'').replaceAll('\r\n','\n');
const live=process.argv.includes('--live-memory');
const mem=JSON.parse(read(live?'live/recall.json':'evidence/memory.json'));
const obs=mem.observations;
const rank=(o,key=o.expected)=>o.hits.find(h=>h.scoped && h.verbatim.length===1 && h.verbatim[0]===key)?.rank??Infinity;
const rs=[...new Set(obs.map(x=>x.round).filter(Boolean))];
const count=(items,top)=>items.filter(o=>rank(o)<=top).length;
const arr=q=>obs.filter(o=>q.includes(o.q));
const dirs=arr(['out','back','out2','back2']),skus=arr(['r7','r7s','r7en','r7sen']);
const tag=o=>o.question.startsWith(mem.batch+' ');
console.log('各轮正确证据命中数（分母为查询数）');
for(const r of rs) {
  const pair=[dirs,skus].map(rows=>{
    const t=rows.filter(o=>o.round===r);
    return 'Top1 '+count(t,1)+'/'+t.length+'  Top2 '+count(t,2)+'/'+t.length;
  });
  console.log('轮次',r,tag(obs.find(o=>o.round===r))?'带批号':'无批号',' M1',pair[0],' M2',pair[1]);
}
const {A0,A1}=mem.receipt;
const post=arr(['current','former']);
const stale=post.filter(o=>o.hits.some(h=>h.ids.includes('A0')));
const m3=(A0.source_id??A0.source)===(A1.source_id??A1.source)&&A1.revision===A0.revision+1&&
    [A0,A1].every(r=>r.state==='committed') && arr(['before']).some(o=>rank(o)===1) &&
    post.length>0 && !stale.length && count(arr(['current']),1)===rs.length;
console.log('M3 修订检查',m3?'通过':'需复核','旧编号命中',stale.length+'/'+post.length);
if(!live) {
  assert.equal(obs.length,41);assert.equal(dirs.length,16);assert.equal(skus.length,16);
  assert.equal(count(dirs,1),8);assert.equal(count(dirs,2),16);
  assert.equal(count(skus.filter(tag),1),6);assert.equal(count(skus.filter(o=>!tag(o)),1),4);
  assert.equal(count(skus,2),16);assert(m3);
}
const info=JSON.parse(read('evidence/rsi.json'));
const {replay,recheck}=info;
const digest=createHash('sha256').update(read('orders/shortage.csv')).digest('hex');
assert.equal(digest,replay.sha256);
console.log('R1 云端记录快照 | 文件 SHA-256 相符 | replay',replay.status,replay.score,
 'execution',recheck.status,recheck.error.type,'active',recheck.active);
console.log('R2 已验证',replay.criteria.filter(c=>c.status==='verified').length+'/'+replay.criteria.length);
console.log('未验证',replay.criteria.filter(c=>c.status==='unverified').map(c=>c.criterion_id).join(', '));
// Fixed schema and integral quantities only. The demo files do not contain quoted cells.
function solve(file,mode='correct'){
  const rows=read(file).trimEnd().split('\n').slice(1).map(line=>{
    const [id,rev,sku,ordered,received,status]=line.split(',');
    return {id,rev:+rev,sku,gap:+ordered-Number(received),status};
  });
  const latest=new Map(),totals=new Map();
  for(const row of rows){
    if(mode==='dropFirst'&&row.status==='CANCELLED')continue;
    const old=latest.get(row.id);
    if(!old || (mode==='textRev'?String(row.rev)>String(old.rev):row.rev>old.rev))latest.set(row.id,row);
  }
  for(const {sku,gap,status} of latest.values()){
    if(status==='CANCELLED')continue;
    totals.set(sku,(totals.get(sku)||0)+(mode==='net'?gap:Math.max(0,gap)));
  }
  return ['sku,shortage',...Array.from(totals.keys()).sort().map(k=>k+','+Math.max(0,totals.get(k)))].join('\n')+'\n';
}
const train='orders/orders.csv';
for(const mode of ['correct','net','dropFirst','textRev'])assert.equal(solve(train,mode),read('orders/shortage.csv'));
console.log('下列是对独立执行者留出结果的本地复算，未向云端提交');
for (const k of 'abcde') {
  const f='orders/holdout-'+k+'.csv',gold=solve(f);
  assert.equal(gold.trimEnd(),read('orders/blind-'+k+'.csv').trimEnd());
  console.log(k,gold.trimEnd().split('\n').slice(1).join(' / '),'一致');
}
assert.match(solve('orders/holdout-a.csv','net'),/JADE,1/);
assert.match(solve('orders/holdout-b.csv','dropFirst'),/JADE,4/);
assert.match(solve('orders/holdout-b.csv','textRev'),/JADE,4/);
console.log('反例验证完成。错误算法在原样本也得 4，但 a 中先汇总会得 1，b 中先删取消行或按文本取版本会得 4。');
