/* Big Dawgs Kitchen: separate Cash App receipt watcher.
 * Install in a standalone Apps Script project owned by the actual receipt inbox.
 * Never deploy this project as a web app. No customer data or inbox access is exposed.
 */
function watcherConfig_(){
 const p=PropertiesService.getScriptProperties(),url=p.getProperty('KITCHEN_WEB_APP_URL'),secret=p.getProperty('RECEIPT_RELAY_SECRET');
 const inbox=String(Session.getEffectiveUser().getEmail()).toLowerCase();
 if(!/^[a-z0-9._%+-]+@gmail\.com$/.test(inbox)||!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url||'')||!(/^[a-f0-9]{64}$/.test(secret||'')))throw Error('Check the watcher account, KITCHEN_WEB_APP_URL and RECEIPT_RELAY_SECRET.');
 return {p,url,secret,inbox};
}
function sendRelay_(cfg,data){
 const payload=JSON.stringify({...data,inbox:cfg.inbox,issued:Date.now()});
 const signature=Utilities.computeHmacSha256Signature(payload,cfg.secret,Utilities.Charset.UTF_8).map(n=>('0'+(n&255).toString(16)).slice(-2)).join('');
 const response=UrlFetchApp.fetch(cfg.url,{method:'post',contentType:'application/json',payload:JSON.stringify({relay:'cashapp-v1',payload,signature}),muteHttpExceptions:true,followRedirects:true});
 if(response.getResponseCode()!==200)throw Error('Kitchen receipt connection failed. Verify the live /exec deployment.');
 let r;try{r=JSON.parse(response.getContentText());}catch(e){throw Error('Kitchen receipt connection failed. Verify the live /exec deployment.');}
 if(!r||r.ok!==true)throw Error('Kitchen receipt connection was rejected. Check your relay settings and latest deployment.');
 return r.result;
}
function initializeReceiptWatcher(){
 const cfg=watcherConfig_(),remote=sendRelay_(cfg,{action:'config'});
 if(!remote||typeof remote.enabled!=='boolean')throw Error('Invalid kitchen connection.');
 if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='scanReceiptInbox'))ScriptApp.newTrigger('scanReceiptInbox').timeBased().everyMinutes(1).create();
 console.log('Receipt watcher connected. Automatic matching '+(remote.enabled?'enabled.':'waiting for verified receipt settings.'));
}
function receiptSubject_(s){
 if(typeof s!=='string'||(s.match(/\{amount\}/g)||[]).length!==1||!/(received|sent you|paid you|payment from|payment received)/i.test(s))throw Error('Invalid received-payment template.');
 const pattern=s.split(/(\{amount\}|\{payer\})/).map(t=>t==='{amount}'?'\\$([0-9]{1,6}(?:\\.[0-9]{2})?)':t==='{payer}'?'[^$\\r\\n]{1,100}':t.replace(/[.*+?^$|[\]\\]/g,'\\$&')).join('');
 return new RegExp('^'+pattern+'$','i');
}
function actualSender_(from){const m=String(from).match(/<([^>]+)>/);return (m?m[1]:from).trim().toLowerCase();}
function authenticatedReceipt_(raw,sender,inbox){
 // Original Gmail delivery headers only, never a quoted body or a forwarded screenshot.
 const h=String(raw).split(/\r?\n\r?\n/)[0].replace(/\r?\n[ \t]+/g,' ');
 const auth=h.match(/^Authentication-Results:\s*mx\.google\.com;([^\r\n]*)/mi),delivered=h.match(/^Delivered-To:\s*([^\r\n]+)/mi),to=h.match(/^To:\s*([^\r\n]+)/mi);
 const recipients=to?to[1].toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g)||[]:[];
 const domain=sender.split('@')[1].replace(/\./g,'\\.');
 const dmarc=new RegExp('\\bdmarc=pass\\b[^;]*\\bheader\\.from='+domain+'(?:[;\\s]|$)','i');
 return Boolean(auth&&delivered&&delivered[1].trim().toLowerCase()===inbox&&recipients.includes(inbox)&&dmarc.test(auth[1])&&/\bdkim=pass\b/i.test(auth[1]));
}
function scanReceiptInbox(){
 const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;try{
  const cfg=watcherConfig_(),settings=sendRelay_(cfg,{action:'config'});
  if(!settings||settings.enabled!==true){console.log('Automatic matching is disabled in the kitchen dashboard.');return;}
  const sender=settings.sender,template=receiptSubject_(settings.template);
  if(typeof sender!=='string'||!(/^[a-z0-9._%+-]+@(?:[a-z0-9-]+\.)*(?:cash\.app|square\.com)$/.test(sender)))throw Error('Invalid verified sender.');
  let prior={};try{prior=JSON.parse(cfg.p.getProperty('RELAY_PROCESSED')||'{}');}catch(e){}
  const cutoff=Date.now()-3*86400000;
  prior=Object.fromEntries(Object.entries(prior).filter(([id,t])=>Number.isFinite(t)&&t>=cutoff).slice(-60));
  const threads=GmailApp.search('from:'+sender+' newer_than:2d -in:spam -in:trash',0,100);
  const messages=threads.flatMap(t=>t.getMessages()).sort((a,b)=>a.getDate().getTime()-b.getDate().getTime());
  let sent=0,confirmed=0,review=0;
  for(const msg of messages){
   const id=msg.getId(),received=msg.getDate().getTime();
   if(Object.prototype.hasOwnProperty.call(prior,id)||!(/^[a-zA-Z0-9_-]{1,100}$/.test(id))||received<cutoff||received>Date.now()+60000||actualSender_(msg.getFrom())!==sender)continue;
   const subject=String(msg.getSubject()).trim(),m=subject.match(template);
   if(!m||subject.length>300||!authenticatedReceipt_(msg.getRawContent(),sender,cfg.inbox))continue;
   const codes=[...new Set((String(msg.getPlainBody()).toUpperCase().match(/\bBDK-[A-F0-9]{12}\b/g)||[]))];
   if(codes.length!==1)continue;
   const cents=Math.round(Number(m[1])*100);if(!Number.isSafeInteger(cents)||cents<=0)continue;
   const result=sendRelay_(cfg,{action:'receipt',id,received,sender,subject,code:codes[0],cents});
   if(!result||!['Confirmed','Needs review','No matching order','Already confirmed','seen'].includes(result.outcome))throw Error('Unexpected receipt response.');
   prior[id]=received;prior=Object.fromEntries(Object.entries(prior).slice(-60));
   // Save progress on each accepted event; retry failed deliveries on the next scan.
   cfg.p.setProperty('RELAY_PROCESSED',JSON.stringify(prior));sent++;
   if(result.outcome==='Confirmed')confirmed++;else if(['Needs review','No matching order'].includes(result.outcome))review++;
  }
  cfg.p.setProperty('RELAY_PROCESSED',JSON.stringify(prior));
  console.log('Receipt check completed: '+sent+' submitted, '+confirmed+' confirmed, '+review+' require review.');
 }finally{lock.releaseLock();}
}
