import {stdin,stdout} from 'node:process';
import {setTimeout as sleep} from 'node:timers/promises';
import fs from 'node:fs';
const wait=sleep;
async function secret() {
  if (process.env.COSENS_API_KEY) return process.env.COSENS_API_KEY.trim();
  if (!stdin.isTTY) throw new Error('Set COSENS_API_KEY in this process.');
  return new Promise((resolve,reject)=>{
    let s='';
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    function read(buf){
      for (let c of buf) {
        if (c==='\r' || c==='\n' || c==='\u0003') {
          stdin.off('data',read); stdin.setRawMode(false); stdin.pause();stdout.write('\n');
          return c==='\u0003' ? reject(new Error('cancelled')) : resolve(s.trim());
        }
        if(c==='\x7f'||c==='\b') s=s.slice(0,-1);
        else if(c>=' ')s+=c;
      }
    }
    stdin.on('data',read);stdout.write('CoSens API key (hidden): ');
  });
}
const key=await secret();
if (!key || /\s/.test(key)) throw new Error('Empty or invalid key');
const root='https://rsi.cosens.ai/api';
const rs='/rsi';
async function api(route, body) {
  const res=await fetch(root+route,{redirect:'error',signal:AbortSignal.timeout(45000),method:body?'POST':'GET',
    headers:{Authorization:'Bearer '+key,'X-Auth-Type':'api_key',...(body?{'Content-Type':'application/json'}:{})},
    body:body?JSON.stringify(body):undefined});
  const raw=(await res.text()).replaceAll(key,'[redacted]');
  let data;
  try{data=JSON.parse(raw)}catch{data=null}
  if(!res.ok || !data) {
    const code=String(data?.error?.code||data?.detail?.code||'').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,60);
    const err=new Error('HTTP '+res.status+' '+code+(data?'':' non-JSON'));
    err.status=res.status; err.code=code; throw err;
  }
  return data;
}
async function check(){
  for(const route of ['/memory/items?limit=1',rs+'/recipes?recipe_ids=cosens-eval-control']) {
    try {await api(route); console.log(route,'OK')}catch(e){console.log(route,e.message,e.cause?.code??'')}
  }
}
export {check,api,rs,wait,fs};
