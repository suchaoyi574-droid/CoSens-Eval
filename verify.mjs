// Offline only. Default exit 0 means that evidence and the recorded findings agree.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {direction,scope} from './lib/memory-score.mjs';
import {coverageGate} from './lib/rsi-gate.mjs';
import {sha} from './ab/prompt.mjs';
import {abScore} from './lib/ab-score.mjs';
import {gate,readFile} from './replay/grade.mjs';
import {normalize,records} from './lib/orders.mjs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const saved=f=>read(new URL('./evidence/'+f+'.json',import.meta.url));
const args=process.argv.slice(2);
function custom(flag){
 if(!args.includes(flag))return null;
 assert.equal(args.indexOf(flag),args.lastIndexOf(flag),'Duplicate flag '+flag);
 const value=read(args[args.indexOf(flag)+1]);
 assert(value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).length,
    flag+' requires a nonempty JSON object');
 return value;
}
const score=new Set(['--ab','--scope','--answers','--direction','--json']);
for(let i=0;i<args.length;i++){
 if(!score.has(args[i]))throw Error('Unexpected argument '+args[i]);
 if(args[i]!=='--json'&&(!args[++i]||args[i].startsWith('--')))throw Error('Missing JSON input path');
}
const m1=direction(custom('--direction')??saved('direction'));
const s=scope(custom('--scope')??saved('scope'),custom('--answers')??(args.includes('--scope')?null:saved('decision')));
const m2=s.M2,m3=s.M3;
const ab=abScore(custom('--ab')??saved('ab'));
const row=gate('row'),net=gate('net');
const info=saved('rsi');
const coverage=coverageGate(info.replay);
const a=records(readFile('before.csv')),b=records(readFile('after.csv'));
assert.equal(a[1].received,7);assert.equal(b[1].received,10);
assert.deepEqual(a.map((r,i)=>i===1?{...r,received:10}:r),b);
assert.deepEqual(row.rows.map(r=>r.expected),['sku,shortage\nJADE,4','sku,shortage\nJADE,3']);
assert(row.pass&&net.rows[0].pass&&!net.pass);
assert.equal(net.rows[1].actual,'sku,shortage\nJADE,1');
assert.equal(sha(normalize(readFile('before.expected.csv'))+'\n'),info.replay.sha256);
assert.deepEqual([coverage.verifiedCount,coverage.total,coverage.pass],[2,6,false]);
if(!args.includes('--direction'))assert.deepEqual([m1.n,m1.top1,m1.top2,m1.pairCount,m1.matched],[16,8,16,8,0]);
if(!args.includes('--scope')&&!args.includes('--answers')){
 assert.deepEqual([m2.hits,m3.hits,m3.abstainCorrect,m3.supportedCorrect],[5,4,2,2]);
 assert.deepEqual(Object.values(m2.controls).map(x=>x.correct),[3,1,4,4]);
 assert.deepEqual(Object.values(m3.controls).map(x=>x.correct),[1,2,2,3]);
}
if(!args.includes('--ab'))for(const v of Object.values(ab))assert.deepEqual([v.a,v.b,v.deltaPP],[8,8,0]);
const report={M1:m1,M2:m2,M3:m3,R1:{coverage,row,net},R2:ab,
 history:{status:info.recheck.status,stage:info.recheck.error.stage,type:info.recheck.error.type,active:info.recheck.active}};
if(args.includes('--json'))console.log(JSON.stringify(report,null,2));
else {
 console.log('[实跑结果] Memory 云端检索 + 独立宿主决策 / RSI 宿主配对 A/B');
 console.log('  M1 云端检索（交接方向） 配对全对 '+m1.matched+'/'+m1.pairCount+'，首位 '+m1.top1+'/'+m1.n+'，前二 '+m1.top2+'/'+m1.n);
 console.log('  M2 检索首位 '+m2.controls.forceFirst.correct+'/'+m2.n+'（错 '+m2.controls.forceFirst.misses.join(',')+'）| 宿主决策 '+(m2.hits===null?'待判定':m2.hits+'/'+m2.n)+' '+m2.tests.map(t=>t.q+'='+(t.actual?.[0]??'—')).join(' '));
 console.log('  M3 检索首位 '+m3.controls.forceFirst.correct+'/'+m3.n+'（错 '+m3.controls.forceFirst.misses.join(',')+'）| 宿主决策 '+(m3.hits===null?'待判定':m3.hits+'/'+m3.n)+' '+m3.tests.map(t=>t.q+'='+(t.actual?.[0]??'—')).join(' '));
 if(m3.hits!==null)console.log('     M3 应拒答且引用为空 '+m3.abstainCorrect+'/2，有依据且引用正确 '+m3.supportedCorrect+'/2');
 console.log('  R2 宿主 A/B（A 无 Recipe，B 有候选 Recipe）');
 for(const [k,v] of Object.entries(ab))console.log('     '+k+' A '+v.a+'/'+v.n+' B '+v.b+'/'+v.n+'  差 '+v.deltaPP+' 个百分点，B 胜/平/负 '+v.wins+'/'+v.ties+'/'+v.losses);
 console.log('[离线结果] Memory 错误策略对照 / RSI 改进评分门禁');
 for(const [id,m] of Object.entries({M2:m2,M3:m3})){
  console.log('  '+id+' 错误策略对照：');
  for(const [k,c] of Object.entries(m.controls)){
   const extra=c.threshold!==undefined?'（最优阈值 '+c.threshold+'）':'';
   console.log('     '+k+' '+c.correct+'/'+m.n+extra+'，错题 '+c.misses.join(','));
  }
 }
 console.log('  R1a 必选规则覆盖门禁（对历史云端 6 项评分重算）：旧口径 score='+coverage.legacyScore+' '+coverage.legacyStatus+' -> 新门禁 '+coverage.verifiedCount+'/'+coverage.total+' verified '+coverage.verdict+'（未触发：'+coverage.unverified.join(',')+'）');
 console.log('  R1b 单行超收反例回放（原例 + 反例全过才接受）：');
 for(const r of [row,net])console.log('     '+r.method+' '+r.rows.map(x=>x.which+'='+x.actual.split(',').at(-1)+' '+(x.pass?'PASS':'REJECT')).join(' / ')+' => '+(r.pass?'ACCEPT':'REJECT'));
 console.log('[待验证项] 固定模型快照多轮 A/B（ab/run.mjs）| 更高难度/非常识口径新订单 | M2/M3 逐题独立会话（lib/decision.mjs --single）| 云端评分器接入与线上自动选用 Recipe');
 console.log('[单列历史运维记录（不计分）] '+report.history.status+' '+report.history.stage+' '+report.history.type+'（active='+report.history.active+'）');
}
if((args.includes('--direction')&&m1.pass===false)||((args.includes('--scope')||args.includes('--answers'))&&(m2.pass===false||m3.pass===false)))process.exitCode=2;
