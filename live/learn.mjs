// One confirmed synthetic delivery. There are no evaluation answers or holdouts in the upload.
import {api,rs,wait,fs} from './gateway.mjs';
import {createHash} from 'node:crypto';
const task = '请从 orders.csv 生成欠交汇总 shortage.csv，列为 sku,shortage，按 sku 升序。每个 line_id 只看 rev 数字最大的记录，再排除 status 为 CANCELLED 的行。每条有效行的欠交量为 max(ordered - received, 0)，同一 sku 的各行欠交量相加。只列出有有效行的 sku，欠交为零也要保留。';
const orders='line_id,rev,sku,ordered,received,status\nL1,1,JADE,10,7,OPEN\nL2,1,JADE,8,7,OPEN\n';
const result='sku,shortage\nJADE,4\n';
const context=['# 合成练习｜按订单行汇总欠交',task,'处理记录：两条订单行分别欠交 3 和 1，按商品合计为 4。','样例验收：已确认此样例汇总为 4，规则按行计算，最新版本已取消的行不计。仅用于合成订单练习。'].join('\n');
const file=(name,content,role)=>({name,content,encoding:'utf-8',...(role?{role}:{})});
const submission={idempotency_key:'eval-jade-shortage-00672e-v1',context:file('context.md',context),files:[file('orders.csv',orders,'input'),file('shortage.csv',result,'artifact')]};
const state='learning.json';
let summary=fs.existsSync(state)?JSON.parse(fs.readFileSync(state)):null;
const save=()=>fs.writeFileSync(state,JSON.stringify(summary,null,2));
const log=x=>console.log(new Date().toISOString(),x);
const seg=s=>{if(!/^[a-zA-Z0-9_-]+$/.test(s)||!s)throw Error('unexpected id');return s};
async function main(){
  if(!summary){
    if(!process.argv.includes('--confirmed'))throw Error('No existing run. Read the sample and use --confirmed only if agreed. Cloud learning uses credit.');
    const r=await api(rs+'/executions',submission);
    summary={id:r.id,recipe_id:r.recipe_id,submitted:new Date().toISOString(),sha256:createHash('sha256').update(JSON.stringify(submission)).digest('hex')};
    save(); log('Accepted one execution.');
  }
  let last='';
  for(let i=0;i<70;i++){
    const x=await api(rs+'/executions/'+seg(summary.id));
    const {status,stage,progress_percent,recipe_id,recipe_version_id,rubrics_version_id,result,questions,test_results,error}=x;
    Object.assign(summary,{status,stage,progress_percent,recipe_id:recipe_id||summary.recipe_id,recipe_version_id,rubrics_version_id,result,questions,test_results,error_code:error?.code,checked:new Date().toISOString()});
    save(); let line=[status,stage,progress_percent,result?.test_status,result?.published,error?.code].join(' ');
    if(last!==line)log(line); last=line;
    if(['completed','failed','cancelled','needs_clarification','succeeded'].includes(status) || (questions?.length && !['queued','running'].includes(status))){
      if(summary.recipe_id && (recipe_version_id||status==='completed'||status==='succeeded')) {
        const detail=await api(rs+'/recipes/'+seg(summary.recipe_id)+'?version='+seg(recipe_version_id||'latest'));
        summary.active=detail.active_version_id??null;
        summary.version=detail.selected_version?.id??null;
        summary.content=detail.selected_version?.content??null;
        summary.fields=Object.keys(detail.selected_version||{}); save();
        log('Read version for this exercise.');
      }
      return;
    }
    await wait(12000);
  }
  log('Not finished. Run this script again without --confirmed to read the same execution.');
}
main().catch(e=>{console.error(e.message,e.cause?.code??'');process.exitCode=1});
