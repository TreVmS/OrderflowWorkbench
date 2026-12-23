/** View pages of the local buffer only. An older page is attached to one
 * execution (contract + venue trade ID), not an index that shifts on every tick. */
type Identity = { sym:string; id:string; ts:number };
export const TAPE_PAGE_SIZE=300;
export const tapeAnchor=(t:Identity):Identity=>({sym:t.sym,id:t.id,ts:t.ts});
export function tapePage<T extends Identity>(rows:readonly T[],anchor:Identity|null,size=TAPE_PAGE_SIZE){
  const limit=Number.isFinite(size)?Math.max(1,Math.floor(size)):TAPE_PAGE_SIZE;
  let start=0, anchorLost=false;
  if(anchor && rows.length){
    const same=rows.findIndex(t=>t.sym===anchor.sym&&t.id===anchor.id);
    if(same>=0)start=same;
    else {
      anchorLost=true;
      const older=rows.findIndex(t=>t.ts<=anchor.ts);
      start=older>=0?older:Math.max(0,rows.length-limit);
    }
  }
  const end=Math.min(rows.length,start+limit);
  return {start,end,rows:rows.slice(start,end),anchorLost,hasNewer:start>0,hasOlder:end<rows.length,
    older:end<rows.length?tapeAnchor(rows[end]):null,
    newer:start>limit?tapeAnchor(rows[start-limit]):null};
}
