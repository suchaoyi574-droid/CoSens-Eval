import fs from 'node:fs';
import {createHash} from 'node:crypto';
const read=p=>fs.readFileSync(new URL(p,import.meta.url),'utf8').replace(/\r\n/g,'\n').trim();
export const ids=['N01','N02','N03','N04','N05','N06','N07','N08'];
export const sha=x=>createHash('sha256').update(x).digest('hex');
export function prompt(treatment,brief=false){
 const sections=[read(brief?'brief.txt':'task.txt')];
 if(treatment)sections.push(read('../evidence/candidate.md'));
 for(const k of ids)sections.push(k+'\n'+read('orders/'+k+'.csv'));
 return sections.join('\n\n');
}
