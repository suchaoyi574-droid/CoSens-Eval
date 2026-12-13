import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import path from 'node:path';
import {direction,scope} from '../lib/memory-score.mjs';
import {abScore} from '../lib/ab-score.mjs';
import {grade,gate,readFile} from '../replay/grade.mjs';
import {prompt} from '../ab/prompt.mjs';
const read=f=>JSON.parse(fs.readFileSync(new URL('../evidence/'+f+'.json',import.meta.url)));
test('CLI: explicit null inputs can never silently fall back to a saved result',t=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'cosens-test-'));
 const file=path.join(tmp,'null.json');
 fs.writeFileSync(file,'null');
 t.after(()=>{fs.unlinkSync(file);fs.rmdirSync(tmp)});
 for(const flag of ['--answers','--direction','--scope','--ab']){
   const out=spawnSync(process.execPath,[fileURLToPath(new URL('../verify.mjs',import.meta.url)),flag,file],{encoding:'utf8'});
   assert.equal(out.status,1);assert.match(out.stderr,/nonempty JSON object/);
 }
});
test('M1: both directions must switch, top two alone cannot pass',()=>{
 const x=read('direction');
 assert.equal(direction(x).matched,0);
 for(const r of x.observations.filter(r=>r.q.startsWith('back'))) for(const h of r.hits)h.rank=3-h.rank;
 assert.equal(direction(x).matched,8);
 x.observations.pop();
 assert.throws(()=>direction(x),/Missing/);
});
test('M2: wrong date or session, wrong citation, stale default and ignored override',()=>{
 const r=read('scope'),a=read('decision');
 const x=scope(r,a).M2;
 assert(x.pass);
 assert.deepEqual(x.controls.lastWriteWins.misses,['d1','d3','d4','d5']);
 assert.deepEqual(x.controls.ignoreOverride.misses,['d2']);
 assert.deepEqual(x.controls.dateOnly.misses,['d3']);
 a.answers.d4[1]=1;
 assert.equal(scope(r,a).M2.hits,4);
});
test('M3: abstain on unsupported combinations only, no made-up citations',()=>{
 const r=read('scope'),a=read('decision');
 assert.equal(scope(r,a).M3.abstainCorrect,2);
 a.answers.s2=['UNKNOWN',1];
 assert(!scope(r,a).M3.pass);
 a.answers.s2=['WH947',1];
 assert.equal(scope(r,a).M3.unsupportedAnswers,1);
 for(const k of ['s1','s2','s3','s4'])a.answers[k]=['UNKNOWN',0];
 assert.equal(scope(r,a).M3.supportedCorrect,0);
 assert(!scope(r,a).M3.pass);
});
test('M2/M3: never apply saved answers to a missing or changed evidence set',()=>{
 const r=read('scope');
 assert.equal(scope(r,null).M2.pass,null);
 r.observations[0].hits.shift();
 assert.throws(()=>scope(r,read('decision')),/missing or merged/);
});
test('R1: only one input cell differs, old net passes, new net rejected',()=>{
 assert.equal(readFile('before.csv').replace('JADE,8,7','JADE,8,10'),readFile('after.csv'));
 assert.deepEqual(gate('row').rows.map(x=>x.pass),[true,true]);
 assert.deepEqual(gate('net').rows.map(x=>x.pass),[true,false]);
 assert(!gate('net').pass);
 assert(grade('after','sku,shortage\r\nJADE,3\r\n').pass);
 for(const v of ['','sku,shortage\nJADE,1','sku,shortage\nJADE,4','sku,shortage\nJADE,3\nEXTRA,0','JADE,3'])assert(!grade('after',v).pass);
});
test('R2: only the candidate text differs between the two prompt arms',()=>{
 const method=fs.readFileSync(new URL('../evidence/candidate.md',import.meta.url),'utf8').replaceAll('\r\n','\n').trim();
 for(const brief of [false,true])assert.equal(prompt(true,brief).replace(method+'\n\n',''),prompt(false,brief));
});
test('R2: detect wins, losses, SKU order, duplicate rows, empty orders and changed prompts',()=>{
 const x=read('ab');
 assert.equal(abScore(x).full.ties,8);
 x.arms.fullA.answers.N03.reverse();
 x.arms.fullB.answers.N01.push(['RUBY',11]);
 delete x.arms.fullB.answers.N05;
 const {wins,ties,losses,deltaPP}=abScore(x).full;
 assert.deepEqual([wins,ties,losses,deltaPP],[1,5,2,-12.5]);
 x.arms.fullA.answers=null;
 assert.equal(abScore(x).full.a,0);
 x.arms.fullA.sha256='changed';
 assert.throws(()=>abScore(x),/prompt changed/);
});
