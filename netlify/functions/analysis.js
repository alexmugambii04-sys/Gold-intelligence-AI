const { reply, errorMessage, envMissing, fetchJson } = require('../lib/shared');
const SYMBOL = process.env.GOLD_SYMBOL || 'XAU/USD';
const TF = { H4: '4h', H1: '1h', M30: '30min', M15: '15min' };

async function getCandles(interval, outputsize = 250) {
  const key = process.env.TWELVEDATA_KEY;
  if (!key) throw new Error(envMissing('TWELVEDATA_KEY'));
  const url = new URL('https://api.twelvedata.com/time_series');
  url.search = new URLSearchParams({ symbol: SYMBOL, interval, outputsize: String(outputsize), apikey: key, timezone: 'UTC', format: 'JSON' });
  const json = await fetchJson(url.toString());
  if (json.status === 'error' || !Array.isArray(json.values) || !json.values.length) throw new Error(json.message || 'No candle data returned by Twelve Data. Check your plan, symbol and API quota.');
  const candles = json.values.map(v => ({
    t: String(v.datetime), time: Date.parse(String(v.datetime).replace(' ', 'T') + (String(v.datetime).endsWith('Z') ? '' : 'Z')),
    o: Number(v.open), h: Number(v.high), l: Number(v.low), c: Number(v.close),
    volume: v.volume == null ? null : Number(v.volume)
  })).filter(x => Number.isFinite(x.time) && [x.o,x.h,x.l,x.c].every(Number.isFinite)).sort((a,b) => a.time-b.time);
  if (candles.length < 40) throw new Error(`Only ${candles.length} valid ${interval} candles received; at least 40 are needed for basic structure analysis.`);
  return candles;
}
function pivotPoints(candles, n = 3) {
  const highs = [], lows = [];
  for (let i=n; i<candles.length-n; i++) {
    const slice = candles.slice(i-n,i+n+1);
    if (candles[i].h === Math.max(...slice.map(x=>x.h)) && slice.filter(x=>x.h===candles[i].h).length===1) highs.push({ index:i, price:candles[i].h, time:candles[i].t });
    if (candles[i].l === Math.min(...slice.map(x=>x.l)) && slice.filter(x=>x.l===candles[i].l).length===1) lows.push({ index:i, price:candles[i].l, time:candles[i].t });
  }
  return { highs, lows };
}
function marketStructure(candles) {
  const pivots = pivotPoints(candles,3), hs=pivots.highs.slice(-3), ls=pivots.lows.slice(-3);
  if (hs.length<2 || ls.length<2) return { bias:'unclear', pivots, detail:'Insufficient confirmed swing points.' };
  const hh=hs.at(-1).price>hs.at(-2).price, hl=ls.at(-1).price>ls.at(-2).price;
  const lh=hs.at(-1).price<hs.at(-2).price, ll=ls.at(-1).price<ls.at(-2).price;
  const bias=hh&&hl?'bullish':lh&&ll?'bearish':'mixed';
  const last=candles.at(-1), prior=candles.at(-2);
  const latestHigh=hs.at(-1), latestLow=ls.at(-1);
  const bos=last.c>latestHigh.price?'Bullish break above latest confirmed swing high':last.c<latestLow.price?'Bearish break below latest confirmed swing low':'No close beyond latest confirmed swing extremes';
  const previousClose=prior.c;
  const sweptLow=last.l<latestLow.price && last.c>latestLow.price;
  const sweptHigh=last.h>latestHigh.price && last.c<latestHigh.price;
  return { bias, pivots, swingHigh:latestHigh, swingLow:latestLow, structureBreak:bos, liquiditySweep:sweptLow?'Possible sell-side liquidity sweep':sweptHigh?'Possible buy-side liquidity sweep':'No confirmed sweep on latest candle', lastClose: last.c, previousClose };
}
function findFvgs(candles) {
  const out=[];
  for(let i=2;i<candles.length;i++){
    const a=candles[i-2], c=candles[i];
    if(c.l>a.h) out.push({type:'bullish',low:a.h,high:c.l,formedAt:c.t,index:i});
    if(c.h<a.l) out.push({type:'bearish',low:c.h,high:a.l,formedAt:c.t,index:i});
  }
  return out.slice(-12).reverse();
}
function findOrderBlocks(candles) {
  const found=[];
  for(let i=3;i<candles.length-2;i++){
    const base=candles[i], next=candles.slice(i+1,i+4);
    const avg=Math.max(0.01,(base.h-base.l));
    const move=next.at(-1).c-base.c;
    const range=next.reduce((m,x)=>Math.max(m,x.h-x.l),0);
    if(base.c<base.o && move>avg*1.8 && range>avg*1.2) found.push({type:'bullish',low:base.l,high:base.h,formedAt:base.t,index:i});
    if(base.c>base.o && move< -avg*1.8 && range>avg*1.2) found.push({type:'bearish',low:base.l,high:base.h,formedAt:base.t,index:i});
  }
  return found.slice(-10).reverse();
}
function round(x){return Number.isFinite(x)?Number(x.toFixed(2)):null;}
function tradePlan(m15,h4Bias,m15Bias) {
  const price=m15.at(-1).c, s=marketStructure(m15), hi=s.swingHigh, lo=s.swingLow;
  const out={action:'WAIT',price:round(price),reason:'No aligned, rule-based setup is currently established. Wait for price to reach a meaningful area and confirm.',entryZone:null,stopLoss:null,takeProfits:[],invalidation:null,confirmation:'Wait for a completed M15 candle to confirm a reaction; do not enter solely because price touches a level.',levels:{swingHigh:round(hi?.price),swingLow:round(lo?.price)}};
  if(!hi||!lo) return out;
  const lowIndex=lo.index, highIndex=hi.index;
  // Use a confirmed impulse sequence; no trade if swing order is ambiguous or impulse is too small.
  if(h4Bias==='bullish' && m15Bias==='bullish' && lowIndex<highIndex){
    const range=hi.price-lo.price;
    if(range>0){const z1=hi.price-range*.62,z2=hi.price-range*.50;
      out.action='WATCH BUY';out.entryZone=[round(z1),round(z2)];out.stopLoss=round(lo.price-range*.12);
      out.takeProfits=[round(hi.price),round(hi.price+range*.5)];out.invalidation=`A sustained M15 close below ${round(lo.price)} weakens this bullish structure.`;
      out.reason='H4 and M15 structure are bullish. This is a watch zone derived from the latest confirmed swing leg, not an entry signal. Fibonacci is supporting context only.';
    }
  } else if(h4Bias==='bearish' && m15Bias==='bearish' && highIndex<lowIndex){
    const range=hi.price-lo.price;
    if(range>0){const z1=lo.price+range*.50,z2=lo.price+range*.62;
      out.action='WATCH SELL';out.entryZone=[round(z1),round(z2)];out.stopLoss=round(hi.price+range*.12);
      out.takeProfits=[round(lo.price),round(lo.price-range*.5)];out.invalidation=`A sustained M15 close above ${round(hi.price)} weakens this bearish structure.`;
      out.reason='H4 and M15 structure are bearish. This is a watch zone derived from the latest confirmed swing leg, not an entry signal. Fibonacci is supporting context only.';
    }
  } else out.reason=`H4 is ${h4Bias}; M15 is ${m15Bias}. The timeframes do not provide aligned directional evidence. WAIT.`;
  return out;
}
async function analyze() {
  const entries=await Promise.all(Object.entries(TF).map(async ([tf,interval])=>[tf,await getCandles(interval)]));
  const candles=Object.fromEntries(entries), structures=Object.fromEntries(Object.entries(candles).map(([tf,c])=>[tf,marketStructure(c)]));
  const latest=candles.M15.at(-1), age=Math.max(0,Date.now()-latest.time), ageMin=Math.round(age/60000);
  // The provider's timestamp and candle interval are not proof of exchange-level real-time delivery.
  const freshness=ageMin<=20?'RECENT_PROVIDER_DATA':ageMin<=180?'DELAYED_OR_SESSION_GAP':'STALE_DATA';
  const plan=tradePlan(candles.M15,structures.H4.bias,structures.M15.bias);
  return {instrument:SYMBOL,source:'Twelve Data',retrievedAt:new Date().toISOString(),lastCandleTimeUTC:new Date(latest.time).toISOString(),dataAgeMinutes:ageMin,dataStatus:freshness,price:round(latest.c),candles:Object.fromEntries(Object.entries(candles).map(([k,v])=>[k,{count:v.length,lastTime:v.at(-1).t}])),bias:Object.fromEntries(Object.entries(structures).map(([k,v])=>[k,v.bias])),structure:Object.fromEntries(Object.entries(structures).map(([k,v])=>[k,{structureBreak:v.structureBreak||'Unavailable',liquiditySweep:v.liquiditySweep||'Unavailable',swingHigh:round(v.swingHigh?.price),swingLow:round(v.swingLow?.price)}])),chart:candles.M15.slice(-64).map(x=>({t:x.t,o:round(x.o),h:round(x.h),l:round(x.l),c:round(x.c)})),technical:{fvg:findFvgs(candles.M15),orderBlocks:findOrderBlocks(candles.M15)},plan,probability:'Probability not yet validated',limitations:['Swing and SMC labels are rule-based approximations, not institutional order-flow data.','Order-block and FVG detection is heuristic and must be visually validated.','Provider timestamp freshness does not guarantee executable broker pricing.','No historical strategy performance has been validated.']};
}
exports.analyze=analyze;
exports.getCandles=getCandles;
exports.handler=async()=>{try{return reply(200,await analyze());}catch(e){return reply(503,{error:errorMessage(e),dataStatus:'UNAVAILABLE',probability:'Probability not yet validated'});}};
