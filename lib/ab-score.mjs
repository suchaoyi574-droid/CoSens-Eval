import assert from 'node:assert/strict';
import {isDeepStrictEqual as same} from 'node:util';
import fs from 'node:fs';
import {ids,prompt,sha} from '../ab/prompt.mjs';
import {totals} from './orders.mjs';
export function abScore(record) {
 const gold=Object.fromEntries(ids.map(id=>[id,totals(fs.readFileSync(new URL('../ab/orders/'+id+'.csv',import.meta.url),'utf8'))]));
 const report={};
 for(const condition of ['full','brief']){
   const scores={},responses={};
   for(const arm of ['A','B']){
     const key=condition+arm, v=record.arms[key];
     assert.equal(v.sha256,sha(prompt(arm==='B',condition==='brief')),key+' prompt changed');
     const x=v.answers;
     const valid=x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>ids.includes(k));
     scores[arm]=ids.map(id=>Boolean(valid&&same(x[id],gold[id])));
     responses[arm]=x;
   }
   const pairs=ids.map((id,i)=>({id,gold:gold[id],A:responses.A?.[id]??null,B:responses.B?.[id]??null,
     passA:scores.A[i],passB:scores.B[i]}));
   const a=scores.A.filter(Boolean).length, b=scores.B.filter(Boolean).length;
   report[condition]={n:ids.length,a,b,deltaPP:100*(b-a)/ids.length,
     wins:pairs.filter(x=>x.passB&&!x.passA).length,
     losses:pairs.filter(x=>x.passA&&!x.passB).length,
     ties:pairs.filter(x=>x.passA===x.passB).length,pairs};
 }
 return report;
}
