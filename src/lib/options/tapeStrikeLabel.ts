/** A strike identifies a distinct option. Group the integer part of the
 * shortest round-tripping decimal representation; do not infer a tick size or
 * round contract identities together. Scientific notation stays explicit. */
export function formatTapeStrike(n:number):string {
  if(!Number.isFinite(n)||n<0)return "—";
  if(n===0)return "0";
  const exact=String(n);
  if(exact.includes("e"))return exact;
  const [whole,fraction]=exact.split(".");
  const grouped=whole.replace(/\B(?=(\d{3})+(?!\d))/g,",");
  return fraction===undefined?grouped:grouped+"."+fraction;
}
