(function(root){'use strict';
/* ShopDrop core rules — shared by browser + server so edge cases behave the same.
   Money is ALWAYS integer minor units (QAR dirhams, 100 = QAR 1). */
var CURRENCY={QAR:2,USD:2,EUR:2,INR:2,JPY:0,KWD:3};
var INDIA_STATES=['Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh','Goa','Gujarat','Haryana','Himachal Pradesh','Jharkhand','Karnataka','Kerala','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal','Delhi','Jammu and Kashmir','Ladakh','Puducherry','Chandigarh','Andaman and Nicobar','Dadra and Nagar Haveli and Daman and Diu','Lakshadweep'];
var ARTISAN_CATEGORIES=['Handmade','Artisan','Textiles & Weaving','Jewellery','Pottery & Ceramics','Woodwork','Paintings & Art','Metalwork','Leather Goods','Home Decor','Vintage','Grocery','Home','Fashion','Electronics','Beauty','Sports','Other'];
function validPin(pin){return /^[1-9][0-9]{5}$/.test(String(pin||'').trim());}
function validGstin(g){g=String(g||'').trim().toUpperCase();
 return !g||/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g);}
function maskId(v){v=String(v||'');return v.length<=4?'••••':'••••'+v.slice(-4);}
/* GST invoice math: price is GST-inclusive. Intra-state = CGST+SGST,
   inter-state = IGST. All integer paise. */
function gstBreakdown(totalMinor,ratePct,sellerState,buyerState){
 var rate=(ratePct==null?18:ratePct)/100;
 var taxable=Math.round(totalMinor/(1+rate));
 var tax=totalMinor-taxable;
 var intra=!sellerState||!buyerState||sellerState===buyerState;
 return{taxableMinor:taxable,taxMinor:tax,ratePct:ratePct==null?18:ratePct,
  cgstMinor:intra?Math.floor(tax/2):0,sgstMinor:intra?tax-Math.floor(tax/2):0,
  igstMinor:intra?0:tax,intraState:intra};}
function feeBreakdown(grossMinor,commissionPct){
 var commission=Math.floor(grossMinor*(commissionPct==null?10:commissionPct)/100);
 var gstOnFee=Math.floor(commission*18/100); // GST on marketplace commission
 return{grossMinor:grossMinor,commissionPct:commissionPct==null?10:commissionPct,
  commissionMinor:commission,gstOnCommissionMinor:gstOnFee,
  sellerReceivesMinor:grossMinor-commission-gstOnFee};}
function toMinor(major,currency){var d=CURRENCY[currency||'QAR'];if(d===undefined)d=2;return Math.round((Number(major)+Number.EPSILON)*Math.pow(10,d));}
function fromMinor(minor,currency){var d=CURRENCY[currency||'QAR'];if(d===undefined)d=2;return Number(minor)/Math.pow(10,d);}
function formatMinor(minor,currency){currency=currency||'QAR';var d=CURRENCY[currency];if(d===undefined)d=2;
 return currency+' '+(Number(minor)/Math.pow(10,d)).toFixed(d);}
function normalizeEmail(e){return String(e||'').trim().toLowerCase();}
function normalizePhone(p){return String(p||'').replace(/[\s()-]/g,'');}
function validQty(q,stock,perOrderCap){ // whole numbers only, 1..min(stock,cap)
 if(!Number.isInteger(q)||q<1)return{ok:false,error:'quantity must be a whole number of at least 1'};
 var cap=Math.min(stock==null?9999:stock,perOrderCap||20);
 if(stock!=null&&stock<=0)return{ok:false,error:'sold out'};
 if(q>cap)return{ok:false,error:'quantity exceeds available stock / per-order limit',cap:cap};
 return{ok:true,qty:q};}
function mergeCarts(guest,saved){var map={};
 (saved||[]).concat(guest||[]).forEach(function(l){if(!l||!l.productId)return;
  var q=Math.floor(Number(l.qty)||0);if(q<1)return;
  map[l.productId]=(map[l.productId]||0)+q;});
 return Object.keys(map).sort().map(function(id){return{productId:id,qty:map[id]};});}
/* Order status machine — only valid transitions, server is source of truth */
var TRANSITIONS={Placed:['Confirmed','Cancelled','PaymentPending'],
 PaymentPending:['Placed','Cancelled','PaymentFailed'],
 PaymentFailed:['PaymentPending','Cancelled'],
 Confirmed:['Packed','Cancelled'],Packed:['Shipped','Cancelled'],
 Shipped:['Delivered','Return requested'],Delivered:['Return requested','Completed'],
 'Return requested':['Returned','Delivered'],Returned:['Refunded'],Completed:[],Cancelled:[],Refunded:[]};
function canTransition(from,to){return (TRANSITIONS[from]||[]).includes(to);}
/* Coupon: expiry by server time, min spend, discount capped at eligible amount */
function couponDiscountMinor(coupon,subtotalMinor,now){
 if(!coupon)return{discountMinor:0,reason:'no coupon'};
 if(coupon.expiresAt&&now>coupon.expiresAt)return{discountMinor:0,reason:'coupon expired'};
 if(coupon.active===false)return{discountMinor:0,reason:'coupon inactive'};
 var min=coupon.minMinor!=null?coupon.minMinor:toMinor(coupon.min||0);
 if(subtotalMinor<min)return{discountMinor:0,reason:'below minimum spend'};
 var d=coupon.pct?Math.floor(subtotalMinor*coupon.pct/100):(coupon.amountMinor||0);
 d=Math.min(d,subtotalMinor); // total never below zero from discount
 return{discountMinor:d,freeShip:!!coupon.freeShip,reason:'ok'};}
/* Per-vendor shipping: each seller ships separately */
function shippingByVendor(items,products,freeOverMinor,shipMinor){
 var by={};(items||[]).forEach(function(l){var p=products.find(function(x){return x.id===l.productId;});
  if(p)by[p.vendorId]=(by[p.vendorId]||0)+(p.priceMinor!=null?p.priceMinor:toMinor(p.price))*l.qty;});
 var out={},total=0;
 Object.keys(by).forEach(function(v){var s=by[v]>=(freeOverMinor==null?20000:freeOverMinor)?0:(shipMinor==null?1500:shipMinor);out[v]=s;total+=s;});
 return{byVendor:out,totalMinor:total};}
function totalsMinor(items,products,coupon,now,shipOpts){shipOpts=shipOpts||{};
 var subtotal=0,count=0,lines=[];
 (items||[]).forEach(function(l){var p=products.find(function(x){return x.id===l.productId;});if(!p)return;
  var unit=p.priceMinor!=null?p.priceMinor:toMinor(p.price);
  lines.push({productId:p.id,vendorId:p.vendorId,qty:l.qty,unitMinor:unit,lineMinor:unit*l.qty});
  subtotal+=unit*l.qty;count+=l.qty;});
 var c=couponDiscountMinor(coupon,subtotal,now||Date.now());
 var ship=count?shippingByVendor(items,products,shipOpts.freeOverMinor,shipOpts.shipMinor):{byVendor:{},totalMinor:0};
 var shipping=c.freeShip?0:ship.totalMinor;
 return{subtotalMinor:subtotal,discountMinor:c.discountMinor,couponReason:c.reason,
  shippingMinor:shipping,shippingByVendor:c.freeShip?{}:ship.byVendor,
  totalMinor:Math.max(0,subtotal-c.discountMinor+shipping),items:count,lines:lines};}
/* Stable cursor pagination: sort by (sortKey,id), cursor = last id+key */
function paginate(list,opts){opts=opts||{};var limit=Math.min(Math.max(opts.limit||20,1),100);
 var sorted=list.slice().sort(function(a,b){
  var ka=opts.key?opts.key(a):0,kb=opts.key?opts.key(b):0;
  if(ka!==kb)return opts.desc?kb-ka:ka-kb;
  return String(a.id)<String(b.id)?-1:1;});
 var start=0;
 if(opts.cursor){var idx=sorted.findIndex(function(x){return String(x.id)===String(opts.cursor);});
  if(idx>=0)start=idx+1;}
 var page=sorted.slice(start,start+limit);
 return{items:page,nextCursor:start+limit<sorted.length?page[page.length-1].id:null,total:sorted.length};}
function graphemes(s){s=String(s||'');try{return Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(s),x=>x.segment);}catch(e){return Array.from(s);}}
function truncate(s,max){var g=graphemes(s);max=max||60;return g.length>max?g.slice(0,max-1).join('')+'…':String(s||'');}
function validEmail(e){e=normalizeEmail(e);if(!e)return{ok:false,error:'email is required',code:'email-required'};
 if(e.length>254||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))return{ok:false,error:'enter a valid email address',code:'bad-email'};return{ok:true,email:e};}
