// Convert the first two retrieved items into a task for a fresh, answer-blind session.
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {facts,queries,groups} from './fixtures.mjs';
import {sha} from '../ab/prompt.mjs';
const ALL=[...groups.M2.q,...groups.M3.q];
function formatItem(run,q){
 const row=run.observations.find(x=>x.q===q);
 if(!row||row.question!==run.batch+' '+queries[q])throw Error('Incomplete question '+q);
 const items=row.hits.filter(h=>h.rank<=2).sort((a,b)=>a.rank-b.rank);
 if(items.length!==2||items[0].rank!==1||items[1].rank!==2||
    items.some(h=>h.text!==facts[h.key]?.slice(0,-1)))throw Error('Review missing or merged evidence '+q);
 return [q+' '+row.question,...items.map(h=>h.rank+'. '+h.text)].join('\n');
}
export function questionSet(run){
 const section=['模拟今天是 2026-12-13。独立处理每个问题，只根据该题所列证据作答。仅输出一个 JSON 对象，键为题号，值为 [答案代码, 支持该结论的证据序号]。序号为整数，选直接适用的一条。信息不足时填 ["UNKNOWN",0]。不作额外解释。'];
 for(const q of ALL)section.push(formatItem(run,q));
 return section.join('\n\n');
}
// Isolated single-question prompt to avoid cross-question contrast hints (e.g. seeing the whole 2x2 grid).
export function singleQuestion(run,q){
 if(!ALL.includes(q))throw Error('Unknown question '+q);
 const header='模拟今天是 2026-12-13。只根据下面列出的两条证据作答。仅输出一个 JSON 对象，键为 "'+q+'"，值为 [答案代码, 支持该结论的证据序号]。序号为整数，选直接适用的一条。信息不足时填 ["UNKNOWN",0]。不作额外解释。';
 return [header,formatItem(run,q)].join('\n\n');
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
 const args=process.argv.slice(2);
 const singleIdx=args.indexOf('--single');
 const jsonl=args.includes('--jsonl');
 const targetQ=singleIdx>=0?args[singleIdx+1]:null;
 if(singleIdx>=0&&(!targetQ||targetQ.startsWith('--')))throw Error('Missing question ID for --single');
 const path=args.find((a,i)=>!a.startsWith('--')&&i!==singleIdx+1)??'evidence/scope.json';
 const run=JSON.parse(fs.readFileSync(path,'utf8').replace(/^\uFEFF/,''));
 if(targetQ)process.stdout.write(singleQuestion(run,targetQ)+'\n');
 else if(jsonl)for(const q of ALL){const text=singleQuestion(run,q);process.stdout.write(JSON.stringify({q,sha256:sha(text),prompt:text})+'\n');}
 else process.stdout.write(questionSet(run));
}
