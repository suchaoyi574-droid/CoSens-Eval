// Small, fixed-schema CSV fixtures (ASCII keys, no quoted fields).
const header='line_id,rev,sku,ordered,received,status';
export const normalize=s=>s.replace(/^\uFEFF/,'').replaceAll('\r\n','\n').replace(/\n$/,'');
export function records(csv) {
 const [first,...rows]=normalize(csv).split('\n');
 if(first!==header||!rows.length)throw Error('Invalid orders schema');
 const keys=new Set();
 return rows.map(line=>{
   const fields=line.split(',');
   const [id,rev,sku,ordered,received,status]=fields;
   if(fields.length!==6||!id||!sku||!['OPEN','CANCELLED'].includes(status)||
       ![rev,ordered,received].every(v=>/^\d+$/.test(v)&&Number.isSafeInteger(+v)))throw Error('Invalid order row');
   const k=JSON.stringify([id,+rev]);
   if(keys.has(k))throw Error('Duplicate line revision');
   keys.add(k);
   return {id,rev:+rev,sku,ordered:+ordered,received:+received,status};
 });
}
// Used for A/B reference answers and replay candidates. The replay grader itself
// has separate, frozen golden files. Method net intentionally contains an error.
export function totals(csv,method='row'){
 if(!['row','net'].includes(method))throw Error('Expected row or net');
 const latest=new Map(),subtotal=new Map();
 for(const r of records(csv)) if(!latest.has(r.id)||latest.get(r.id).rev<r.rev)latest.set(r.id,r);
 for(const r of latest.values()){
  if(r.status==='CANCELLED')continue;
  const gap=r.ordered-r.received;
  subtotal.set(r.sku,(subtotal.get(r.sku)??0)+(method==='row'?Math.max(gap,0):gap));
 }
 return [...subtotal.keys()].sort().map(k=>[k,Math.max(subtotal.get(k),0)]);
}
export const toCSV=rows=>['sku,shortage',...rows.map(row=>row.join(','))].join('\n')+'\n';
