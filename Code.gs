/*
 * Big Dawgs Kitchen | Apps Script V8
 * Run setup_ once from the editor, while signed in as the kitchen account.
 * Only functions without a trailing underscore are callable via google.script.run.
 */
const CFG = Object.freeze({ owner:'bigdawkskitchen@gmail.com', cashTag:'$thecomedian420', cap:30, pickup:1800, delivery:2000, tz:'America/New_York' });
const WEEK = ['Week','Published at','Closes at','Service date','Service window','Main dish','Main side','Second sides (JSON)','Drinks (JSON)','Pickup address (private)','Delivery details','Photo file ID','State','Orders tab'];
const ORDER = ['Order code','Created at','Payment deadline','Status','Name','Email','Phone','Fulfillment','Street','City','State','ZIP','Plates','Selections (JSON)','Total USD','Payment confirmed','Paid at','Payment reference','Payment source','Status key hash','Confirmation email sent','Admin notes'];
const RECEIPT = ['Gmail message ID','Received at','Order code','Receipt amount USD','Result','Subject'];
const W = Object.freeze({id:0,published:1,closes:2,date:3,window:4,dish:5,mainSide:6,sides:7,drinks:8,pickup:9,delivery:10,photo:11,state:12,tab:13});
const O = Object.freeze({id:0,created:1,expires:2,status:3,name:4,email:5,phone:6,fulfill:7,street:8,city:9,state:10,zip:11,qty:12,choices:13,total:14,paid:15,paidAt:16,ref:17,source:18,key:19,notified:20,notes:21});
const prop_ = () => PropertiesService.getScriptProperties();
function doGet(e) {
  const t=HtmlService.createTemplateFromFile('Index');
  // The query values are supplied via contextual escaping in Index.html.
  t.route = e && e.parameter && e.parameter.admin === '1' ? 'admin' : 'customer';
  t.week = e && e.parameter ? String(e.parameter.week || '') : '';
  t.order = e && e.parameter ? String(e.parameter.order || '') : '';
  t.key = e && e.parameter ? String(e.parameter.key || '') : '';
  t.baseUrl = ScriptApp.getService().getUrl() || '';
  return t.evaluate().setTitle('Big Dawgs Kitchen | Weekly plates').addMetaTag('viewport','width=device-width, initial-scale=1');
}
// JSON bridge for the GitHub/Vercel website. Only the server holds BRIDGE_SECRET.
function doPost(e){
 const json=(value)=>ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
 try{
  const raw=e&&e.postData&&e.postData.contents;
  if(typeof raw!=='string'||raw.length>850000)return json({ok:false,error:'Invalid request.'});
  const q=JSON.parse(raw);
  if(q&&q.relay==='cashapp-v1')return json({ok:true,result:receiptRelay_(q)});
  const secret=prop_().getProperty('BRIDGE_SECRET');
  if(!secret||!(/^[a-f0-9]{64}$/i.test(secret))||!same_(String(q.secret||''),secret))return json({ok:false,error:'Kitchen connection is not configured.'});
  const handlers={getMenu,getOrder,createOrder,adminLogin,adminData,publishWeek,adminAction,adminConfigureReceipt,adminScan};
  if(!Object.prototype.hasOwnProperty.call(handlers,q.method)||!Array.isArray(q.args))return json({ok:false,error:'Unknown request.'});
  return json({ok:true,result:handlers[q.method](...q.args)});
 }catch(error){return json({ok:false,error:String(error&&error.message||'Kitchen request failed.').slice(0,300)});}
}
function owner_(){ if (String(Session.getEffectiveUser().getEmail()).toLowerCase() !== CFG.owner) throw Error('Run setup from '+CFG.owner+'.'); }
function setup_(){
  owner_();
  const p=prop_();
  if (!p.getProperty('BOOK_ID')) {
    const book=SpreadsheetApp.create('Big Dawgs Kitchen Orders');
    book.setSpreadsheetTimeZone(CFG.tz);
    const w=book.getSheets()[0]; w.setName('Weeks'); style_(w,WEEK);
    style_(book.insertSheet('Receipts'),RECEIPT);
    p.setProperty('BOOK_ID',book.getId());
  }
  if (!p.getProperty('ADMIN_HASH')) {
    const key=Utilities.getUuid().replace(/-/g,'')+Utilities.getUuid().replace(/-/g,'');
    p.setProperty('ADMIN_HASH',hash_(key)); console.log('Chef access code (keep private): '+key);
  } else console.log('Existing chef access code unchanged. Run resetAdminKey_ if lost.');
  if (!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='paymentWorker_'))
    ScriptApp.newTrigger('paymentWorker_').timeBased().everyMinutes(1).create();
  console.log('Spreadsheet: '+db_().getUrl());
}
function resetAdminKey_(){
  owner_(); const key=Utilities.getUuid().replace(/-/g,'')+Utilities.getUuid().replace(/-/g,'');
  prop_().setProperty('ADMIN_HASH',hash_(key)); console.log('New chef access code: '+key);
}
// Editor-only password change. Never expose this helper through the web app.
// Add NEW_CHEF_PASSWORD in Script Properties, run a temporary editor wrapper, then remove the wrapper.
function setAdminPassword_(){
  owner_();
  const p=prop_(), password=p.getProperty('NEW_CHEF_PASSWORD');
  if(typeof password!=='string'||password.length<16||password.length>128||password.trim()!==password)throw Error('Choose a private passphrase of 16 to 128 characters, without leading or trailing spaces.');
  const salt=Utilities.getUuid().replace(/-/g,'')+Utilities.getUuid().replace(/-/g,'');
  p.setProperty('ADMIN_HASH','v2:'+salt+':'+hash_(salt+':'+password));
  p.deleteProperty('NEW_CHEF_PASSWORD');
  console.log('Chef password updated. The previous access code is now invalid.');
}
function db_(){const id=prop_().getProperty('BOOK_ID'); if(!id)throw Error('Kitchen setup is not complete.'); return SpreadsheetApp.openById(id);}
function style_(sheet,headers){
  if(sheet.getMaxColumns()<headers.length) sheet.insertColumnsAfter(sheet.getMaxColumns(),headers.length-sheet.getMaxColumns());
  sheet.getRange(1,1,1,headers.length).setValues([headers]).setBackground('#1A1A1A').setFontColor('#F8EDE1').setFontWeight('bold').setWrap(true);
  sheet.setFrozenRows(1); sheet.setRowHeight(1,42); sheet.setColumnWidths(1,headers.length,150);
  if(headers===ORDER){
    sheet.setColumnWidth(O.email+1,240); sheet.setColumnWidth(O.street+1,240); sheet.setColumnWidth(O.choices+1,320);
    sheet.getRange(2,O.total+1,sheet.getMaxRows()-1,1).setNumberFormat('$0.00');
    sheet.getRange(2,O.zip+1,sheet.getMaxRows()-1,1).setNumberFormat('@');
    sheet.hideColumns(O.key+1); sheet.getRange(1,1,sheet.getMaxRows(),ORDER.length).createFilter();
  }
}
function hash_(s){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(s),Utilities.Charset.UTF_8).map(n=>('0'+(n&255).toString(16)).slice(-2)).join('');}
function same_(a,b){a=String(a||'');b=String(b||'');if(a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0;}
function admin_(key){
  const stored=prop_().getProperty('ADMIN_HASH')||'';
  if(typeof key!=='string'||key.length<16||key.length>128)throw Error('Invalid chef password.');
  const match=stored.match(/^v2:([a-f0-9]{64}):([a-f0-9]{64})$/i);
  const valid=match?same_(hash_(match[1]+':'+key),match[2]):key.length===64&&same_(hash_(key),stored);
  if(!valid)throw Error('Invalid chef password.');
}
function lock_(fn){const l=LockService.getScriptLock();l.waitLock(20000);try{return fn();}finally{try{SpreadsheetApp.flush();}finally{l.releaseLock();}}}
function rows_(s){return s.getLastRow()<2?[]:s.getRange(2,1,s.getLastRow()-1,s.getLastColumn()).getValues();}
function weekRows_(){return rows_(db_().getSheetByName('Weeks'));}
function week_(id){const all=weekRows_();const row=all.find(r=>r[W.id]===id);if(!row)throw Error('Weekly menu not found.');return row;}
function orders_(w){return db_().getSheetByName(w[W.tab]);}
function time_(value){return value instanceof Date?value.getTime():typeof value==='number'?value:new Date(value).getTime();}
function str_(v,max,label,required=true){if(typeof v!=='string')v='';v=v.trim();if((required&&!v)||v.length>max)throw Error('Check '+label+'.');return v;}
function safe_(s){return typeof s==='string'&&/^[\s]*[=+\-@]/.test(s)?"'"+s:s;}
function clean_(s){return typeof s==='string'&&/^'[\s]*[=+\-@]/.test(s)?s.slice(1):String(s||'');}
function list_(v,label){if(!Array.isArray(v))throw Error('Choose '+label+'.');const a=[...new Set(v.map(x=>str_(x,100,label)))];if(a.length<2||a.length>12)throw Error('Provide 2 to 12 '+label+'.');return a;}
function parsed_(value){return JSON.parse(String(value));}
function date_(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s))throw Error('Choose a service date.');const d=new Date(s+'T12:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==s)throw Error('Invalid service date.');return s;}
function metrics_(rs,now,exclude){let confirmed=0;for(const r of rs){if(r[O.id]!==exclude&&r[O.paid]===true&&r[O.status]==='Confirmed')confirmed+=Number(r[O.qty]);}return {confirmed,available:Math.max(0,CFG.cap-confirmed)};}
function publicWeek_(w,includePhoto){
  const now=Date.now(),m=metrics_(rows_(orders_(w)),now);
  let photo='';
  if(includePhoto&&w[W.photo])try{const blob=DriveApp.getFileById(String(w[W.photo])).getBlob();photo='data:image/jpeg;base64,'+Utilities.base64Encode(blob.getBytes());}catch(e){console.warn('Menu image unavailable');}
  return {id:w[W.id],published:time_(w[W.published]),closes:time_(w[W.closes]),date:weekDate_(w[W.date]),window:clean_(w[W.window]),dish:clean_(w[W.dish]),mainSide:clean_(w[W.mainSide]),sides:parsed_(w[W.sides]),drinks:parsed_(w[W.drinks]),deliveryDetails:clean_(w[W.delivery]),photo,capacity:CFG.cap,confirmed:m.confirmed,available:m.available,open:w[W.state]==='Open'&&now<time_(w[W.closes])};
}
function weekDate_(v){return v instanceof Date?Utilities.formatDate(v,CFG.tz,'yyyy-MM-dd'):String(v).replace(/^'/,'');}
function getMenu(id,includePhoto){const weeks=weekRows_();const w=id?weeks.find(r=>r[W.id]===id):weeks[weeks.length-1];return w?publicWeek_(w,includePhoto!==false):null;}
function status_(r){return r[O.status]==='Pending'&&time_(r[O.expires])<=Date.now()?'Closed':r[O.status];}
function publicOrder_(w,r){
 const confirmed=r[O.paid]===true&&r[O.status]==='Confirmed';
 const available=metrics_(rows_(orders_(w)),Date.now()).available;
 return {week:w[W.id],code:r[O.id],status:status_(r),confirmed,available,canPay:r[O.status]==='Pending'&&w[W.state]==='Open'&&Date.now()<time_(w[W.closes])&&available>=Number(r[O.qty]),qty:Number(r[O.qty]),total:Math.round(Number(r[O.total])*100),expires:time_(r[O.expires]),fulfillment:r[O.fulfill],date:weekDate_(w[W.date]),window:clean_(w[W.window]),dish:clean_(w[W.dish]),mainSide:clean_(w[W.mainSide]),choices:parsed_(r[O.choices]),pickupAddress:confirmed&&r[O.fulfill]==='Pickup'?clean_(w[W.pickup]):'',deliveryAddress:confirmed&&r[O.fulfill]==='Delivery'?[clean_(r[O.street]),clean_(r[O.city]),'MA '+clean_(r[O.zip])].join(', '):'',cashTag:CFG.cashTag};
}
function getOrder(weekId,code,key){
  if(!/^[a-f0-9]{64}$/.test(String(key))||!/^BDK-[A-F0-9]{12}$/.test(String(code)))throw Error('Invalid order link.');
  const w=week_(weekId),r=rows_(orders_(w)).find(x=>x[O.id]===code);
  if(!r||!same_(r[O.key],hash_(key)))throw Error('Order not found.');
  return publicOrder_(w,r);
}
function createOrder(input){
 if(!input||!/^([a-f0-9]{64})$/.test(String(input.key)))throw Error('Please reload the order page.');
 return lock_(()=>{
  const w=week_(input.week),sheet=orders_(w),rs=rows_(sheet),now=Date.now(),keyHash=hash_(input.key);
  const existing=rs.find(r=>same_(r[O.key],keyHash));if(existing)return publicOrder_(w,existing);
  if(w[W.state]!=='Open'||now>=time_(w[W.closes]))throw Error('Preorders have closed.');
  const name=str_(input.name,120,'your name'),email=str_(input.email,180,'email').toLowerCase(),phone=str_(input.phone,40,'phone');
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||phone.replace(/\D/g,'').length<10)throw Error('Enter a valid email and phone.');
  const fulfillment=input.fulfillment; if(!['Pickup','Delivery'].includes(fulfillment))throw Error('Choose pickup or delivery.');
  let street='',city='',zip='';
  if(fulfillment==='Delivery'){
    street=str_(input.street,220,'delivery street address');city=input.city;zip=str_(input.zip,10,'ZIP');
    if(!['Fall River','New Bedford'].includes(city)||!/^\d{5}$/.test(zip))throw Error('Delivery is available in Fall River and New Bedford, MA only.');
  }
  const choices=input.choices;if(!Array.isArray(choices)||choices.length<1||choices.length>CFG.cap)throw Error('Select at least one plate.');
  const sides=parsed_(w[W.sides]),drinks=parsed_(w[W.drinks]);
  const selected=choices.map(c=>{if(!c||!sides.includes(c.side)||!drinks.includes(c.drink))throw Error('Select a side and drink for each plate.');return {side:c.side,drink:c.drink};});
  if(rs.some(r=>clean_(r[O.email]).toLowerCase()===email&&['Pending','Review'].includes(r[O.status])&&time_(r[O.expires])>now))throw Error('You already have an unpaid order for this menu. Use your existing payment code or contact the kitchen.');
  const available=metrics_(rs,now).available;if(selected.length>available)throw Error('Only '+available+' plates are available now. Adjust your quantity.');
  let code;do{code='BDK-'+Utilities.getUuid().replace(/-/g,'').slice(0,12).toUpperCase();}while(rs.some(r=>r[O.id]===code));
  const expires=time_(w[W.closes]),total=selected.length*(fulfillment==='Pickup'?CFG.pickup:CFG.delivery);
  const r=[code,new Date(now),new Date(expires),'Pending',safe_(name),safe_(email),safe_(phone),fulfillment,safe_(street),city,fulfillment==='Delivery'?'MA':'',safe_(zip),selected.length,JSON.stringify(selected),total/100,false,'','','',keyHash,false,''];
  sheet.appendRow(r);return publicOrder_(w,r);
 });
}
function adminLogin(key){admin_(key);return true;}
function adminData(key,weekId){
 admin_(key);const all=weekRows_(),w=weekId?all.find(r=>r[W.id]===weekId):all[all.length-1],week=w?publicWeek_(w,false):null;
 const rs=w?rows_(orders_(w)):[];
 return {weeks:all.slice().reverse().map(r=>({id:r[W.id],date:weekDate_(r[W.date]),dish:clean_(r[W.dish]),state:r[W.state]})),week,
 sheetUrl:w?db_().getUrl()+'#gid='+orders_(w).getSheetId():db_().getUrl(),orders:rs.map(r=>({code:r[O.id],created:time_(r[O.created]),expires:time_(r[O.expires]),status:status_(r),name:clean_(r[O.name]),email:clean_(r[O.email]),phone:clean_(r[O.phone]),fulfillment:r[O.fulfill],address:[clean_(r[O.street]),clean_(r[O.city]),clean_(r[O.state]),clean_(r[O.zip])].filter(Boolean).join(', '),qty:Number(r[O.qty]),choices:parsed_(r[O.choices]),total:Math.round(Number(r[O.total])*100),paid:r[O.paid]===true,paidAt:r[O.paidAt]?time_(r[O.paidAt]):null,reference:clean_(r[O.ref]),source:clean_(r[O.source]),notes:clean_(r[O.notes])})),
 pickupAddress:w?clean_(w[W.pickup]):'',receiptEnabled:prop_().getProperty('RECEIPT_ENABLED')==='yes',receiptSender:prop_().getProperty('RECEIPT_SENDER')||'',lastScan:prop_().getProperty('LAST_SCAN')||'',receiptSubject:prop_().getProperty('RECEIPT_SUBJECT')||'',receiptInbox:prop_().getProperty('RECEIPT_RELAY_INBOX')||CFG.owner,receiptRelay:Boolean(prop_().getProperty('RECEIPT_RELAY_INBOX')),lastRelayCheck:prop_().getProperty('LAST_RELAY_CHECK')||''};
}
function publishWeek(key,input){
 admin_(key);return lock_(()=>{
  const days=Number(input.days);if(![5,6,7].includes(days))throw Error('Choose a 5, 6 or 7 day preorder window.');
  const date=date_(String(input.date||''));const now=Date.now(),closes=now+days*86400000;
  if(date<Utilities.formatDate(new Date(closes),CFG.tz,'yyyy-MM-dd'))throw Error('Service date must be on or after the preorder deadline.');
  const dish=str_(input.dish,140,'main dish'),mainSide=str_(input.mainSide,140,'main side'),sides=list_(input.sides,'second side choices'),drinks=list_(input.drinks,'drink choices'),window=str_(input.window,160,'pickup/delivery time window'),pickup=str_(input.pickupAddress,250,'private pickup address'),delivery=str_(input.deliveryDetails,200,'delivery details',false);
  if(!/fall\s+river/i.test(pickup)||!/(?:\bMA\b|massachusetts)/i.test(pickup))throw Error('Enter the full Fall River, MA pickup address.');
  const all=weekRows_();if(all.some(r=>r[W.state]==='Open'&&time_(r[W.closes])>now))throw Error('Close the current preorder window before publishing another.');
  if(all.some(r=>weekDate_(r[W.date])===date))throw Error('A menu already exists for this service date.');
  let photoId='';if(input.photo){
   const match=String(input.photo).match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
   if(!match||match[1].length>600000)throw Error('Choose a smaller JPEG photo.');
   const bytes=Utilities.base64Decode(match[1]);if((bytes[0]&255)!==255||(bytes[1]&255)!==216)throw Error('Invalid JPEG image.');
   photoId=DriveApp.createFile(Utilities.newBlob(bytes,'image/jpeg','BDK-'+date+'.jpg')).getId();
  }
  const id='week-'+date,tab='Orders '+date,b=db_();
  const s=b.insertSheet(tab);style_(s,ORDER);
  b.getSheetByName('Weeks').appendRow([id,new Date(now),new Date(closes),"'"+date,safe_(window),safe_(dish),safe_(mainSide),JSON.stringify(sides),JSON.stringify(drinks),safe_(pickup),safe_(delivery),photoId,'Open',tab]);
  return {id,link:(ScriptApp.getService().getUrl()||'')+'?week='+encodeURIComponent(id),sheetUrl:b.getUrl()+'#gid='+s.getSheetId()};
 });
}
function adminAction(key,weekId,code,action,data){
 admin_(key);let notify=null;
 const result=lock_(()=>{
  const w=week_(weekId),sheet=orders_(w),rs=rows_(sheet);
  if(action==='close'){const ws=db_().getSheetByName('Weeks'),i=weekRows_().findIndex(r=>r[W.id]===weekId);ws.getRange(i+2,W.state+1).setValue('Closed');if(time_(w[W.closes])>Date.now())ws.getRange(i+2,W.closes+1).setValue(new Date());return true;}
  const i=rs.findIndex(r=>r[O.id]===code);if(i<0)throw Error('Order not found.');const r=rs[i];
  if(action==='confirm'){
   if(r[O.status]==='Confirmed')return true;
   if(['Cancelled','Refunded'].includes(r[O.status]))throw Error('Cancelled or refunded orders cannot be confirmed.');
   const ref=str_(data&&data.reference,150,'Cash App transaction reference');const amount=Math.round(Number(data&&data.amount)*100);
   if(amount!==Math.round(Number(r[O.total])*100))throw Error('Payment amount must equal the order total.');
   const used=weekRows_().some(ww=>rows_(orders_(ww)).some(rr=>rr[O.id]!==code&&clean_(rr[O.ref])===ref));
   if(used)throw Error('That transaction reference has already been recorded.');
   confirmRow_(w,sheet,rs,i,ref,'Chef verified',Date.now());notify={week:weekId,code};return true;
  }
  if(action==='cancel'){
   if(r[O.paid]===true)throw Error('A paid order must be refunded in Cash App first. Use Record refund.');
   r[O.status]='Cancelled';r[O.notes]=safe_(str_(data&&data.note,250,'cancellation note',false));writeOrder_(sheet,i,r);return true;
  }
  if(action==='refund'){
   if(r[O.paid]!==true)throw Error('Only confirmed payments can be refunded here.');
   r[O.status]='Refunded';r[O.paid]=false;r[O.notes]=safe_('Refund recorded: '+str_(data&&data.note,200,'refund reference'));writeOrder_(sheet,i,r);return true;
  }
  throw Error('Unknown action.');
 });
 if(notify)try{sendConfirmation_(notify.week,notify.code);}catch(e){console.warn('Confirmation email pending retry');}
 return result;
}
function writeOrder_(sheet,i,r){
 const row=r.slice(); for(const j of [O.name,O.email,O.phone,O.street,O.city,O.state,O.zip,O.ref,O.source,O.notes])row[j]=safe_(clean_(row[j]));
 sheet.getRange(i+2,1,1,ORDER.length).setValues([row]);
}
function confirmRow_(w,sheet,rs,i,ref,source,paidAt){
 const r=rs[i];if(r[O.paid]===true)return;
 if(metrics_(rs,Date.now(),r[O.id]).available<Number(r[O.qty]))throw Error('Not enough slots remain. Review the payment and arrange a refund.');
 r[O.status]='Confirmed';r[O.paid]=true;r[O.paidAt]=new Date(paidAt);r[O.ref]=safe_(ref);r[O.source]=source;r[O.notes]='';
 writeOrder_(sheet,i,r);
}
function sendConfirmation_(weekId,code){
 // Keep notification delivery serial; it is retried by paymentWorker_ if MailApp fails.
 return lock_(()=>{
  const w=week_(weekId),s=orders_(w),rs=rows_(s),i=rs.findIndex(r=>r[O.id]===code);
  if(i<0)return;const r=rs[i];if(r[O.status]!=='Confirmed'||r[O.paid]!==true||r[O.notified]===true)return;
  const p=publicOrder_(w,r),location=p.fulfillment==='Pickup'?'Pickup address: '+p.pickupAddress:'Delivery: '+p.deliveryAddress;
  const menu=p.choices.map((c,j)=>'Plate '+(j+1)+': '+c.side+' + '+c.drink).join('\n');
  const body='Hi '+clean_(r[O.name])+',\n\nYour Big Dawgs Kitchen preorder is confirmed.\n\nOrder: '+code+'\n'+p.qty+' plate(s) | $'+(p.total/100).toFixed(2)+' paid\n'+p.dish+'\n'+p.mainSide+'\n'+menu+'\nDate: '+p.date+'\nTime: '+p.window+'\n'+location+'\n\nQuestions? '+CFG.owner;
  MailApp.sendEmail({to:clean_(r[O.email]),subject:'Big Dawgs Kitchen: order confirmed '+code,body,name:'Big Dawgs Kitchen',replyTo:CFG.owner});
  s.getRange(i+2,O.notified+1).setValue(true);
 });
}
// Configure only after examining a genuine, direct Cash App payment-received notice.
// The subject must use a literal {amount} placeholder and otherwise match exactly.
// Example structure (not a verified actual receipt): "Payment received: {amount}".
// To support payer names, {payer} is accepted only as a bounded non-dollar text span.
function adminConfigureReceipt(key,input){
 admin_(key);
 if(!input.enabled){prop_().setProperty('RECEIPT_ENABLED','no');return true;}
 const sender=str_(input.sender,180,'receipt sender').toLowerCase(),subject=str_(input.subject,200,'receipt subject template');
 if(!/^[a-z0-9._%+-]+@(?:[a-z0-9-]+\.)*(?:cash\.app|square\.com)$/.test(sender))throw Error('Use the exact verified Cash App receipt sender.');
 receiptRegex_(subject);
 if(!input.verified)throw Error('Verify the receipt format using a real payment before enabling.');
 prop_().setProperties({RECEIPT_SENDER:sender,RECEIPT_SUBJECT:subject,RECEIPT_ENABLED:'yes'});return true;
}
function receiptRegex_(s){
 if((s.match(/\{amount\}/g)||[]).length!==1||!/(received|sent you|paid you|payment from|payment received)/i.test(s))throw Error('Use a received-payment subject with exactly one {amount} placeholder.');
 let pattern=s.split(/(\{amount\}|\{payer\})/).map(t=>t==='{amount}'?'\\$([0-9]{1,6}(?:\\.[0-9]{2})?)':t==='{payer}'?'[^$\\r\\n]{1,100}':t.replace(/[.*+?^$|[\]\\]/g,'\\$&')).join('');
 return new RegExp('^'+pattern+'$','i');
}
function receiptFrom_(s){const m=String(s).match(/<([^>]+)>/);return (m?m[1]:s).trim().toLowerCase();}
function authHeader_(raw,sender){
 // Trust only the first Gmail-generated Authentication-Results header, not quoted messages.
 const h=String(raw).split(/\r?\n\r?\n/)[0].replace(/\r?\n[ \t]+/g,' ');
 const m=h.match(/^Authentication-Results:\s*mx\.google\.com;([^\r\n]*)/mi);if(!m)return false;
 const domain=sender.split('@')[1],escaped=domain.replace(/\./g,'\\.');
 const dmarc=new RegExp('\\bdmarc=pass\\b[^;]*\\bheader\\.from='+escaped+'(?:[;\\s]|$)','i');
 const delivered=h.match(/^Delivered-To:\s*([^\r\n]+)/mi);
 return Boolean(delivered&&delivered[1].trim().toLowerCase()===CFG.owner&&dmarc.test(m[1])&&/\bdkim=pass\b/i.test(m[1]));
}
function parseReceipt_(subject,body,template){
 const m=String(subject).trim().match(receiptRegex_(template));if(!m)return null;
 const codes=[...new Set((String(body).toUpperCase().match(/\bBDK-[A-F0-9]{12}\b/g)||[]))];
 if(codes.length!==1)return null;
 return {code:codes[0],cents:Math.round(Number(m[1])*100)};
}
// Configure this only in the kitchen editor. The relay key is separate from BRIDGE_SECRET.
function prepareReceiptRelay_(){
 owner_();const p=prop_(),inbox=String(p.getProperty('RECEIPT_RELAY_INBOX')||'').trim().toLowerCase();
 if(!/^[a-z0-9._%+-]+@gmail\.com$/.test(inbox)||inbox===CFG.owner)throw Error('Set RECEIPT_RELAY_INBOX to the authorized separate Gmail address.');
 p.setProperty('RECEIPT_RELAY_INBOX',inbox);
 let key=p.getProperty('RECEIPT_RELAY_SECRET');
 if(!/^[a-f0-9]{64}$/.test(key||'')){key=Utilities.getUuid().replace(/-/g,'')+Utilities.getUuid().replace(/-/g,'');p.setProperty('RECEIPT_RELAY_SECRET',key);}
 console.log('Receipt relay connection key (keep private): '+key);
}
function relaySignature_(payload,secret){return Utilities.computeHmacSha256Signature(payload,secret,Utilities.Charset.UTF_8).map(n=>('0'+(n&255).toString(16)).slice(-2)).join('');}
function receiptRelay_(request){
 owner_();const p=prop_(),secret=p.getProperty('RECEIPT_RELAY_SECRET'),inbox=p.getProperty('RECEIPT_RELAY_INBOX');
 if(!inbox||!secret||!(/^[a-f0-9]{64}$/.test(secret))||typeof request.payload!=='string'||request.payload.length>8000||typeof request.signature!=='string'||!(/^[a-f0-9]{64}$/.test(request.signature))||!same_(relaySignature_(request.payload,secret),request.signature))throw Error('Receipt relay is not authorized.');
 const q=JSON.parse(request.payload),now=Date.now();
 if(!q||q.inbox!==inbox||!Number.isSafeInteger(q.issued)||Math.abs(now-q.issued)>300000)throw Error('Receipt relay is not authorized.');
 const enabled=p.getProperty('RECEIPT_ENABLED')==='yes',sender=p.getProperty('RECEIPT_SENDER'),template=p.getProperty('RECEIPT_SUBJECT');
 if(q.action==='config'){
  p.setProperty('LAST_RELAY_CHECK',new Date(now).toISOString());
  return {enabled,sender:enabled?sender:'',template:enabled?template:''};
 }
 if(q.action!=='receipt'||!enabled||q.sender!==sender||typeof q.subject!=='string'||q.subject.length>300||typeof q.id!=='string'||!(/^[a-zA-Z0-9_-]{1,100}$/.test(q.id))||typeof q.code!=='string'||!(/^BDK-[A-F0-9]{12}$/.test(q.code))||!Number.isSafeInteger(q.cents)||q.cents<=0||!Number.isSafeInteger(q.received)||q.received>now+60000||q.received<now-3*86400000)throw Error('Receipt relay notice requires review.');
 const subject=q.subject.trim().match(receiptRegex_(template));
 if(!subject||Math.round(Number(subject[1])*100)!==q.cents)throw Error('Receipt relay amount or subject does not match.');
 // The authorized watcher validates the original message authentication before signing this event.
 const id='relay:'+hash_(inbox).slice(0,12)+':'+q.id;
 return {outcome:recordReceipt_(id,q.received,{code:q.code,cents:q.cents},q.subject,'Cash App email relay')};
}
// Both receipt paths use this same locked, idempotent capacity and exact-payment check.
function recordReceipt_(id,received,receipt,subject,source){
 return lock_(()=>{
  const log=db_().getSheetByName('Receipts');if(rows_(log).some(r=>r[0]===id))return 'seen';
  let outcome='No matching order';
  for(const w of weekRows_().slice().reverse()){
   const s=orders_(w),rs=rows_(s),i=rs.findIndex(r=>r[O.id]===receipt.code);if(i<0)continue;
   const r=rs[i];outcome='Needs review';
   if(r[O.status]==='Confirmed'){outcome='Already confirmed';break;}
   if(['Pending','Review'].includes(r[O.status])&&receipt.cents===Math.round(Number(r[O.total])*100)&&received>=time_(r[O.created])&&received<=Math.min(time_(r[O.expires]),time_(w[W.closes]))&&metrics_(rs,Date.now(),r[O.id]).available>=Number(r[O.qty])){
    confirmRow_(w,s,rs,i,'gmail:'+id,source,received);outcome='Confirmed';
   }else if(['Pending','Review'].includes(r[O.status])){
    r[O.status]='Review';r[O.notes]='Cash App notice requires review: amount, timing or capacity mismatch.';writeOrder_(s,i,r);
   }
   break;
  }
  log.appendRow([id,new Date(received),receipt.code,receipt.cents/100,outcome,safe_(String(subject).slice(0,300))]);return outcome;
 });
}
function adminScan(key){admin_(key);return paymentWorker_();}
function paymentWorker_(){
 owner_();let matched=0,review=0,scanned=0;
 const p=prop_();
 // A configured external inbox is scanned only by its separately authorized watcher.
 if(p.getProperty('RECEIPT_ENABLED')==='yes'&&!p.getProperty('RECEIPT_RELAY_INBOX')){
  const sender=p.getProperty('RECEIPT_SENDER'),template=p.getProperty('RECEIPT_SUBJECT');
  const prior=new Set(rows_(db_().getSheetByName('Receipts')).map(r=>r[0]));
  const threads=GmailApp.search('from:'+sender+' newer_than:2d -in:spam -in:trash',0,100);
  const messages=threads.flatMap(t=>t.getMessages()).filter(m=>!prior.has(m.getId())).sort((a,b)=>a.getDate().getTime()-b.getDate().getTime());
  for(const msg of messages){
   if(receiptFrom_(msg.getFrom())!==sender||!authHeader_(msg.getRawContent(),sender))continue;
   const receipt=parseReceipt_(msg.getSubject(),msg.getPlainBody(),template);if(!receipt)continue;
   const result=recordReceipt_(msg.getId(),msg.getDate().getTime(),receipt,msg.getSubject(),'Cash App email');
   if(result!=='seen'){scanned++;if(result==='Confirmed')matched++;else if(result!=='Already confirmed')review++;}
  }
 }
 // Retry unsent confirmation emails for confirmed orders only.
 for(const w of weekRows_().slice(-3))for(const r of rows_(orders_(w)))if(r[O.status]==='Confirmed'&&r[O.paid]===true&&r[O.notified]!==true)try{sendConfirmation_(w[W.id],r[O.id]);}catch(e){console.warn('Could not send confirmation');}
 p.setProperty('LAST_SCAN',new Date().toISOString());
 return {scanned,matched,review,enabled:p.getProperty('RECEIPT_ENABLED')==='yes'};
}
