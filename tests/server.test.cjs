const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),crypto=require('crypto');
const hmac=(s,k)=>Array.from(crypto.createHmac('sha256',k).update(s).digest());
const props=new Map(),sheets={},mail=[],logs=[],messages=[];
class Sheet {
 constructor(name,headers=[]){this.name=name;this.data=[headers];}
 getLastRow(){return this.data.length;}getLastColumn(){return this.data[0].length;}getSheetId(){return 5;}
 appendRow(r){this.data.push(r.slice());}
 getRange(row,col,n=1,m=1){const s=this;return {getValues(){return s.data.slice(row-1,row-1+n).map(r=>r.slice(col-1,col-1+m));},setValues(v){for(let i=0;i<n;i++){if(!s.data[row-1+i])s.data[row-1+i]=[];for(let j=0;j<m;j++)s.data[row-1+i][col-1+j]=v[i][j];}return this;},setValue(v){return this.setValues([[v]]);},setBackground(){return this},setFontColor(){return this},setFontWeight(){return this},setWrap(){return this},setNumberFormat(){return this},createFilter(){return this}};}
 getMaxRows(){return 100;}getMaxColumns(){return 26;}setFrozenRows(){}setRowHeight(){}setColumnWidths(){}setColumnWidth(){}hideColumns(){}insertColumnsAfter(){}
}
const book={getSheetByName:n=>sheets[n],getUrl:()=>'https://docs.google.com/spreadsheets/d/example/edit',insertSheet:n=>sheets[n]=new Sheet(n)};
const ctx=vm.createContext({console,Date,Math,JSON,Set,Number,String,Array,Object,RegExp,Error,Utilities:{getUuid:()=>crypto.randomUUID(),computeDigest:(_,s)=>Array.from(crypto.createHash('sha256').update(s).digest()),computeHmacSha256Signature:hmac,DigestAlgorithm:{SHA_256:'SHA_256'},Charset:{UTF_8:'UTF_8'},formatDate:(d)=>d.toISOString().slice(0,10)},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k),setProperty:(k,v)=>props.set(k,v),deleteProperty:k=>props.delete(k),setProperties:o=>Object.entries(o).forEach(([k,v])=>props.set(k,v))})},ContentService:{MimeType:{JSON:'application/json'},createTextOutput:text=>({setMimeType:()=>({text})})},SpreadsheetApp:{openById:()=>book,flush(){}},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},Session:{getEffectiveUser:()=>({getEmail:()=>'bigdawkskitchen@gmail.com'})},MailApp:{sendEmail:m=>mail.push(m)},GmailApp:{search:()=>[{getMessages:()=>messages}]},ScriptApp:{getService:()=>({getUrl:()=>'https://script.google.com/example/exec'})}});
vm.runInContext(fs.readFileSync(__dirname+'/../Code.gs','utf8'),ctx);
function run(expr){return vm.runInContext(expr,ctx);}
sheets.Weeks=new Sheet('Weeks',run('WEEK'));sheets.Receipts=new Sheet('Receipts',run('RECEIPT'));
props.set('BOOK_ID','fake');const key='a'.repeat(64);props.set('ADMIN_HASH',run('hash_("'+key+'")'));
const date=new Date(Date.now()+8*86400000).toISOString().slice(0,10);
const info={date,days:6,dish:'Beef Steak with Peppers & Onions',mainSide:'Yellow Rice with Gandules',sides:['Potato Salad','Macaroni Salad'],drinks:['Water','Coke','Sprite'],window:'12–4 PM',pickupAddress:'123 Example Street, Fall River, MA 02720',deliveryDetails:''};
const pub=ctx.publishWeek(key,info);assert.equal(pub.id,'week-'+date);
const w=pub.id;const get=()=>ctx.getMenu(w,false);
assert.equal(get().available,30);assert.equal(get().pickupAddress,undefined);
assert.throws(()=>ctx.adminData('bad',w),/Invalid chef/);
const base={week:w,name:'Test Customer',email:'test@example.com',phone:'5085550100',fulfillment:'Pickup',choices:[{side:'Potato Salad',drink:'Water'}]};
const create=(n,over={})=>ctx.createOrder({...base,email:'test'+n+'@example.com',key:n.toString(16).padStart(64,'0'),...over});
const a=create(1);assert.equal(a.total,1800);assert.equal(a.pickupAddress,'');assert.equal(get().available,30);assert.equal(create(1).code,a.code);
assert.throws(()=>ctx.getOrder(w,a.code,'b'.repeat(64)),/Order not found/);
assert.throws(()=>create(2,{fulfillment:'Delivery',city:'Boston',street:'123 Test',zip:'02110'}),/Delivery is available/);
const b=create(2,{fulfillment:'Delivery',city:'New Bedford',street:'10 Example',zip:'02740',choices:[{side:'Macaroni Salad',drink:'Coke'},{side:'Potato Salad',drink:'Sprite'}]});
assert.equal(b.total,4000);assert.equal(get().available,30);
assert.throws(()=>ctx.adminAction(key,w,a.code,'confirm',{reference:'manual1',amount:19}),/Payment amount/);
ctx.adminAction(key,w,a.code,'confirm',{reference:'manual1',amount:18});assert.equal(get().available,29);
const paid=ctx.getOrder(w,a.code,'1'.padStart(64,'0'));assert.equal(paid.confirmed,true);assert.match(paid.pickupAddress,/Fall River/);assert.equal(mail.length,1);
assert.equal(ctx.getOrder(w,b.code,'2'.padStart(64,'0')).pickupAddress,'');
ctx.adminConfigureReceipt(key,{enabled:true,sender:'receipts@cash.app',subject:'{payer} sent you {amount}',verified:true});
function receipt(id,code,amount,auth=true){return {getId:()=>id,getFrom:()=>'<receipts@cash.app>',getRawContent:()=> 'Delivered-To: bigdawkskitchen@gmail.com\r\nAuthentication-Results: mx.google.com; dkim='+(auth?'pass':'fail')+'; dmarc='+(auth?'pass':'fail')+' header.from=cash.app\r\n\r\n',getSubject:()=> 'Customer sent you $'+amount,getPlainBody:()=> 'Note: '+code,getDate:()=>new Date()};}
messages.push(receipt('m1',b.code,'40.00',false));assert.equal(ctx.adminScan(key).matched,0);assert.equal(get().available,29);
messages.push(receipt('m2',b.code,'40.00'));assert.equal(ctx.adminScan(key).matched,1);assert.equal(get().available,27);assert.equal(ctx.adminScan(key).matched,0);
assert.equal(ctx.getOrder(w,b.code,'2'.padStart(64,'0')).deliveryAddress,'10 Example, New Bedford, MA 02740');
const wrong=create(3);messages.push(receipt('m3',wrong.code,'20.00'));assert.equal(ctx.adminScan(key).review,1);assert.equal(get().available,27);
const last=create(4,{choices:Array.from({length:27},()=>({side:'Potato Salad',drink:'Water'}))});const extra=create(5);
assert.equal(get().available,27);ctx.adminAction(key,w,last.code,'confirm',{reference:'manual2',amount:486});assert.equal(get().available,0);
assert.throws(()=>ctx.adminAction(key,w,extra.code,'confirm',{reference:'manual3',amount:18}),/Not enough slots/);
messages.push(receipt('m4',extra.code,'18.00'));assert.equal(ctx.adminScan(key).review,1);assert.equal(get().confirmed,30);
assert.equal(ctx.getOrder(w,extra.code,'5'.padStart(64,'0')).confirmed,false);assert.equal(ctx.getOrder(w,extra.code,'5'.padStart(64,'0')).pickupAddress,'');
assert.throws(()=>create(6),/Only 0 plates/);
ctx.adminAction(key,w,last.code,'refund',{note:'Refund receipt'});assert.equal(get().available,27);
// Separate inbox: relay secret is distinct from the website bridge secret and the inbox is privately configured.
const relayInbox='receipt.test@gmail.com',relaySecret='c'.repeat(64),bridgeSecret='d'.repeat(64);
props.set('RECEIPT_RELAY_INBOX',relayInbox);props.set('RECEIPT_RELAY_SECRET',relaySecret);props.set('BRIDGE_SECRET',bridgeSecret);
const relayOrder=create(7),spoofOrder=create(8),otherInboxOrder=create(9),reviewOrder=create(10);
function relayPayload(data,secret=relaySecret){const payload=JSON.stringify({inbox:relayInbox,issued:Date.now(),...data});return {relay:'cashapp-v1',payload,signature:crypto.createHmac('sha256',secret).update(payload).digest('hex')};}
const post=q=>JSON.parse(ctx.doPost({postData:{contents:JSON.stringify(q)}}).text);
assert.equal(post(relayPayload({action:'config'})).result.enabled,true);
assert.equal(post(relayPayload({action:'config'},bridgeSecret)).ok,false);
assert.equal(post(relayPayload({action:'config',inbox:'wrong@example.com'})).ok,false);
assert.equal(post(relayPayload({action:'config',issued:Date.now()-3600000})).ok,false);
const bad=relayPayload({action:'receipt',id:'bad',received:Date.now(),sender:'receipts@cash.app',code:relayOrder.code,cents:1800,subject:'Customer sent you $18.00'});bad.payload=bad.payload.replace('1800','2000');assert.equal(post(bad).ok,false);
assert.equal(post(relayPayload({action:'receipt',id:'badamount',received:Date.now(),sender:'receipts@cash.app',code:relayOrder.code,cents:2000,subject:'Customer sent you $18.00'})).ok,false);
assert.equal(get().available,27);
const watcherProps=new Map([['KITCHEN_WEB_APP_URL','https://script.google.com/macros/s/test-deployment/exec'],['RECEIPT_RELAY_SECRET',relaySecret]]),watcherMessages=[],triggerHandlers=[];let submitted=0;
const watcher=vm.createContext({console,Date,Math,JSON,Set,Number,String,Array,Object,RegExp,Error,Utilities:{computeHmacSha256Signature:hmac,Charset:{UTF_8:'UTF_8'}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>watcherProps.get(k),setProperty:(k,v)=>watcherProps.set(k,v)})},Session:{getEffectiveUser:()=>({getEmail:()=>relayInbox})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},ScriptApp:{getProjectTriggers:()=>triggerHandlers.map(handler=>({getHandlerFunction:()=>handler})),newTrigger:handler=>({timeBased:()=>({everyMinutes:()=>({create:()=>triggerHandlers.push(handler)})})})},GmailApp:{search:()=>[{getMessages:()=>watcherMessages}]},UrlFetchApp:{fetch:(url,opts)=>{const q=JSON.parse(opts.payload);if(JSON.parse(q.payload).action==='receipt')submitted++;const r=post(q);return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(r)};}}});
vm.runInContext(fs.readFileSync(__dirname+'/../receipt-watcher/Code.gs','utf8'),watcher);
watcher.initializeReceiptWatcher();watcher.initializeReceiptWatcher();assert.equal(triggerHandlers.length,1);
const externalReceipt=(id,order,amount,auth=true,inbox=relayInbox)=>({getId:()=>id,getFrom:()=>'<receipts@cash.app>',getRawContent:()=> 'Delivered-To: '+inbox+'\r\nTo: '+inbox+'\r\nAuthentication-Results: mx.google.com; dkim='+(auth?'pass':'fail')+'; dmarc='+(auth?'pass':'fail')+' header.from=cash.app\r\n\r\n',getSubject:()=> 'Customer sent you $'+amount,getPlainBody:()=> 'Note: '+order.code,getDate:()=>new Date()});
watcherMessages.push(externalReceipt('r1',relayOrder,'18.00'),externalReceipt('r2',spoofOrder,'18.00',false),externalReceipt('r3',otherInboxOrder,'18.00',true,'wrong@gmail.com'),externalReceipt('r4',reviewOrder,'20.00'));
watcher.scanReceiptInbox();assert.equal(submitted,2);assert.equal(get().available,26);assert.equal(ctx.getOrder(w,relayOrder.code,'7'.padStart(64,'0')).confirmed,true);assert.equal(ctx.getOrder(w,spoofOrder.code,'8'.padStart(64,'0')).confirmed,false);assert.equal(ctx.getOrder(w,otherInboxOrder.code,'9'.padStart(64,'0')).confirmed,false);assert.equal(ctx.getOrder(w,reviewOrder.code,'a'.padStart(64,'0')).status,'Review');
watcher.scanReceiptInbox();assert.equal(submitted,2);assert.equal(get().available,26);
watcherProps.delete('RELAY_PROCESSED');watcher.scanReceiptInbox();assert.equal(submitted,4);assert.equal(get().available,26);assert.equal(sheets.Receipts.data.filter(r=>String(r[0]).startsWith('relay:')).length,2);
ctx.adminScan(key);assert.ok(mail.some(m=>m.body.includes(relayOrder.code)));
ctx.adminConfigureReceipt(key,{enabled:false});watcher.scanReceiptInbox();assert.equal(submitted,4);
console.log('PASS: signed secondary Gmail receipt relay, inbox and signature checks, direct payment authentication, duplicate replay, exact amount, notification and disabled matching.');
ctx.adminAction(key,w,'','close',{});assert.equal(get().open,false);assert.throws(()=>create(6),/Preorders have closed/);
// Existing code remains valid until an editor-only password change.
assert.equal(ctx.adminLogin(key),true);
props.set('NEW_CHEF_PASSWORD','too-short');assert.throws(()=>ctx.setAdminPassword_(),/16 to 128/);assert.equal(ctx.adminLogin(key),true);
const pass='random test words for mock only';props.set('NEW_CHEF_PASSWORD',pass);
ctx.setAdminPassword_();assert.equal(props.has('NEW_CHEF_PASSWORD'),false);assert.match(props.get('ADMIN_HASH'),/^v2:[a-f0-9]{64}:[a-f0-9]{64}$/);assert.ok(!props.get('ADMIN_HASH').includes(pass));
assert.equal(ctx.adminLogin(pass),true);assert.ok(ctx.adminData(pass,w));assert.throws(()=>ctx.adminLogin(key),/Invalid chef password/);assert.throws(()=>ctx.adminLogin(pass+'!'),/Invalid chef password/);
console.log('PASS: 30 paid slots; unpaid capacity; pricing; city checks; per-plate choices; idempotency; pickup privacy; admin auth; exact amount; authenticated receipt; duplicate receipt; ambiguous receipt; over-capacity; refund; close.');
