import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {totals,toCSV,normalize} from '../lib/orders.mjs';
export const cases=['before','after'];
export const readFile=name=>fs.readFileSync(new URL(name,import.meta.url),'utf8');
export function grade(which,text){
 if(!cases.includes(which))throw Error('Expected before or after');
 const expected=normalize(readFile(which+'.expected.csv'));
 const actual=normalize(text);
 return {which,expected,actual,pass:expected===actual};
}
export function replay(which,method){
 if(!cases.includes(which))throw Error('Expected before or after');
 const output=toCSV(totals(readFile(which+'.csv'),method));
 return {...grade(which,output),method};
}
// The v2 gate requires both cases. A wrong individual result cannot be averaged away.
export function gate(method){
 const rows=cases.map(k=>replay(k,method));
 return {method,pass:rows.every(x=>x.pass),rows};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [which,source,file]=process.argv.slice(2);
 if(which==='suite' && source==='--file')throw Error('Use before or after for --file');
 const result=which==='suite'?gate(source):source==='--file'?grade(which,fs.readFileSync(file,'utf8')):replay(which,source);
 console.log(JSON.stringify(result,null,2));
 process.exitCode=result.pass?0:1;
}
