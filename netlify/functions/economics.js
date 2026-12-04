const {reply,errorMessage,fetchJson,envMissing}=require('../lib/shared');
const SERIES={DGS10:'10-year Treasury yield',DFII10:'10-year inflation-indexed Treasury yield',DTWEXBGS:'Trade-weighted US dollar index',FEDFUNDS:'Effective federal funds rate',CPIAUCSL:'Consumer Price Index',UNRATE:'US unemployment rate'};
async function getSeries(id){
 const key=process.env.FRED_API_KEY;if(!key) throw new Error(envMissing('FRED_API_KEY'));
 const u=new URL('https://api.stlouisfed.org/fred/series/observations');u.search=new URLSearchParams({series_id:id,api_key:key,file_type:'json',sort_order:'desc',limit:'2'});
 const j=await fetchJson(u.toString());const valid=(j.observations||[]).filter(x=>x.value!=='.');
 return {id,label:SERIES[id],latest:valid[0]?Number(valid[0].value):null,observationDate:valid[0]?.date||null,previous:valid[1]?Number(valid[1].value):null,unit:id==='CPIAUCSL'?'index':'provider series units',source:'Federal Reserve Bank of St. Louis FRED'};
}
exports.handler=async()=>{try{if(!process.env.FRED_API_KEY)return reply(200,{status:'NOT_CONFIGURED',message:'FRED_API_KEY is optional. Add a free FRED API key to retrieve these official US economic series.',series:[]});const series=await Promise.all(Object.keys(SERIES).map(async id=>{try{return await getSeries(id)}catch(e){return{id,label:SERIES[id],error:errorMessage(e)}}}));return reply(200,{status:'AVAILABLE',source:'FRED',retrievedAt:new Date().toISOString(),series});}catch(e){return reply(503,{status:'UNAVAILABLE',error:errorMessage(e)});}};
