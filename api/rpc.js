'use strict';
const METHODS=new Set(['getMenu','getOrder','createOrder','adminLogin','adminData','publishWeek','adminAction','adminConfigureReceipt','adminScan']);
function validEndpoint(s){
 try{const u=new URL(s);return u.protocol==='https:'&&u.hostname==='script.google.com'&&!u.port&&!u.username&&!u.password&&/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(u.pathname)&&!u.search&&!u.hash;}catch{return false;}
}
module.exports=async function handler(req,res){
 res.setHeader('Cache-Control','no-store, private');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');
 const send=(status,body)=>res.status(status).json(body);
 if(req.method!=='POST'){res.setHeader('Allow','POST');return send(405,{ok:false,error:'Method not allowed.'});}
 const origin=req.headers.origin;
 if(origin){try{if(new URL(origin).host!==req.headers.host)return send(403,{ok:false,error:'Request not allowed.'});}catch{return send(403,{ok:false,error:'Request not allowed.'});}}
 if(!String(req.headers['content-type']||'').toLowerCase().includes('application/json'))return send(415,{ok:false,error:'JSON request required.'});
 let body;
 try{body=typeof req.body==='string'?JSON.parse(req.body):req.body;if(!body||!METHODS.has(body.method)||!Array.isArray(body.args)||body.args.length>6)return send(400,{ok:false,error:'Invalid request.'});if(JSON.stringify(body).length>800000)return send(413,{ok:false,error:'Request is too large.'});}catch{return send(400,{ok:false,error:'Invalid request.'});}
 const endpoint=process.env.BDK_APPS_SCRIPT_URL,secret=process.env.BDK_BRIDGE_SECRET;
 if(!validEndpoint(endpoint)||!secret||!(/^[a-f0-9]{64}$/i.test(secret)))return send(503,{ok:false,error:'Online ordering is not connected yet. Please check back soon.'});
 try{
  const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({method:body.method,args:body.args,secret}),redirect:'follow',signal:AbortSignal.timeout(45000)});
  if(!response.ok)return send(502,{ok:false,error:'The kitchen service is unavailable. Please try again.'});
  const result=await response.json();
  if(!result||typeof result.ok!=='boolean')return send(502,{ok:false,error:'The kitchen service is unavailable. Please try again.'});
  return send(result.ok?200:400,result.ok?{ok:true,result:result.result}:{ok:false,error:String(result.error||'Kitchen request failed.').slice(0,300)});
 }catch(e){console.error('Kitchen upstream request failed',e?.name||'Error');return send(502,{ok:false,error:'The kitchen service is unavailable. Please try again.'});}
};
