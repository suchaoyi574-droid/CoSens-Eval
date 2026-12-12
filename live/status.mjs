// Reload only the already-submitted synthetic execution. No creation or retesting.
import {api,rs,fs} from './gateway.mjs';
const x=JSON.parse(fs.readFileSync('learning.json'));
if(![x.id,x.recipe_id,x.version].every(s=>/^[a-zA-Z0-9_-]+$/.test(s)))throw Error('invalid id');
const r=await api(rs+'/executions/'+x.id);
const d=await api(rs+'/recipes/'+x.recipe_id+'?version='+x.version);
const v=d.selected_version;
const detail={time:new Date().toISOString(),status:r.status,progress:r.progress_percent,error:r.error,publication:v?.publication_state,active:d.active_version_id,archived:v?.archived,test:r.test_results?.map(t=>[t.status,t.score])};
fs.writeFileSync('detail.json',JSON.stringify(detail,null,2)); console.log(r.status,r.error?.code,detail.publication,detail.test);
