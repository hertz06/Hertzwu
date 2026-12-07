import webpush from 'npm:web-push@3.6.7';
import {createClient} from 'npm:@supabase/supabase-js@2.49.4';
const env=(key:string)=>Deno.env.get(key)!;
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info'};
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='POST')return new Response(null,{status:405});
 const {action}=await req.json();
 if(action==='publicKey')return Response.json({key:env('VAPID_PUBLIC_KEY')},{headers:cors});
 if(!env('CRON_SECRET')||req.headers.get('authorization')!=='Bearer '+env('CRON_SECRET'))return new Response(null,{status:403});
 webpush.setVapidDetails(env('VAPID_SUBJECT'),env('VAPID_PUBLIC_KEY'),env('VAPID_PRIVATE_KEY'));
 const db=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'));
 const {data,error}=await db.rpc('planner_due');
 if(error)return new Response('Database error',{status:500});
 for(const {device,event,subscription} of data){
   const url=new URL(subscription.endpoint);
   if(url.protocol!=='https:'||url.port||url.username||url.password||!['web.push.apple.com','fcm.googleapis.com','updates.push.services.mozilla.com'].some(h=>url.hostname===h||url.hostname.endsWith('.'+h)))continue;
   const claim=await db.from('planner_deliveries').insert({device,event});
   if(claim.error){if(claim.error.code==='23505')continue;return new Response('Claim failed',{status:500})}
   try{await webpush.sendNotification(subscription,device,{TTL:300,timeout:5000})}
   catch(e){if([404,410].includes(e.statusCode))await db.from('planner_devices').delete().eq('id',device);else console.warn('Push failed',e.statusCode)}
 }
 return new Response('OK');
});
