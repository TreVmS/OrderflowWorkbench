import {foldDerivs} from "../src/lib/marketBoard.ts";
import {quoteAge} from "../src/lib/options/quoteQuality.ts";
import {generate, hour, now, stamp, STEP} from "./synthetic.mts";

const fixture=generate();
const full=foldDerivs(fixture,now);
const gap=foldDerivs({...fixture,ohlcv:fixture.ohlcv.filter(b=>b.ts!==stamp(hour-2*3_600_000))},now);
console.log(JSON.stringify({
  data:"synthetic only", asOf:stamp(now),
  exactOneHourPercent:full.chg1h, exactFourHourPercent:full.chg4h,
  positionWithinClosed24hRange:full.rangePos,
  lastFiveMinuteClose:full.priceEvidence?.chg1h?.at != null ? stamp(full.priceEvidence.chg1h.at) : null,
  rangeWithOneMissingHour:gap.rangePos,
  quoteNow:quoteAge(now,now,60),
  quoteFiveMinutesAgo:quoteAge(now-STEP,now,60)
},null,2));
