const assert=require('node:assert/strict'),handler=require('../api/rpc.js');
const env={url:process.env.BDK_APPS_SCRIPT_URL,key:process.env.BDK_BRIDGE_SECRET};
function request(body,method='POST',headers={host:'example.test','content-type':'application/json',origin:'https://example.test'}){return {body,method,headers};}
async function invoke(req){const data={headers:{}};const res={setHeader:(k,v)=>data.headers[k]=v,status(n){data.status=n;return this;},json(v){data.body=v;return this;}};await handler(req,res);return data;}
(async()=>{
 delete process.env.BDK_APPS_SCRIPT_URL;delete process.env.BDK_BRIDGE_SECRET;
 assert.equal((await invoke(request({method:'getMenu',args:['',true]}))).status,503);
 assert.equal((await invoke(request({method:'setup_',args:[]}))).status,400);
 assert.equal((await invoke(request({},'GET'))).status,405);
 assert.equal((await invoke(request({method:'getMenu',args:[]},'POST',{host:'example.test',origin:'https://bad.test','content-type':'application/json'}))).status,403);
 process.env.BDK_APPS_SCRIPT_URL='https://script.google.com/macros/s/test/exec';process.env.BDK_BRIDGE_SECRET='a'.repeat(64);
 const previous=global.fetch;
 global.fetch=async(url,options)=>{assert.equal(url,process.env.BDK_APPS_SCRIPT_URL);const b=JSON.parse(options.body);assert.equal(b.secret,'a'.repeat(64));assert.equal(b.method,'getMenu');return {ok:true,json:async()=>({ok:true,result:{available:30}})};};
 const out=await invoke(request({method:'getMenu',args:['',true]}));assert.equal(out.body.result.available,30);assert.equal(out.headers['Cache-Control'],'no-store, private');assert(!JSON.stringify(out).includes('a'.repeat(64)));
 global.fetch=previous;
 console.log('PASS: Vercel bridge config, request isolation, allowlist and server-only secret forwarding.');
})().finally(()=>{if(env.url===undefined)delete process.env.BDK_APPS_SCRIPT_URL;else process.env.BDK_APPS_SCRIPT_URL=env.url;if(env.key===undefined)delete process.env.BDK_BRIDGE_SECRET;else process.env.BDK_BRIDGE_SECRET=env.key;}).catch(e=>{console.error(e);process.exitCode=1;});