function validPassword(pw){if(typeof pw!=='string'||pw.length<10)return{ok:false,error:'password min 10 chars'};
 if(!pw.trim())return{ok:false,error:'password cannot be only spaces',code:'space-password'};
 if(pw.length>128)return{ok:false,error:'password too long (max 128)'};return{ok:true};}
function clampBio(b){return graphemes(String(b||'').trim()).slice(0,5000).join('');}
function dirFor(lang){return /^(ar|he|fa|ur)(-|$)/i.test(String(lang||''))?'rtl':'ltr';}
function formatDateTime(iso,locale,timeZone){var d=new Date(iso);if(isNaN(d))return'';
 try{return new Intl.DateTimeFormat(locale||undefined,{dateStyle:'medium',timeStyle:'short',timeZone:timeZone||undefined}).format(d);}
 catch(e){return d.toISOString();}}
function safeImage(name,size,type){ // upload guard: type + size, caller compresses
 var ok=['image/jpeg','image/png','image/webp'];
 if(type&&!ok.includes(type))return{ok:false,error:'only JPG/PNG/WebP images (SVG can carry scripts)'};
 if(size&&size>5*1024*1024)return{ok:false,error:'image over 5MB — compress first'};
 if(name&&/\.(exe|sh|php|html?|js|map)$/i.test(name))return{ok:false,error:'unsafe file type'};
 if(size&&size>5*1024*1024)return{ok:false,error:'image over 5MB'};
 return{ok:true};}
