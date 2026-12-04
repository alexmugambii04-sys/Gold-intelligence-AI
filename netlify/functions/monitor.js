const webpush=require('web-push');
const {analyze}=require('./analysis');
exports.config={schedule:'*/5 * * * *'};
async function db(path,options={}){const r=await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`,{...options,headers:{apikey:process.env.SUPABASE_SERVICE_ROLE_KEY,authorization:`Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,'content-type':'application/json',prefer:'return=representation',...(options.headers||{})}});if(!r.ok)throw new Error(`Supabase ${r.status}: ${await r.text()}`);return r.status===204?[]:r.json()}
exports.handler=async()=>{
 const required=['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY','TWELVEDATA_KEY'];const missing=required.filter(k=>!process.env[k]);if(missing.length)return{statusCode:200,body:JSON.stringify({skipped:true,missing})};
 try{
  webpush.setVapidDetails(process.env.VAPID_SUBJECT||'mailto:admin@example.com',process.env.VAPID_PUBLIC_KEY,process.env.VAPID_PRIVATE_KEY);
  const market=await analyze(),p=market.plan;let alert=null;
  if(p.action==='WATCH BUY'&&p.entryZone&&market.price>=p.entryZone[0]&&market.price<=p.entryZone[1])alert={key:`BUY_ZONE_${p.entryZone.join('_')}`,title:'Gold is in a potential buy watch zone',body:`XAU/USD ${market.price}. M15 confirmation is still required. This is not an entry signal.`};
  if(p.action==='WATCH SELL'&&p.entryZone&&market.price>=p.entryZone[0]&&market.price<=p.entryZone[1])alert={key:`SELL_ZONE_${p.entryZone.join('_')}`,title:'Gold is in a potential sell watch zone',body:`XAU/USD ${market.price}. M15 confirmation is still required. This is not an entry signal.`};
  if(!alert)return{statusCode:200,body:JSON.stringify({sent:0,reason:'No monitored condition triggered.'})};
  const subs=await db('push_subscriptions?select=*');let sent=0;
  for(const s of subs){if(s.last_alert_key===alert.key&&s.last_alert_at&&Date.now()-Date.parse(s.last_alert_at)<60*60*1000)continue;
   try{await webpush.sendNotification({endpoint:s.endpoint,keys:{p256dh:s.p256dh,auth:s.auth}},JSON.stringify({...alert,url:'/'}));await db(`push_subscriptions?endpoint=eq.${encodeURIComponent(s.endpoint)}`,{method:'PATCH',body:JSON.stringify({last_alert_key:alert.key,last_alert_at:new Date().toISOString()})});sent++;}
   catch(e){if(e.statusCode===404||e.statusCode===410)await db(`push_subscriptions?endpoint=eq.${encodeURIComponent(s.endpoint)}`,{method:'DELETE'});}
  }
  return{statusCode:200,body:JSON.stringify({sent,checked:subs.length,marketPrice:market.price,alert})};
 }catch(e){return{statusCode:500,body:JSON.stringify({error:e.message})};}
};
