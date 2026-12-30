const { reply, errorMessage } = require('../lib/shared');
exports.handler = async event => {
  if (event.httpMethod !== 'GET') return reply(405,{error:'GET required'});
  const base=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!base||!key)return reply(503,{configured:false,error:'Trade history storage is not connected yet. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Netlify after running the supplied Supabase schema.'});
  try{
    const u=new URL('/rest/v1/trade_ideas',base);u.search=new URLSearchParams({select:'*',order:'created_at.desc',limit:'200'});
    const r=await fetch(u,{headers:{apikey:key,authorization:`Bearer ${key}`}});if(!r.ok)throw new Error(`Supabase ${r.status}: ${await r.text()}`);
    return reply(200,{configured:true,ideas:await r.json()});
  }catch(e){return reply(503,{configured:true,error:errorMessage(e)});}
};
