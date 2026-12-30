const webpush=require('web-push');
const {analyze,getCandles}=require('./analysis');
const {reply}=require('../lib/shared');
exports.config={schedule:'*/5 * * * *'};
async function db(path,options={}){
 const base=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!base||!key)throw new Error('Supabase trade storage is not configured.');
 const r=await fetch(`${base}/rest/v1/${path}`,{...options,headers:{apikey:key,authorization:`Bearer ${key}`,'content-type':'application/json',prefer:'resolution=ignore-duplicates,return=representation',...(options.headers||{})}});
 if(!r.ok)throw new Error(`Supabase ${r.status}: ${await r.text()}`);const t=await r.text();return t?JSON.parse(t):[];
}
function keyFor(m,p){return [m.instrument,p.setupType,p.direction,p.fvg?.formedAt,p.entryZone?.join('-')||'developing'].join('|');}
async function saveIdea(m){
 const p=m.plan;if(!p?.setupType)return null;
 const approved=p.action==='WATCH BUY'||p.action==='WATCH SELL';
 const row={signal_key:keyFor(m,p),instrument:m.instrument,direction:p.direction||null,setup_type:p.setupType,action:p.action,status:approved?'PENDING':'DEVELOPING',entry_low:p.entryZone?.[0]??null,entry_high:p.entryZone?.[1]??null,stop_loss:p.stopLoss??null,take_profit:p.takeProfits?.[0]??null,initial_price:m.price,h4_bias:m.bias.H4,h1_bias:m.bias.H1,m15_event:p.structureEvent,m5_event:p.m5StructureEvent||null,reason:p.reason,invalidation:p.invalidation||null,fvg_low:p.fvg?.low??null,fvg_high:p.fvg?.high??null,fvg_formed_at:p.fvg?.formedAt??null,last_checked_at:new Date().toISOString(),last_checked_price:m.price};
 const rows=await db('trade_ideas?on_conflict=signal_key',{method:'POST',body:JSON.stringify(row)});return rows[0]||null;
}
async function monitorOpenTrades(candle){
 const rows=await db('trade_ideas?status=in.(PENDING,ACTIVE)&select=*');let updated=0;
 for(const t of rows){let patch={last_checked_at:new Date().toISOString(),last_checked_price:candle.c};
  if(t.status==='PENDING'&&t.entry_low!=null&&t.entry_high!=null&&candle.h>=t.entry_low&&candle.l<=t.entry_high){patch.status='ACTIVE';patch.entry_triggered_at=new Date().toISOString();}
  else if(t.status==='ACTIVE'){
   const sl=t.stop_loss,tp=t.take_profit;let outcome=null;
   // Conservative same-candle handling: if both levels are touched, count SL first.
   if(sl!=null&&(t.direction==='bullish'?candle.l<=sl:candle.h>=sl))outcome='LOSS';
   else if(tp!=null&&(t.direction==='bullish'?candle.h>=tp:candle.l<=tp))outcome='WIN';
   if(outcome){patch.status='CLOSED';patch.outcome=outcome;patch.closed_at=new Date().toISOString();}
  }
  await db(`trade_ideas?id=eq.${t.id}`,{method:'PATCH',body:JSON.stringify(patch)});updated++;
 }
 return updated;
}
async function sendPush(alert){
 const required=['VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY'];if(required.some(k=>!process.env[k]))return 0;
 webpush.setVapidDetails(process.env.VAPID_SUBJECT||'mailto:admin@example.com',process.env.VAPID_PUBLIC_KEY,process.env.VAPID_PRIVATE_KEY);
 const subs=await db('push_subscriptions?select=*');let sent=0;
 for(const s of subs){if(s.last_alert_key===alert.key&&s.last_alert_at&&Date.now()-Date.parse(s.last_alert_at)<60*60*1000)continue;
  try{await webpush.sendNotification({endpoint:s.endpoint,keys:{p256dh:s.p256dh,auth:s.auth}},JSON.stringify({...alert,url:'/'}));await db(`push_subscriptions?endpoint=eq.${encodeURIComponent(s.endpoint)}`,{method:'PATCH',body:JSON.stringify({last_alert_key:alert.key,last_alert_at:new Date().toISOString()})});sent++;}
  catch(e){if(e.statusCode===404||e.statusCode===410)await db(`push_subscriptions?endpoint=eq.${encodeURIComponent(s.endpoint)}`,{method:'DELETE'});}
 }
 return sent;
}
exports.handler=async()=>{
 if(!process.env.SUPABASE_URL||!process.env.SUPABASE_SERVICE_ROLE_KEY||!process.env.TWELVEDATA_KEY)return{statusCode:200,body:JSON.stringify({skipped:true,missing:['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','TWELVEDATA_KEY'].filter(k=>!process.env[k])})};
 try{
  const market=await analyze();await saveIdea(market);
  const recent=await getCandles('15min',10),candle=recent.at(-1),monitored=await monitorOpenTrades(candle);
  const p=market.plan;let alert=null;
  if((p.action==='WATCH BUY'||p.action==='WATCH SELL')&&p.entryZone&&market.price>=p.entryZone[0]&&market.price<=p.entryZone[1])alert={key:`${p.action}_${p.entryZone.join('_')}`,title:`Gold ${p.action==='WATCH BUY'?'buy':'sell'} setup zone`,body:`XAU/USD ${market.price}. Review the saved setup and confirm broker pricing.`};
  const sent=alert?await sendPush(alert):0;
  return{statusCode:200,body:JSON.stringify({savedCandidate:Boolean(p.setupType),action:p.action,monitored, sent,marketPrice:market.price})};
 }catch(e){return{statusCode:500,body:JSON.stringify({error:e.message})};}
};
