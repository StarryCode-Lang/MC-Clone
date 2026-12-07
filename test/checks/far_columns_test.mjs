import assert from 'node:assert/strict';
import {encodeFarColumns,exposedIntervals,mergeSurfaceRects} from '../../src/far_columns.ts';
let checks=0;
// Dense oracle: multiple storeys, single-cell walls, column edges,
// material changes and random caves are compared face by face.
for(let seed=1;seed<=12;seed++){
 const data=new Uint8Array(256*32);let state=seed;
 for(let i=0;i<data.length;i++){state=(Math.imul(state,1664525)+1013904223)>>>0;data[i]=(state>>>28)<7 ? 0 : 1+(state%4);}
 const col=encodeFarColumns(data,31);
 for(let i=0;i<256;i++){
  const reconstructed=new Uint8Array(32);
  for(let p=col.offsets[i];p<col.offsets[i+1];p+=4)reconstructed.fill(col.runs[p+2],col.runs[p],col.runs[p+1]);
  for(let y=0;y<32;y++){assert.equal(reconstructed[y],data[i+y*256]);checks++;}
  const j=(i+1)%256;
  for(let p=col.offsets[i];p<col.offsets[i+1];p+=4){
   const lo=col.runs[p],hi=col.runs[p+1];const visible=new Set();
   const spans=exposedIntervals(lo,hi,col,j);
   for(let k=0;k<spans.length;k+=2)for(let y=spans[k];y<spans[k+1];y++)visible.add(y);
   for(let y=lo;y<hi;y++){assert.equal(visible.has(y),data[j+y*256]===0);checks++;}
  }
 }
}
const rects=[];for(let z=0;z<16;z++)for(let x=0;x<16;x++)if(!(x===7&&z===7))rects.push([x,z,x+1,z+1]);
const merged=mergeSurfaceRects(rects);const cells=new Set();
for(const [a,b,c,d] of merged)for(let y=b;y<d;y++)for(let x=a;x<c;x++){const k=x+','+y;assert(!cells.has(k));cells.add(k);}
assert.equal(cells.size,255);assert(!cells.has('7,7'));assert(merged.length<10);
console.log(JSON.stringify({checks,mergedRects:merged.length,status:'PASS'}));
