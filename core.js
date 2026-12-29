(function(root){'use strict';
/* ShopDrop core rules — shared by browser + server so edge cases behave the same.
   Money is ALWAYS integer minor units (QAR dirhams, 100 = QAR 1). */
var CURRENCY={QAR:2,USD:2,EUR:2,INR:2,JPY:0,KWD:3};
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
function shippingByVendor(items,products,freeOverMinor){
 var by={};(items||[]).forEach(function(l){var p=products.find(function(x){return x.id===l.productId;});
  if(p)by[p.vendorId]=(by[p.vendorId]||0)+(p.priceMinor!=null?p.priceMinor:toMinor(p.price))*l.qty;});
 var out={},total=0;
 Object.keys(by).forEach(function(v){var s=by[v]>=(freeOverMinor==null?20000:freeOverMinor)?0:1500;out[v]=s;total+=s;});
 return{byVendor:out,totalMinor:total};}
function totalsMinor(items,products,coupon,now){
 var subtotal=0,count=0,lines=[];
 (items||[]).forEach(function(l){var p=products.find(function(x){return x.id===l.productId;});if(!p)return;
  var unit=p.priceMinor!=null?p.priceMinor:toMinor(p.price);
  lines.push({productId:p.id,vendorId:p.vendorId,qty:l.qty,unitMinor:unit,lineMinor:unit*l.qty});
  subtotal+=unit*l.qty;count+=l.qty;});
 var c=couponDiscountMinor(coupon,subtotal,now||Date.now());
 var ship=count?shippingByVendor(items,products):{byVendor:{},totalMinor:0};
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
 var ok=['image/jpeg','image/png','image/webp','image/svg+xml'];
 if(type&&!ok.includes(type))return{ok:false,error:'only JPG/PNG/WebP/SVG images'};
 if(size&&size>5*1024*1024)return{ok:false,error:'image over 5MB — compress first'};
 if(name&&/\.(exe|sh|php|html?|js|map)$/i.test(name))return{ok:false,error:'unsafe file type'};
 if(size&&size>5*1024*1024)return{ok:false,error:'image over 5MB'};
 return{ok:true};}
function offAppPaymentFlag(text){return /\b(bank transfer|wire|western union|crypto|bitcoin|pay outside|whatsapp.*pay|gift card)\b/i.test(String(text||''));}
var api={CURRENCY:CURRENCY,toMinor:toMinor,fromMinor:fromMinor,formatMinor:formatMinor,
 normalizeEmail:normalizeEmail,normalizePhone:normalizePhone,validQty:validQty,mergeCarts:mergeCarts,
 TRANSITIONS:TRANSITIONS,canTransition:canTransition,couponDiscountMinor:couponDiscountMinor,
 shippingByVendor:shippingByVendor,totalsMinor:totalsMinor,paginate:paginate,truncate:truncate,
 safeImage:safeImage,offAppPaymentFlag:offAppPaymentFlag,graphemes:graphemes,validEmail:validEmail,
 validPassword:validPassword,clampBio:clampBio,dirFor:dirFor,formatDateTime:formatDateTime};
if(typeof module!=='undefined')module.exports=api;root.ShopDropCore=api;
})(typeof window!=='undefined'?window:globalThis);