function offAppPaymentFlag(text){return /\b(bank transfer|wire|western union|crypto|bitcoin|pay outside|whatsapp.*pay|gift card)\b/i.test(String(text||''));}
/* Interruption checklist: call/alarm/banner/control-center/app-switch/screen-lock.
   Pure policy so it is unit-testable; app.js wires the browser events. */
function interruptionPolicy(o){o=o||{};var level=o.level==null?1:o.level;
 var lowPower=!!o.saveData||(!o.charging&&level<=0.2);
 var slow=!!o.saveData||/2g/.test(o.effectiveType||'');
 return{lowPower:lowPower,slowData:slow,reduceMotion:lowPower,
  deferRefresh:!!o.hidden||lowPower, // never defer checkout/order retry, only catalogue refresh
  timeoutMs:slow?30000:12000};}
function shouldLock(o){o=o||{};if(!o.enabled||o.hiddenAt==null)return false;
 return (o.now||Date.now())-o.hiddenAt>=(o.thresholdMs==null?60000:o.thresholdMs);}
var SECRET_FIELD=/pass(word)?|otp|one[-_ ]?time|token|secret|cvv|card|api[-_ ]?key/i;
function sanitizeDraft(obj){var out={};Object.keys(obj||{}).forEach(function(k){
 if(SECRET_FIELD.test(k))return; // passwords/OTP/cards NEVER persisted in drafts
 var v=obj[k];if(typeof v==='string')out[k]=v.slice(0,5000);
 else if(typeof v==='number'||typeof v==='boolean')out[k]=v;});return out;}
function dedupeQueue(q){var seen={},out=[];(q||[]).forEach(function(item){
 var k=item&&(item.idempotencyKey||item.id);if(k&&seen[k])return;if(k)seen[k]=1;out.push(item);});return out;}
function resumeActions(o){o=o||{};var a=[];
 if(o.pendingOrder)a.push('retry-order'); // same idempotency key, no double charge
 if((o.uploadQueue||[]).length)a.push('retry-uploads');
 if(o.checkoutDraft&&Object.keys(o.checkoutDraft).length)a.push('restore-checkout');
 if(o.authDraft&&Object.keys(o.authDraft).length)a.push('restore-auth');
 if(o.locked)a.push('unlock');return a;}
var api={CURRENCY:CURRENCY,interruptionPolicy:interruptionPolicy,shouldLock:shouldLock,
 sanitizeDraft:sanitizeDraft,dedupeQueue:dedupeQueue,resumeActions:resumeActions,toMinor:toMinor,fromMinor:fromMinor,formatMinor:formatMinor,
 normalizeEmail:normalizeEmail,normalizePhone:normalizePhone,validQty:validQty,mergeCarts:mergeCarts,
 TRANSITIONS:TRANSITIONS,canTransition:canTransition,couponDiscountMinor:couponDiscountMinor,
 shippingByVendor:shippingByVendor,totalsMinor:totalsMinor,paginate:paginate,truncate:truncate,
 safeImage:safeImage,offAppPaymentFlag:offAppPaymentFlag,graphemes:graphemes,validEmail:validEmail,
 validPassword:validPassword,clampBio:clampBio,dirFor:dirFor,formatDateTime:formatDateTime,
 INDIA_STATES:INDIA_STATES,ARTISAN_CATEGORIES:ARTISAN_CATEGORIES,validPin:validPin,
 validGstin:validGstin,maskId:maskId,gstBreakdown:gstBreakdown,feeBreakdown:feeBreakdown};
if(typeof module!=='undefined')module.exports=api;root.ShopDropCore=api;
})(typeof window!=='undefined'?window:globalThis);
