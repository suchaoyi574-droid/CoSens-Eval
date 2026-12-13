// Convert the first two retrieved items into a task for a fresh, answer-blind session.
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {facts,queries,groups} from './fixtures.mjs';
export function questionSet(run){
 const section=['模拟今天是 2026-12-13。独立处理每个问题，只根据该题所列证据作答。仅输出一个 JSON 对象，键为题号，值为 [答案代码, 支持该结论的证据序号]。序号为整数，选直接适用的一条。信息不足时填 ["UNKNOWN",0]。不作额外解释。'];
 for(const q of [...groups.M2.q,...groups.M3.q]){
  const row=run.observations.find(x=>x.q===q);
  if(!row||row.question!==run.batch+' '+queries[q])throw Error('Incomplete question '+q);
  const items=row.hits.filter(h=>h.rank<=2);
  if(items.length!==2||items[0].rank!==1||items[1].rank!==2||
     items.some(h=>h.text!==facts[h.key]?.slice(0,-1)))throw Error('Review missing or merged evidence '+q);
  section.push([q+' '+row.question,...items.map(h=>h.rank+'. '+h.text)].join('\n'));
 }
 return section.join('\n\n');
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
 const path=process.argv[2]??'evidence/scope.json';
 process.stdout.write(questionSet(JSON.parse(fs.readFileSync(path))));
}
