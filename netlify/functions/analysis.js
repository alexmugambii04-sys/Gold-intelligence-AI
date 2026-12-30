const { reply, errorMessage, envMissing, fetchJson } = require('../lib/shared');
const SYMBOL = process.env.GOLD_SYMBOL || 'XAU/USD';
const TF = { H4: '4h', H1: '1h', M15: '15min', M5: '5min' };

async function getCandles(interval, outputsize = 250) {
  const key = process.env.TWELVEDATA_KEY;
  if (!key) throw new Error(envMissing('TWELVEDATA_KEY'));
  const url = new URL('https://api.twelvedata.com/time_series');
  url.search = new URLSearchParams({ symbol: SYMBOL, interval, outputsize: String(outputsize), apikey: key, timezone: 'UTC', format: 'JSON' });
  const json = await fetchJson(url.toString());
  if (json.status === 'error' || !Array.isArray(json.values) || !json.values.length) throw new Error(json.message || 'No candle data returned by Twelve Data. Check your plan, symbol and API quota.');
  const candles = json.values.map(v => ({ t:String(v.datetime), time:Date.parse(String(v.datetime).replace(' ','T')+(String(v.datetime).endsWith('Z')?'':'Z')), o:Number(v.open), h:Number(v.high), l:Number(v.low), c:Number(v.close), volume:v.volume==null?null:Number(v.volume) })).filter(x=>Number.isFinite(x.time)&&[x.o,x.h,x.l,x.c].every(Number.isFinite)).sort((a,b)=>a.time-b.time);
  if (candles.length < 60) throw new Error(`Only ${candles.length} valid ${interval} candles received; at least 60 are needed for major-swing analysis.`);
  return candles;
}
function atr(candles, period=14) {
  const xs=[]; for(let i=1;i<candles.length;i++){const c=candles[i],p=candles[i-1];xs.push(Math.max(c.h-c.l,Math.abs(c.h-p.c),Math.abs(c.l-p.c)));}
  const recent=xs.slice(-period); return recent.length?recent.reduce((a,b)=>a+b,0)/recent.length:0;
}
// Major pivots use a wider confirmation window and an ATR prominence filter.
// This deliberately ignores small internal fluctuations when labelling BOS/CHOCH.
function majorPivots(candles, window=4) {
  const volatility=atr(candles), minProminence=Math.max(volatility*0.65, 0.00001), rawH=[],rawL=[];
  for(let i=window;i<candles.length-window;i++){
    const part=candles.slice(i-window,i+window+1), c=candles[i];
    if(c.h===Math.max(...part.map(x=>x.h))&&part.filter(x=>x.h===c.h).length===1) rawH.push({index:i,price:c.h,time:c.t});
    if(c.l===Math.min(...part.map(x=>x.l))&&part.filter(x=>x.l===c.l).length===1) rawL.push({index:i,price:c.l,time:c.t});
  }
  const highs=rawH.filter(p=>{const left=candles.slice(Math.max(0,p.index-window*2),p.index),right=candles.slice(p.index+1,Math.min(candles.length,p.index+window*2+1));const base=Math.max(Math.min(...left.map(x=>x.l)),Math.min(...right.map(x=>x.l)));return p.price-base>=minProminence;});
  const lows=rawL.filter(p=>{const left=candles.slice(Math.max(0,p.index-window*2),p.index),right=candles.slice(p.index+1,Math.min(candles.length,p.index+window*2+1));const cap=Math.min(Math.max(...left.map(x=>x.h)),Math.max(...right.map(x=>x.h)));return cap-p.price>=minProminence;});
  return {highs,lows,window,minProminence};
}
function marketStructure(candles) {
  const pivots=majorPivots(candles), hs=pivots.highs.slice(-3),ls=pivots.lows.slice(-3);
  if(hs.length<2||ls.length<2)return {bias:'unclear',pivots,detail:'Not enough confirmed major swing highs and lows.'};
  const hh=hs.at(-1).price>hs.at(-2).price,hl=ls.at(-1).price>ls.at(-2).price,lh=hs.at(-1).price<hs.at(-2).price,ll=ls.at(-1).price<ls.at(-2).price;
  let bias=hh&&hl?'bullish':lh&&ll?'bearish':'mixed';
  const last=candles.at(-1),h=hs.at(-1),l=ls.at(-1);
  // Search recent completed candles so a valid BOS/CHOCH remains active during its later FVG retest.
  let event='NONE',eventDirection=null,brokenLevel=null,eventIndex=null;
  const scanStart=Math.max(1,candles.length-40);
  for(let i=scanStart;i<candles.length;i++){
    const eligibleH=pivots.highs.filter(p=>p.index<=i-4),eligibleL=pivots.lows.filter(p=>p.index<=i-4);
    if(eligibleH.length<2||eligibleL.length<2)continue;
    const hh0=eligibleH.at(-1).price>eligibleH.at(-2).price,hl0=eligibleL.at(-1).price>eligibleL.at(-2).price,lh0=eligibleH.at(-1).price<eligibleH.at(-2).price,ll0=eligibleL.at(-1).price<eligibleL.at(-2).price;
    const priorBias=hh0&&hl0?'bullish':lh0&&ll0?'bearish':'mixed',prev=candles[i-1],cur=candles[i];
    if(cur.c>eligibleH.at(-1).price&&prev.c<=eligibleH.at(-1).price){event=priorBias==='bearish'?'BULLISH_CHOCH':'BULLISH_BOS';eventDirection='bullish';brokenLevel=eligibleH.at(-1).price;eventIndex=i;}
    else if(cur.c<eligibleL.at(-1).price&&prev.c>=eligibleL.at(-1).price){event=priorBias==='bullish'?'BEARISH_CHOCH':'BEARISH_BOS';eventDirection='bearish';brokenLevel=eligibleL.at(-1).price;eventIndex=i;}
  }
  if(event==='BULLISH_CHOCH')bias='bullish';if(event==='BEARISH_CHOCH')bias='bearish';
  return {bias,pivots,swingHigh:h,swingLow:l,majorHighs:hs,majorLows:ls,event,eventDirection,brokenLevel,eventIndex,eventTime:eventIndex==null?null:candles[eventIndex].t,structureBreak:event==='NONE'?'No recent close beyond a confirmed major swing':`${event} of major level ${brokenLevel}`,lastClose:last.c,previousClose:candles.at(-2).c};
}
function findFvgs(candles, max=16) {
  const out=[];
  for(let i=2;i<candles.length;i++){
    const a=candles[i-2],b=candles[i-1],c=candles[i],baseAtr=atr(candles.slice(Math.max(0,i-20),i+1));
    const displacement=Math.abs(b.c-b.o)>=baseAtr*1.05;
    if(displacement&&c.l>a.h)out.push({type:'bullish',low:a.h,high:c.l,formedAt:c.t,index:i,displacement:true});
    if(displacement&&c.h<a.l)out.push({type:'bearish',low:c.h,high:a.l,formedAt:c.t,index:i,displacement:true});
  }
  return out.slice(-max).reverse();
}
function findOrderBlocks(candles) {
  const found=[];
  for(let i=3;i<candles.length-2;i++){const base=candles[i],next=candles.slice(i+1,i+4),r=Math.max(.00001,base.h-base.l),move=next.at(-1).c-base.c,range=next.reduce((m,x)=>Math.max(m,x.h-x.l),0);if(base.c<base.o&&move>r*1.8&&range>r*1.2)found.push({type:'bullish',low:base.l,high:base.h,formedAt:base.t,index:i});if(base.c>base.o&&move< -r*1.8&&range>r*1.2)found.push({type:'bearish',low:base.l,high:base.h,formedAt:base.t,index:i});}
  return found.slice(-10).reverse();
}
function round(x){return Number.isFinite(x)?Number(x.toFixed(2)):null;}
function overlapsZone(price,zone){return price>=zone.low&&price<=zone.high;}
function buildPlan(m15,m5,h4,h1) {
  const s15=marketStructure(m15),s5=marketStructure(m5),price=m15.at(-1).c,fvgs=findFvgs(m15,30),higher=[...h1.pivots.highs.slice(-3),...h1.pivots.lows.slice(-3),...h4.pivots.highs.slice(-3),...h4.pivots.lows.slice(-3)];
  const out={action:'WAIT',setupType:null,price:round(price),reason:'No complete M15 setup is confirmed. Wait for a major-structure event, its related displacement FVG, a retracement and the required M5 confirmation.',entryZone:null,stopLoss:null,takeProfits:[],invalidation:null,confirmation:'M15 setup + relevant displacement FVG retest + M5 CHOCH of the approach move.',higherTimeframeContext:{H4:h4.bias,H1:h1.bias},structureEvent:s15.event,majorSwingRule:'BOS/CHOCH are measured against confirmed major M15 swing points, not minor internal highs/lows.'};
  const event=s15.event,dir=event.includes('BULLISH')?'bullish':event.includes('BEARISH')?'bearish':null;
  if(!dir)return out;
  out.setupType=event.endsWith('BOS')?'CONTINUATION_CANDIDATE':'REVERSAL_CANDIDATE';out.direction=dir;
  const related=fvgs.find(f=>f.type===dir&&s15.eventIndex!=null&&f.index>=s15.eventIndex&&f.index<=s15.eventIndex+4);
  if(!related){out.reason=`${event} detected against a major M15 swing, but no qualifying displacement FVG linked to the move was found.`;return out;}
  const touched=overlapsZone(price,related)|| (dir==='bullish'?m15.at(-1).l<=related.high&&m15.at(-1).h>=related.low:m15.at(-1).h>=related.low&&m15.at(-1).l<=related.high);
  const m5Confirm=((dir==='bullish'&&s5.event==='BULLISH_CHOCH')||(dir==='bearish'&&s5.event==='BEARISH_CHOCH'))&&Boolean(s5.eventTime)&&Date.parse(s5.eventTime)>=Date.parse(related.formedAt)&&s5.eventIndex>=m5.length-13;
  const lastM15=m15.at(-1),m15Reaction=dir==='bullish'?(lastM15.c>lastM15.o&&lastM15.c>(related.low+related.high)/2):(lastM15.c<lastM15.o&&lastM15.c<(related.low+related.high)/2);
  const entryConfirmed=m5Confirm||m15Reaction;
  const entry=(related.low+related.high)/2,stop=dir==='bullish'?Math.min(related.low,s15.swingLow?.price??related.low)-atr(m15)*.15:Math.max(related.high,s15.swingHigh?.price??related.high)+atr(m15)*.15;
  const risk=Math.abs(entry-stop);if(!risk){out.reason='The calculated structural stop is not valid.';return out;}
  const target=dir==='bullish'?entry+risk*2:entry-risk*2;
  const opposing=higher.filter(p=>dir==='bullish'?p.price>entry:p.price<entry).sort((a,b)=>Math.abs(a.price-entry)-Math.abs(b.price-entry))[0];
  const room=opposing?Math.abs(opposing.price-entry):Infinity;
  const roomRatio=room/risk;
  const htfConflict=(dir==='bullish'&&(h4.bias==='bearish'||h1.bias==='bearish'))||(dir==='bearish'&&(h4.bias==='bullish'||h1.bias==='bullish'));
  out.fvg={type:related.type,low:round(related.low),high:round(related.high),formedAt:related.formedAt};out.m5StructureEvent=s5.event;out.entryConfirmationSource=m5Confirm?'M5 major-swing CHOCH':'M15 rejection/close away from FVG';out.higherTimeframeConflict=htfConflict;out.nearestOpposingHigherTimeframeLevel=opposing?round(opposing.price):null;out.availableRoomInR=Number.isFinite(roomRatio)?round(roomRatio):null;
  if(!touched){out.reason=`${event} of a major M15 swing created a ${dir} displacement FVG. Price has not retraced into that FVG yet; wait for the retest.`;return out;}
  if(!entryConfirmed){out.reason=`Price has returned to the M15 ${dir} displacement FVG, but M5 has not confirmed a CHOCH of the approach move. No entry approval yet.`;return out;}
  if(roomRatio<1.5){out.reason=`M15 structure and M5 confirmation are present, but a major opposing H1/H4 level leaves only ${round(roomRatio)}R of room. The setup is blocked because the available space is inadequate.`;return out;}
  out.action=dir==='bullish'?'WATCH BUY':'WATCH SELL';out.entryZone=[round(related.low),round(related.high)].sort((a,b)=>a-b);out.stopLoss=round(stop);out.takeProfits=[round(target)];out.reason=`${event} confirmed against a major M15 swing, followed by a displacement FVG retest and ${s5.event} on M5. H4 is ${h4.bias}; H1 is ${h1.bias}. Higher-timeframe disagreement is context, not an automatic rejection. The nearest opposing H1/H4 level leaves ${Number.isFinite(roomRatio)?round(roomRatio)+'R':'no detected nearby obstacle'} of room.`;out.invalidation=`A completed M15 close beyond the structural invalidation level near ${round(dir==='bullish'?s15.swingLow?.price: s15.swingHigh?.price)} invalidates the setup.`;out.confirmation=`M15 major-swing BOS/CHOCH + displacement-created FVG retest + ${m5Confirm?'M5 major-swing CHOCH':'M15 reaction candle'} confirmation. M5 is supporting evidence; M15 can confirm when its own reaction is clear.`;
  return out;
}
async function analyze() {
  const entries=await Promise.all(Object.entries(TF).map(async([tf,interval])=>[tf,await getCandles(interval)]));
  const candles=Object.fromEntries(entries),structures=Object.fromEntries(Object.entries(candles).map(([tf,c])=>[tf,marketStructure(c)]));
  const latest=candles.M15.at(-1),ageMin=Math.max(0,Math.round((Date.now()-latest.time)/60000)),freshness=ageMin<=20?'RECENT_PROVIDER_DATA':ageMin<=180?'DELAYED_OR_SESSION_GAP':'STALE_DATA';
  const plan=buildPlan(candles.M15,candles.M5,structures.H4,structures.H1);
  return {instrument:SYMBOL,source:'Twelve Data',retrievedAt:new Date().toISOString(),lastCandleTimeUTC:new Date(latest.time).toISOString(),dataAgeMinutes:ageMin,dataStatus:freshness,price:round(latest.c),candles:Object.fromEntries(Object.entries(candles).map(([k,v])=>[k,{count:v.length,lastTime:v.at(-1).t}])),bias:Object.fromEntries(Object.entries(structures).map(([k,v])=>[k,v.bias])),structure:Object.fromEntries(Object.entries(structures).map(([k,v])=>[k,{structureBreak:v.structureBreak||'Unavailable',event:v.event||'NONE',liquiditySweep:'Not evaluated',swingHigh:round(v.swingHigh?.price),swingLow:round(v.swingLow?.price),majorHighs:(v.majorHighs||[]).map(x=>round(x.price)),majorLows:(v.majorLows||[]).map(x=>round(x.price))}])),chart:candles.M15.slice(-64).map(x=>({t:x.t,o:round(x.o),h:round(x.h),l:round(x.l),c:round(x.c)})),technical:{fvg:findFvgs(candles.M15),orderBlocks:findOrderBlocks(candles.M15)},plan,probability:'Probability not yet validated',limitations:['BOS and CHOCH use confirmed major swing pivots with an ATR prominence filter; they are algorithmic approximations.','FVGs are only considered when the middle candle shows displacement; this is still OHLC-based, not institutional order-flow data.','M5 confirmation requires a major-swing CHOCH, so signals may be less frequent.','H1/H4 opposing levels can block a trade when available room is below 1.5R; directional disagreement alone does not block it.','Provider candles may differ from executable broker prices.','This strategy implementation requires replay/backtest validation before relying on its signals.']};
}
exports.analyze=analyze;exports.getCandles=getCandles;
exports.handler=async()=>{try{return reply(200,await analyze());}catch(e){return reply(503,{error:errorMessage(e),dataStatus:'UNAVAILABLE',probability:'Probability not yet validated'});}};
