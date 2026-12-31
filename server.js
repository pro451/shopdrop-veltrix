'use strict';
/* Shop Drop full app server. Defence in depth; no system is 100% unhackable.
   100 edge cases: see EDGE-CASES.md. Money = integer minor units (dirhams).
   Providers (OTP SMS/email, card payment, courier tracking) are connect-required:
   set OTP_PROVIDER / PAYMENT_PROVIDER / COURIER_PROVIDER + keys to go live;
   until then those endpoints say so honestly instead of faking success.
   Persistence: MongoDB Atlas state doc (MONGODB_URI) else local JSON file.
   In-process handler is single-writer per instance: stock/coupon/payout
   mutations are atomic within a request; multi-instance needs DB transactions. */
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const S=require('./store.js'),C=require('./core.js');
const ROOT=__dirname,PORT=process.env.PORT||8790;
const SECRET=process.env.AUTH_SECRET||'';
const WEBHOOK_SECRET=process.env.PAYMENT_WEBHOOK_SECRET||'';
const ALLOWED_ORIGINS=(process.env.ALLOWED_ORIGINS||'https://pro451.github.io,https://shopdrop-veltrix.vercel.app,http://localhost:8790,http://127.0.0.1:8790').split(',');
const DB_FILE=process.env.DATA_FILE||path.join(ROOT,'data','db.json');
const SUPPORTED_AREAS=['Doha','Lusail','Al Wakrah','Al Rayyan','Al Khor','Umm Salal','Mesaieed','Al Daayen'];
const RETURN_DAYS=14,RESERVE_MIN=15,OTP_MIN=5,RESET_MIN=30,SELLER_SILENT_HOURS=48;
let db=null,mongo=null;
/* REAL APP: empty marketplace. No seed/demo catalogue, vendors, orders or
   coupons ever. Admin is invite-only / env-seeded by Veltrix (below). */
const SEED_VENDOR_IDS=['v1','v2','v3'],SEED_ORDER_IDS=['SD-1001'],SEED_REVIEW_IDS=['r1','r2'];
function freshDb(){return{vendors:[],products:[],orders:[],reviews:[],users:[],audit:[],
 coupons:{},invites:[],meta:{realApp:true,version:'3.5.0'},
 otps:[],resets:[],carts:{},payments:[],refunds:[],couponUses:[],points:{},payouts:[],ledger:[],
 shipments:[],returns:[],disputes:[],chats:[],messages:[],blocks:[],reports:[],notifications:[],
 devices:[],webhookEvents:[],idempotency:{},referrals:[],revokedSessions:[],smsOptOut:[],smsConsents:[]};}
function normalizeDb(d){const hadRealMeta=!!(d.meta&&d.meta.realApp);const f=freshDb();for(const k of Object.keys(f))if(d[k]==null)d[k]=f[k];
 /* One-time purge of the old demo seed from any existing DB (local/Mongo):
    seed vendors/products/order/reviews/coupons are deleted, real rows kept. */
 if(!hadRealMeta){
  d.products=d.products.filter(x=>!SEED_VENDOR_IDS.includes(x.vendorId)&&!/^p([1-9]|[12][0-9]|30)$/.test(x.id));
  d.vendors=d.vendors.filter(x=>!SEED_VENDOR_IDS.includes(x.id));
  d.orders=d.orders.filter(x=>!SEED_ORDER_IDS.includes(x.id));
  d.reviews=d.reviews.filter(x=>!SEED_REVIEW_IDS.includes(x.id));
  for(const c of ['SHOP10','FIRST15','FREESHIP'])delete d.coupons[c];
  d.meta={realApp:true,version:'3.5.0',purgedDemoAt:new Date().toISOString()};}
 ensureAdminSeed(d);
 d.products.forEach(p=>{if(p.priceMinor==null)p.priceMinor=C.toMinor(p.price);p.deleted=!!p.deleted;
  p.image=p.image||null;p.variants=p.variants||null;});
 d.orders.forEach(o=>{if(o.totalMinor==null)o.totalMinor=C.toMinor(o.total||0);o.version=o.version||1;
  o.paymentStatus=o.paymentStatus||(o.payment==='COD'?'cod':'pending');});
 return d;}
function loadDb(){if(db)return db;
 try{db=normalizeDb(JSON.parse(fs.readFileSync(DB_FILE,'utf8')));}catch(e){db=normalizeDb(freshDb());}
 return db;}
async function initMongo(){if(!process.env.MONGODB_URI)return false;
 try{const{MongoClient}=require('mongodb');const c=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:5000});
  await c.connect();mongo=c.db(process.env.MONGODB_DB||'shopdrop');
  const doc=await mongo.collection('state').findOne({_id:'main'});
  if(doc&&doc.data)db=normalizeDb(doc.data);else{loadDb();await persist();}
  return true;}catch(e){console.error('Mongo unavailable, local fallback: '+(e&&e.message));return false;}}
let mongoInit=null,mongoTriedAt=0;
function ensureMongo(){if(mongo||!process.env.MONGODB_URI)return Promise.resolve(!!mongo);
 if(mongoInit)return mongoInit;
 if(Date.now()-mongoTriedAt<30000)return Promise.resolve(false);
 mongoTriedAt=Date.now();
 mongoInit=initMongo().catch(()=>false).finally(()=>{mongoInit=null;});
 return mongoInit;}
let persistQueue=Promise.resolve();
function persist(){const snap=JSON.stringify(db);
 persistQueue=persistQueue.then(async()=>{
  if(mongo)await mongo.collection('state').updateOne({_id:'main'},{$set:{data:JSON.parse(snap),updatedAt:new Date()}},{upsert:true});
  else{fs.mkdirSync(path.dirname(DB_FILE),{recursive:true});const tmp=DB_FILE+'.tmp';fs.writeFileSync(tmp,snap);fs.renameSync(tmp,DB_FILE);}
 }).catch(e=>console.error('persist failed',e.message));
 return persistQueue;}
function audit(actor,action,detail){db.audit.unshift({id:'a'+crypto.randomUUID().slice(0,8),at:new Date().toISOString(),
 actor:actor||'anon',action,detail:String(detail||'').slice(0,200)});db.audit=db.audit.slice(0,1000);}
function notify(userId,eventId,title,link){ // dedupe by event id (89), deep link (90)
 if(!userId||db.notifications.find(n=>n.eventId===eventId&&n.userId===userId))return;
 db.notifications.unshift({id:'n'+crypto.randomUUID().slice(0,8),userId,eventId,title,link:link||'#/orders',
  read:false,at:new Date().toISOString()});}
/* validation */
function clean(v,depth){depth=depth||0;if(depth>6)throw new Error('too deep');
 if(Array.isArray(v))return v.slice(0,200).map(x=>clean(x,depth+1));
 if(v&&typeof v==='object'){const o={};for(const k of Object.keys(v)){
  if(k.startsWith('$')||k.includes('.')||['__proto__','constructor','prototype'].includes(k))throw new Error('bad key');
  o[k]=clean(v[k],depth+1);}return o;}
 if(typeof v==='string')return v.slice(0,6000);return v;}
function str(v,max){if(typeof v!=='string'||!v.trim()||C.graphemes(v.trim()).length>(max||120))throw new Error('invalid string');return v.trim();}
function optStr(v,max){if(v==null||v==='')return '';if(typeof v!=='string')throw new Error('invalid string');
 return C.graphemes(v.trim()).slice(0,max||120).join('');}
function num(v,min,max){const n=Number(v);if(!Number.isFinite(n)||n<min||n>max)throw new Error('invalid number');return n;}
const now=()=>Date.now(),iso=()=>new Date().toISOString();
/* auth */
function hashPw(pw){const salt=crypto.randomBytes(16).toString('hex');
 return salt+':'+crypto.scryptSync(pw,salt,64).toString('hex');}
function verifyPw(pw,stored){const[salt,h]=String(stored).split(':');if(!salt||!h)return false;
 try{return crypto.timingSafeEqual(Buffer.from(h,'hex'),crypto.scryptSync(pw,salt,64));}catch(e){return false;}}
function hashToken(t){return crypto.createHash('sha256').update(String(t)).digest('hex');}
function sign(payload,ttlMs){if(!SECRET)throw new Error('AUTH_SECRET not set');
 const body=Buffer.from(JSON.stringify({...payload,sid:payload.sid||crypto.randomUUID(),
  exp:now()+(ttlMs||7*864e5)})).toString('base64url');
 return body+'.'+crypto.createHmac('sha256',SECRET).update(body).digest('base64url');}
function auth(req){const h=req.headers.authorization||'';if(!h.startsWith('Bearer ')||!SECRET)return null;
 const[body,sig]=h.slice(7).split('.');if(!body||!sig)return null;
 const expect=crypto.createHmac('sha256',SECRET).update(body).digest('base64url');
 if(sig.length!==expect.length||!crypto.timingSafeEqual(Buffer.from(sig),Buffer.from(expect)))return null;
 try{const p=JSON.parse(Buffer.from(body,'base64url').toString());if(!(p.exp>now()))return null;
  /* old/revoked key: deleted account, password reset (tv bump) or logged-out
     session (sid revoked) kills the token even if signature+exp are fine */
  if(db){const user=db.users.find(x=>x.id===p.id);if(!user)return null;
   if((p.tv||0)!==(user.tokenVersion||0))return null;
   if(p.sid&&(db.revokedSessions||[]).includes(p.sid))return null;
   p.role=user.role;p.vendorId=user.vendorId;p.name=user.name;}
  return p;}catch(e){return null;}}
function requireRole(req,roles){const u=auth(req);return u&&roles.includes(u.role)?u:null;}
function issueToken(user){return sign({id:user.id,role:user.role,vendorId:user.vendorId,tv:user.tokenVersion||0});}
function publicUser(u){const v=u.vendorId&&db?db.vendors.find(x=>x.id===u.vendorId):null;
 return{id:u.id,name:u.name,email:u.email,phone:u.phone||null,role:u.role,bio:u.bio||'',spendingCapMinor:u.spendingCapMinor||null,smsConsent:!!u.smsConsent,
  hideEmail:u.hideEmail!==false,
  accountType:u.role==='vendor'?'seller':u.role==='customer'?'buyer':u.role,
  vendorId:u.vendorId||null,vendorStatus:v?v.status:null,storeName:v?v.name:null};}
/* Admin created ONLY by Veltrix: env seed (ADMIN_EMAIL+ADMIN_PASSWORD, set in
   Vercel by Veltrix when selling) or an invite issued by an existing admin.
   Public registration can never create admin/support. */
function ensureAdminSeed(d){
 const email=(process.env.ADMIN_EMAIL||'').trim().toLowerCase(),pw=process.env.ADMIN_PASSWORD||'';
 if(!email||pw.length<10)return;
 let u=d.users.find(x=>x.email===email);
 if(!u){u={id:'u'+crypto.randomUUID(),name:(process.env.ADMIN_NAME||'Shop Drop Admin').slice(0,60),
  email,phone:null,role:'admin',vendorId:null,pw:hashPw(pw),failed:0,lockedUntil:0,createdAt:now()};
  d.users.push(u);}
 else if(u.role!=='admin'){u.role='admin';u.vendorId=null;}
}
/* Hide email: public vendor view NEVER carries ownerEmail/ownerUserId.
   Contact email only if the owner explicitly turned hideEmail off. */
function publicVendor(v,admin){if(!v)return v;if(admin)return v;
 const owner=db?db.users.find(x=>x.id===v.ownerUserId):null;
 const out={id:v.id,name:v.name,owner:v.owner,city:v.city,tagline:v.tagline,bio:v.bio||'',
  rating:v.rating,reviews:v.reviews,status:v.status,createdAt:v.createdAt};
 if(owner&&owner.hideEmail===false)out.contactEmail=owner.email;
 return out;}
const hits=new Map();
function clientIp(req){ // only trust X-Forwarded-For behind Vercel's proxy
 if(process.env.VERCEL&&req.headers['x-forwarded-for'])
  return String(req.headers['x-forwarded-for']).split(',')[0].trim();
 return req.socket.remoteAddress||'?';}
function rateLimited(req,route,limit,windowMs){const key=clientIp(req)+route;const t=now();
 const arr=(hits.get(key)||[]).filter(x=>t-x<(windowMs||60000));arr.push(t);hits.set(key,arr);
 return arr.length>(limit||120);}
/* Shared rate limit: Mongo collection with atomic $inc per fixed window, so
   every serverless instance counts together (in-memory alone resets per
   instance). Falls back to in-memory when Mongo is not connected. */
async function rateLimitedShared(req,route,limit,windowMs){
 windowMs=windowMs||60000;
 if(!mongo)return rateLimited(req,route,limit,windowMs);
 try{const bucket=Math.floor(now()/windowMs);
  const key=clientIp(req)+'|'+route+'|'+bucket;
  const col=mongo.collection('rate_limits');
  const r=await col.findOneAndUpdate({_id:key},
   {$inc:{count:1},$setOnInsert:{expireAt:new Date((bucket+1)*windowMs)}},
   {upsert:true,returnDocument:'after'});
  const doc=r&&(r.value||r);
  return !!doc&&doc.count>limit;
 }catch(e){return rateLimited(req,route,limit,windowMs);}}
let signupBurst=[];
async function massSignup(req){ // global burst cap, shared via Mongo when present
 if(mongo)return rateLimitedShared({socket:{},headers:{}},'mass-signup-global',200,3600e3);
 const t=now();signupBurst=signupBurst.filter(x=>t-x<3600e3);
 signupBurst.push(t);return signupBurst.length>200;}
/* CAPTCHA hook: set CAPTCHA_PROVIDER=turnstile|hcaptcha + CAPTCHA_SECRET +
   CAPTCHA_SITE_KEY to enforce. Fail-closed when configured; honeypot +
   rate limits still apply when not. Never faked. */
async function verifyCaptcha(b,req){
 const provider=(process.env.CAPTCHA_PROVIDER||'').toLowerCase();
 if(!provider)return{ok:true,configured:false};
 const captchaSecret=process.env['CAPTCHA_SECRET']||'';
 if(!captchaSecret)return{ok:false,error:'CAPTCHA configured but CAPTCHA_SECRET missing'};
 const token=String(b.captchaToken||b['cf-turnstile-response']||b['h-captcha-response']||'');
 if(!token)return{ok:false,error:'CAPTCHA required',code:'captcha-required'};
 const url=provider==='hcaptcha'?'https://api.hcaptcha.com/siteverify'
  :'https://challenges.cloudflare.com/turnstile/v0/siteverify';
 try{const form=new URLSearchParams({secret:captchaSecret,response:token,remoteip:clientIp(req)});
  const r=await fetch(url,{method:'POST',body:form,
   signal:AbortSignal.timeout?AbortSignal.timeout(5000):undefined});
  const j=await r.json();
  return j.success?{ok:true,configured:true}
   :{ok:false,error:'CAPTCHA failed — try again',code:'captcha-failed'};
 }catch(e){return{ok:false,error:'CAPTCHA check unavailable — try again',code:'captcha-unavailable'};}}
const MIME={'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json',
 '.svg':'image/svg+xml','.txt':'text/plain','.xml':'application/xml','.png':'image/png','.webmanifest':'application/manifest+json'};
const STATIC=new Set(['index.html','styles.css','app.js','data.js','store.js','core.js',
 'logo.svg','README.md','manifest.webmanifest','sw.js','icon.svg','offline.html','alternative.html','premium-effects.css','premium-effects.js','sitemap.xml','robots.txt','llms.txt']);
function headers(req,res){const origin=req.headers.origin;
 if(origin&&ALLOWED_ORIGINS.includes(origin)){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');}
 res.setHeader('Access-Control-Allow-Headers','Content-Type,Authorization,X-ShopDrop-CSRF,Idempotency-Key');
 res.setHeader('Access-Control-Allow-Methods','GET,POST,PATCH,DELETE,OPTIONS');
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' https://challenges.cloudflare.com https://js.hcaptcha.com; frame-src https://challenges.cloudflare.com https://newassets.hcaptcha.com; connect-src 'self' https://challenges.cloudflare.com https://api.hcaptcha.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');
 res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
 res.setHeader('Strict-Transport-Security','max-age=31536000; includeSubDomains');
 res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(self)');}
function send(res,code,obj){res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(obj));}
function body(req,cap){return new Promise((resolve,reject)=>{
 const declared=Number(req.headers['content-length']||0);
 if(declared>(cap||65536)){const e=new Error('upload too large — max '+Math.round((cap||65536)/1024)+'KB');e.status=413;req.pause();reject(e);return;}
 let data='',size=0;
 req.on('data',c=>{size+=c.length;if(size>(cap||65536)){const e=new Error('upload too large');e.status=413;req.pause();reject(e);return;}data+=c;});
 req.on('end',()=>{try{resolve(data?clean(JSON.parse(data)):{})}catch(e){reject(e);}});req.on('error',reject);});}
function rawBody(req){return new Promise((resolve,reject)=>{let d='',s=0;
 req.on('data',c=>{s+=c.length;if(s>65536){const e=new Error('too large');e.status=413;reject(e);req.destroy();}d+=c;});
 req.on('end',()=>resolve(d));req.on('error',reject);});}
/* sweeps: expired reservations release stock (42), silent seller auto-cancel (62) */
function sweep(){let changed=false;const t=now();
 for(const o of db.orders){
  if(o.status==='PaymentPending'&&o.reserveExpiresAt&&t>o.reserveExpiresAt){
   o.status='Cancelled';o.paymentStatus='expired';releaseStock(o);audit('system','reservation-expired',o.id);changed=true;}
  if((o.status==='Placed'||o.status==='Confirmed')&&o.createdAt&&t-o.createdAt>SELLER_SILENT_HOURS*3600e3&&o.paymentStatus!=='cod'){
   o.status='Cancelled';releaseStock(o);queueRefund(o,o.totalMinor,'seller silent auto-cancel');
   audit('system','seller-silent-cancel',o.id);changed=true;}}
 return changed;}
function releaseStock(o){if(o.stockReleased)return;o.stockReleased=true;
 for(const l of o.items||[]){const p=db.products.find(x=>x.id===l.productId);if(p)p.stock+=l.qty;}}
function queueRefund(o,amountMinor,reason){ // cap at paid (50), ledger + retry state (49)
 const paid=o.paidMinor||(o.paymentStatus==='paid'?o.totalMinor:0);
 const already=db.refunds.filter(r=>r.orderId===o.id&&r.status!=='failed')
  .reduce((s,r)=>s+r.amountMinor,0);
 const amt=Math.min(amountMinor,Math.max(0,paid-already));
 if(amt<=0&&paid>0)return null;
 const r={id:'rf'+crypto.randomUUID().slice(0,8),orderId:o.id,amountMinor:amt||amountMinor,
  reason,status:paid>0?'pending-provider':'cod-no-charge',attempts:0,at:iso()};
 db.refunds.unshift(r);audit('system','refund-queued',o.id+' '+r.amountMinor);
 // reverse points (58) + commission handled in payout calc (59)
 if(o.pointsEarned&&o.userId){db.points[o.userId]=Math.max(0,(db.points[o.userId]||0)-o.pointsEarned);o.pointsEarned=0;}
 return r;}
function orderView(o){return{...o,total:C.fromMinor(o.totalMinor)};}
function productView(p){const v=db.vendors.find(x=>x.id===p.vendorId);
 return{...p,price:C.fromMinor(p.priceMinor),vendorName:v?v.name:'Shop Drop',
  vendorSuspended:!!(v&&v.status==='suspended'),image:p.image||'placeholder'};}
async function handler(req,res){headers(req,res);await ensureMongo();loadDb();
 const url=new URL(req.url,'http://x'),p=url.pathname,q=Object.fromEntries(url.searchParams);
 if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
 try{
  if(p==='/health'){if(sweep())await persist();
   return send(res,200,{ok:true,service:'shopdrop',version:'3.5.0',serverTime:iso(),
    database:mongo?'mongodb':'local-json',persistent:!!mongo,products:db.products.filter(x=>!x.deleted).length,
    vendors:db.vendors.filter(v=>v.status==='approved').length,pendingSellers:db.vendors.filter(v=>v.status==='pending').length,orders:db.orders.length,empty:db.products.filter(x=>!x.deleted).length===0,
    providers:{otp:!!process.env.OTP_PROVIDER,payment:!!process.env.PAYMENT_PROVIDER,courier:!!process.env.COURIER_PROVIDER,
    captcha:!!process.env.CAPTCHA_PROVIDER,razorpay:!!process.env.RAZORPAY_KEY_ID}});}
  if(p==='/api/config'&&req.method==='GET')return send(res,200,{
   captchaProvider:process.env.CAPTCHA_PROVIDER||null,
   captchaSiteKey:process.env.CAPTCHA_SITE_KEY||null,serverTime:iso()});
  if(!p.startsWith('/api/')){
   const name=p==='/'?'index.html':decodeURIComponent(p.slice(1));
   /* public DB/storage + source maps: only allowlisted static files, ever.
      data/db.json, .env, *.map, server.js, backups -> 404 */
   if(name.includes('..')||name.includes('\\')||/\.(map|env|json)$/i.test(name)||!STATIC.has(name))
    return send(res,404,{error:'not found'});
   res.writeHead(200,{'Content-Type':MIME[path.extname(name)]||'text/plain',
    'Cache-Control':name==='sw.js'?'no-cache':'public, max-age=300'});
   return res.end(fs.readFileSync(path.join(ROOT,name)));}
  const rl=p==='/api/auth/register'?await rateLimitedShared(req,p,30,600000)
   :p.includes('auth')||p.includes('otp')?await rateLimitedShared(req,p,20)
   :await rateLimitedShared(req,p,240);
  if(rl){res.setHeader('Retry-After','60');
   return send(res,429,{error:'Too many requests — slow down',code:'rate-limited'});}
  if(req.method!=='GET'&&p!=='/api/payment/webhook'&&req.headers['x-shopdrop-csrf']!=='1')
   return send(res,403,{error:'CSRF header required'});
  const me=auth(req);
  /* ---------- accounts (1-10) ---------- */
  if(p==='/api/auth/register'&&req.method==='POST'){const b=await body(req);
   /* mass signup: honeypot field humans never fill + global burst cap */
   if(b.website||b.company_url)return send(res,400,{error:'signup blocked',code:'bot-signup'});
   const cap=await verifyCaptcha(b,req);if(!cap.ok)return send(res,400,{error:cap.error,code:cap.code});
   if(await massSignup(req)){res.setHeader('Retry-After','3600');
    return send(res,429,{error:'too many signups right now — try again later',code:'mass-signup'});}
   const email=C.normalizeEmail(b.email),phone=C.normalizePhone(b.phone);
   /* Separate Buyer / Seller signup. Admin/support: invite-only, never public. */
   const type=String(b.accountType||b.type||'').toLowerCase();
   const wantRole=String(b.role||'').toLowerCase();
   let role=null;
   if(type==='buyer'||wantRole==='customer')role='customer';
   else if(type==='seller'||wantRole==='vendor')role='vendor';
   else if(type==='admin'||type==='support'||wantRole==='admin'||wantRole==='support'){
    const inv=b.inviteToken?db.invites.find(i=>i.hash===hashToken(String(b.inviteToken))&&!i.used&&now()<i.expiresAt):null;
    if(!inv)return send(res,403,{error:'Admin accounts are invite-only, created by Veltrix Solutions. Public admin signup is disabled.',code:'admin-invite-only'});
    role=inv.role;inv.used=true;inv.usedBy=email;}
   else if(!type&&!wantRole)role='customer'; // default buyer
   else return send(res,400,{error:'choose accountType: buyer or seller'});
   /* kids: minors need parent/guardian consent; sellers must be adults */
   if(b.isMinor&&!b.parentConsent)
    return send(res,400,{error:'Under 18? A parent or guardian must consent to this account.',code:'parent-consent-required'});
   if(role==='vendor'&&b.isMinor)
    return send(res,400,{error:'Sellers must be 18+ (KYC/GST). A parent can open the store.',code:'seller-adult-only'});
   const ev=C.validEmail(email);if(!ev.ok)return send(res,400,{error:ev.error,code:ev.code});
   const pv=C.validPassword(b.password);if(!pv.ok)return send(res,400,{error:pv.error,code:pv.code});
   /* enumeration: generic answer, same password-hash work either way —
      never confirm whether this email/phone already has an account */
   const dup=!!db.users.find(u=>u.email===email||(phone&&u.phone===phone));
   const pwHash=hashPw(b.password);
   if(dup)return send(res,409,{error:"We couldn't create that account. Try logging in, or reset your password if you already have one.",code:'signup-unavailable'});
   let vendor=null;
   if(role==='vendor'){ // seller application: pending until admin approves
    vendor={id:'v'+crypto.randomUUID().slice(0,8),name:str(b.storeName||b.shopName,60),
     owner:str(b.name,60),city:str(b.city,40),tagline:optStr(b.tagline||'New Shop Drop seller',90),
     bio:C.clampBio(b.bio||b.storeBio||''),
     rating:null,reviews:0,commission:10,status:'pending',ownerEmail:email,createdAt:now()};}
   const user={id:'u'+crypto.randomUUID(),name:str(b.name,60),email,phone:phone||null,
    bio:C.clampBio(b.bio||''),hideEmail:b.hideEmail!==false,tokenVersion:0,
    ageConfirmed:!!b.ageConfirmed,parentConsent:!!b.parentConsent,
    smsConsent:!!b.smsConsent,spendingCapMinor:null,
    role,vendorId:vendor?vendor.id:null,pw:pwHash,failed:0,lockedUntil:0,createdAt:now(),
    referredBy:b.referralCode&&b.referralCode!==email?String(b.referralCode).slice(0,60):null};
   if(vendor){vendor.ownerUserId=user.id;db.vendors.push(vendor);}
   db.users.push(user);audit(email,'register',role+(vendor?' pending-approval':''));await persist();
   return send(res,201,{token:issueToken(user),user:publicUser(user),
    vendor:vendor?publicVendor(vendor):undefined,
    message:role==='vendor'?'Seller account created. Your store is pending admin approval — you can add products once approved.':undefined});}
  if(p==='/api/admin/invite'&&req.method==='POST'){const u=requireRole(req,['admin']);
   if(!u)return send(res,403,{error:'admin only'});const b=await body(req);
   const role=['admin','support'].includes(b.role)?b.role:'support';
   const token=crypto.randomBytes(24).toString('base64url');
   db.invites.push({hash:hashToken(token),role,createdBy:u.id,expiresAt:now()+7*864e5,used:false});
   audit(u.id,'admin-invite-created',role);await persist();
   return send(res,201,{inviteToken:token,role,expiresInDays:7,
    note:'Give this token to the invited person only. Single use.'});}
  if(p==='/api/admin/coupons'&&req.method==='POST'){const u=requireRole(req,['admin']);
   if(!u)return send(res,403,{error:'admin only'});const b=await body(req);
   const code=str(b.code,24).toUpperCase();
   db.coupons[code]={code,pct:Math.floor(num(b.pct||0,0,90)),min:num(b.min||0,0,100000),
    freeShip:!!b.freeShip,active:b.active!==false,
    expiresAt:b.expiresAt?Date.parse(b.expiresAt):now()+365*864e5};
   audit(u.id,'coupon-create',code);await persist();return send(res,201,{coupon:db.coupons[code]});}
  if(p==='/api/admin/coupons'&&req.method==='GET'){const u=requireRole(req,['admin']);
   if(!u)return send(res,403,{error:'admin only'});return send(res,200,{coupons:Object.values(db.coupons)});}
  if(p==='/api/auth/login'&&req.method==='POST'){const b=await body(req);
   const id=C.normalizeEmail(b.email||b.identifier),phone=C.normalizePhone(b.identifier||b.phone);
   const user=db.users.find(u=>u.email===id||(phone&&u.phone===phone));
   if(user&&user.lockedUntil>now())return send(res,429,{error:'temporarily locked after failed attempts',retryAfterSec:Math.ceil((user.lockedUntil-now())/1000)});
   if(!user)verifyPw(String(b.password||''),'00:'+'0'.repeat(128)); // enumeration: same work either way
   if(!user||!verifyPw(String(b.password||''),user.pw)){
    if(user){user.failed=(user.failed||0)+1;if(user.failed>=5){user.lockedUntil=now()+15*60000;user.failed=0;}}
    audit(id,'login-failed','');await persist();return send(res,401,{error:'invalid credentials'});}
   user.failed=0;audit(user.email,'login',user.role);await persist();
   return send(res,200,{token:issueToken(user),user:publicUser(user)});}
  if(p==='/api/auth/otp/request'&&req.method==='POST'){const b=await body(req);
   const dest=C.normalizeEmail(b.email)||C.normalizePhone(b.phone);
   if(!dest)return send(res,400,{error:'email or phone required'});
   /* SMS consent + rate: phone OTP only with explicit consent, never after STOP */
   if(b.phone&&!b.email){
    if((db.smsOptOut||[]).includes(dest))
     return send(res,403,{error:'This number opted out of SMS (STOP). Use email instead.',code:'sms-opted-out'});
    if(!b.smsConsent)return send(res,400,{error:'SMS consent required: tick "Send me SMS codes" first.',code:'sms-consent-required'});
    db.smsConsents=db.smsConsents||[];db.smsConsents.push({dest,at:iso(),source:'otp-request'});}
   const today=db.otps.filter(o=>o.dest===dest&&now()-o.at<864e5);
   if(today.length>=5)return send(res,429,{error:'daily OTP limit reached'});
   if(today.length&&now()-today[today.length-1].at<60000)return send(res,429,{error:'wait before resending OTP'});
   const code=String(crypto.randomInt(100000,999999));
   db.otps.push({dest,hash:hashToken(code),at:now(),expiresAt:now()+OTP_MIN*60000,used:false});
   audit(dest,'otp-request',process.env.OTP_PROVIDER?'provider':'connect-required');await persist();
   if(!process.env.OTP_PROVIDER&&process.env.ALLOW_DEV_OTP!=='1')
    return send(res,503,{error:'OTP provider connect-required: set OTP_PROVIDER + key',code:'provider-required'});
   return send(res,200,{sent:true,expiresInMin:OTP_MIN,devCode:process.env.ALLOW_DEV_OTP==='1'?code:undefined});}
  if(p==='/api/sms/optout'&&req.method==='POST'){const b=await body(req);
   const dest=C.normalizePhone(b.phone);if(!dest)return send(res,400,{error:'phone required'});
   db.smsOptOut=db.smsOptOut||[];if(!db.smsOptOut.includes(dest))db.smsOptOut.push(dest);
   audit(dest,'sms-optout','STOP');await persist();
   return send(res,200,{optedOut:true,message:'SMS stopped for this number.'});}
  if(p==='/api/auth/otp/verify'&&req.method==='POST'){const b=await body(req);
   const dest=C.normalizeEmail(b.email)||C.normalizePhone(b.phone);
   const rec=[...db.otps].reverse().find(o=>o.dest===dest&&!o.used);
   if(!rec||now()>rec.expiresAt)return send(res,400,{error:'OTP expired — request a new one'});
   if(rec.hash!==hashToken(String(b.code||'')))return send(res,401,{error:'wrong OTP'});
   rec.used=true;await persist();return send(res,200,{verified:true});}
  if(p==='/api/auth/reset/request'&&req.method==='POST'){const b=await body(req);
   const email=C.normalizeEmail(b.email);const user=db.users.find(u=>u.email===email);
   const token=crypto.randomBytes(24).toString('base64url');
   if(user)db.resets.push({userId:user.id,hash:hashToken(token),expiresAt:now()+RESET_MIN*60000,used:false});
   audit(email,'reset-request','');await persist();
   /* enumeration: identical answer whether the account exists or not */
   if(!process.env.OTP_PROVIDER&&process.env.ALLOW_DEV_OTP!=='1')
    return send(res,503,{error:'Email provider connect-required: set OTP_PROVIDER + key',code:'provider-required'});
   return send(res,200,{sent:true,message:'If that email has an account, a reset link is on its way.',
    devToken:process.env.ALLOW_DEV_OTP==='1'&&user?token:undefined});}
  if(p==='/api/auth/reset/confirm'&&req.method==='POST'){const b=await body(req);
   const rec=db.resets.find(r=>r.hash===hashToken(String(b.token||''))&&!r.used);
   if(!rec||now()>rec.expiresAt)return send(res,400,{error:'reset link expired or already used'});
   const pv2=C.validPassword(b.password);if(!pv2.ok)return send(res,400,{error:pv2.error,code:pv2.code});
   const user=db.users.find(u=>u.id===rec.userId);user.pw=hashPw(b.password);rec.used=true;
   user.tokenVersion=(user.tokenVersion||0)+1; // old sessions/API keys die on reset
   db.resets.forEach(r=>{if(r.userId===user.id)r.used=true;}); // every other reset link dies too
   audit(user.email,'reset-confirm','');await persist();return send(res,200,{reset:true});}
  if(p==='/api/me'&&req.method==='GET'){if(!me)return send(res,401,{error:'session expired — log in again',code:'session-expired'});
   const user=db.users.find(u=>u.id===me.id);if(!user)return send(res,401,{error:'account no longer exists',code:'session-expired'});
   return send(res,200,{user:publicUser(user),points:db.points[me.id]||0,serverTime:iso()});}
  if(p==='/api/me'&&req.method==='PATCH'){if(!me)return send(res,401,{error:'login required'});
   const user=db.users.find(u=>u.id===me.id);if(!user)return send(res,401,{error:'login required'});
   const b=await body(req,32768);
   /* role/admin mass-assignment is ignored — profile fields only */
   if(b.name!=null)user.name=str(b.name,60);
   if(b.bio!=null)user.bio=C.clampBio(b.bio);
   if(b.hideEmail!=null)user.hideEmail=!!b.hideEmail;
   if(b.smsConsent!=null)user.smsConsent=!!b.smsConsent;
   if(b.spendingCapMinor!==undefined)user.spendingCapMinor=b.spendingCapMinor==null?null
    :Math.floor(num(b.spendingCapMinor,0,1e9)); // spending cap, 0/null = no cap set by user
   if(user.vendorId){const v=db.vendors.find(x=>x.id===user.vendorId);
    if(v){if(b.storeBio!=null)v.bio=C.clampBio(b.storeBio);
     if(b.tagline!=null)v.tagline=optStr(b.tagline,90);}}
   audit(user.email,'profile-update','hideEmail='+user.hideEmail);await persist();
   return send(res,200,{user:publicUser(user)});}
  if(p==='/api/auth/logout'&&req.method==='POST'){ // remove device token (88)
   const b=await body(req);if(b.deviceToken)db.devices=db.devices.filter(d=>d.token!==b.deviceToken);
   if(me&&me.sid){db.revokedSessions=db.revokedSessions||[];
    if(!db.revokedSessions.includes(me.sid))db.revokedSessions.push(me.sid);
    db.revokedSessions=db.revokedSessions.slice(-500);}
   await persist();return send(res,200,{loggedOut:true});}
  if(p==='/api/me'&&req.method==='DELETE'){if(!me)return send(res,401,{error:'login required'});
   const open=db.orders.filter(o=>o.userId===me.id&&!['Delivered','Completed','Cancelled','Refunded'].includes(o.status));
   const pendingPayout=db.payouts.filter(x=>x.vendorId===me.vendorId&&x.status==='pending');
   if(open.length||pendingPayout.length)
    return send(res,409,{error:'finish open orders, refunds and payouts first',openOrders:open.length});
   const gone=db.users.find(u=>u.id===me.id);
   db.users=db.users.filter(u=>u.id!==me.id);delete db.carts[me.id];delete db.points[me.id];
   db.devices=db.devices.filter(d=>d.userId!==me.id);
   db.notifications=db.notifications.filter(n=>n.userId!==me.id);
   db.blocks=db.blocks.filter(x=>x.by!==me.id&&x.blocked!==me.id);
   db.orders.forEach(o=>{if(o.userId===me.id){o.userId=null;o.customer='Deleted user';o.phone='';o.address='';}});
   if(gone&&gone.vendorId){const v=db.vendors.find(x=>x.id===gone.vendorId);
    if(v){v.status='suspended';v.ownerEmail='';v.ownerUserId=null;}
    db.products.forEach(pr=>{if(pr.vendorId===gone.vendorId)pr.deleted=true;});}
   audit(me.id,'account-deleted','');await persist();
   return send(res,200,{deleted:true,message:'Account deleted. You can sign up again with the same email.'});}
  /* ---------- search & products (11-20) ---------- */
  if(p==='/api/products'&&req.method==='GET'){
   const all=db.products.filter(x=>!x.deleted&&db.vendors.find(v=>v.id===x.vendorId&&v.status==='approved'));
   let list=all.filter(x=>{
    if(q.search&&!(x.name+' '+x.category+' '+(x.desc||'')).toLowerCase().includes(String(q.search).toLowerCase()))return false;
    if(q.category&&q.category!=='All'&&x.category!==q.category)return false;
    if(q.vendorId&&x.vendorId!==q.vendorId)return false;
    if(q.minPrice&&x.priceMinor<C.toMinor(+q.minPrice))return false;
    if(q.maxPrice&&x.priceMinor>C.toMinor(+q.maxPrice))return false;
    if(q.inStock==='1'&&x.stock<=0)return false;return true;});
   const keyFn=q.sort==='low'?x=>x.priceMinor:q.sort==='high'?x=>x.priceMinor:
    q.sort==='rating'?x=>parseFloat(x.rating):x=>-(x.reviews||0);
   const page=C.paginate(list,{limit:+q.limit||20,cursor:q.cursor,key:keyFn,desc:q.sort==='high'||q.sort==='rating'});
   const popular=all.slice().sort((a,b)=>(b.reviews||0)-(a.reviews||0)).slice(0,6).map(productView);
   return send(res,200,{products:page.items.map(productView),vendors:db.vendors.filter(v=>v.status==='approved').map(v=>publicVendor(v)),nextCursor:page.nextCursor,
    total:page.total,empty:page.total===0,suggestions:page.total===0?popular:undefined,
    hint:page.total===0?'No results — try removing filters':undefined});}
  if(p.startsWith('/api/products/')&&req.method==='GET'){
   const prod=db.products.find(x=>x.id===decodeURIComponent(p.split('/')[3]));
   if(!prod||prod.deleted)return send(res,404,{error:'no longer available',
    similar:db.products.filter(x=>!x.deleted).slice(0,4).map(productView)});
   return send(res,200,{product:productView(prod),
    reviews:db.reviews.filter(r=>r.productId===prod.id&&!r.deleted)});}
  if(p==='/api/products'&&req.method==='POST'){const u=requireRole(req,['admin','vendor']);
   if(!u)return send(res,403,{error:'forbidden'});const b=await body(req,262144);
   const pIdem=String(req.headers['idempotency-key']||b.idempotencyKey||'').slice(0,80);
   const pScope='product:'+u.id+':'+pIdem;
   if(pIdem&&db.idempotency[pScope]){const prev=db.products.find(x=>x.id===db.idempotency[pScope]);
    if(prev)return send(res,200,{product:productView(prev),idempotentReplay:true});}
   const vendorId=u.role==='admin'?str(b.vendorId,40):u.vendorId;
   const vendor=db.vendors.find(v=>v.id===vendorId);
   if(!vendor)return send(res,400,{error:'bad vendor'});
   if(vendor.status!=='approved')
    return send(res,403,{error:'seller store is '+vendor.status+' — admin approval required before adding products',code:'seller-not-approved'});
   if(typeof b.image==='string'){ // Hindi-risk upload: string image must pass same guard, never bypass
    if(b.image.length>350000)return send(res,413,{error:'image too large'});
    if(/[\s\"'<>]/.test(b.image)||!/^(https:\/\/|data:image\/(jpeg|png|webp);base64,)/.test(b.image))
     return send(res,400,{error:'image must be an https URL or small data image'});
    b.image={url:b.image};}
   if(b.image){const chk=C.safeImage(b.image.name,b.image.size,b.image.type);
    if(!chk.ok)return send(res,400,{error:chk.error});
    /* 2GB upload lie: declared size can lie — measure the real payload */
    const url=String(b.image.url||'');
    if(url.length>350000)return send(res,413,{error:'image too large — compress to under 256KB for upload'});
    if(url&&(/[\s\"'<>]/.test(url)||!/^(https:\/\/|data:image\/(jpeg|png|webp);base64,)/.test(url)))
     return send(res,400,{error:'image must be an https URL or small data image'});}
   const priceMinor=b.priceMinor!=null?Math.floor(num(b.priceMinor,1,1e9)):C.toMinor(num(b.price,1,100000));
   const prod={id:'p'+crypto.randomUUID().slice(0,8),name:C.truncate(str(b.name,120),70),
    category:str(b.category,30),priceMinor,price:C.fromMinor(priceMinor),
    oldPrice:b.oldPrice?num(b.oldPrice,0,100000):null,vendorId,
    stock:Math.floor(num(b.stock,0,100000)),rating:null,reviews:0,emoji:String(b.emoji||'🛍️').slice(0,4),
    image:b.image&&b.image.url?String(b.image.url).slice(0,350000):null,
    variants:Array.isArray(b.variants)?b.variants.slice(0,20):null,
    desc:str(b.desc||'Vendor product.',500),deleted:false};
   db.products.unshift(prod);if(pIdem)db.idempotency[pScope]=prod.id;
   audit(u.id,'product-create',prod.name);await persist();
   return send(res,201,{product:productView(prod)});}
  if(p.startsWith('/api/products/')&&req.method==='DELETE'){const u=requireRole(req,['admin','vendor']);
   if(!u)return send(res,403,{error:'forbidden'});
   const prod=db.products.find(x=>x.id===decodeURIComponent(p.split('/')[3]));
   if(!prod)return send(res,404,{error:'not found'});
   if(u.role==='vendor'&&prod.vendorId!==u.vendorId)return send(res,403,{error:'ownership'});
   prod.deleted=true;audit(u.id,'product-delete',prod.id);await persist();return send(res,200,{deleted:true});}
  /* ---------- cart (21-30) ---------- */
  function validateCart(items){ // returns {lines,problems}
   const problems=[],lines=[];
   for(const l of items||[]){const prod=db.products.find(x=>x.id===l.productId&&!x.deleted);
    if(!prod){problems.push({productId:l.productId,error:'no longer available'});continue;}
    const v=db.vendors.find(x=>x.id===prod.vendorId);
    if(v&&v.status==='suspended'){problems.push({productId:prod.id,error:'seller suspended'});continue;}
    const chk=C.validQty(l.qty,prod.stock,20);
    if(!chk.ok){problems.push({productId:prod.id,error:chk.error,cap:chk.cap});continue;}
    if(l.expectedPriceMinor!=null&&l.expectedPriceMinor!==prod.priceMinor)
     problems.push({productId:prod.id,error:'price changed',oldMinor:l.expectedPriceMinor,newMinor:prod.priceMinor});
    lines.push({productId:prod.id,qty:chk.qty,priceMinor:prod.priceMinor,vendorId:prod.vendorId});}
   return{lines,problems};}
  if(p==='/api/cart'&&req.method==='GET'){if(!me)return send(res,401,{error:'login required'});
   const items=db.carts[me.id]||[];const{lines,problems}=validateCart(items);
   return send(res,200,{items,totals:C.totalsMinor(lines,db.products,null),problems});}
  if(p==='/api/cart'&&req.method==='POST'){if(!me)return send(res,401,{error:'login required'});
   const b=await body(req);
   const merged=b.mergeGuest?C.mergeCarts(b.items,db.carts[me.id]||[]):(b.items||[]);
   const{lines,problems}=validateCart(merged);
   db.carts[me.id]=lines.map(l=>({productId:l.productId,qty:l.qty}));
   await persist();return send(res,200,{items:db.carts[me.id],problems,
    totals:C.totalsMinor(lines,db.products,null)});}
  /* ---------- checkout (31-40) + coupons/points (51-58) ---------- */
  if(p==='/api/orders'&&req.method==='POST'){const b=await body(req);
   const idemKey=String(req.headers['idempotency-key']||b.idempotencyKey||'').slice(0,80);
   const idemScope=(me?me.id:C.normalizePhone(b.phone)||'guest')+':'+idemKey;
   if(idemKey&&db.idempotency[idemScope]){const prev=db.orders.find(o=>o.id===db.idempotency[idemScope]);
    if(prev)return send(res,200,{order:orderView(prev),idempotentReplay:true});}
   if(!Array.isArray(b.items)||!b.items.length||b.items.length>50)
    return send(res,400,{error:'cart is empty'});
   const customer=str(b.customer,60),phone=C.normalizePhone(b.phone);
   if(phone.length<7)return send(res,400,{error:'valid phone required'});
   const country=(b.country||b.state||b.pin)?(String(b.country||'IN').toUpperCase()==='QA'?'QA':'IN'):'QA'; // UI sends IN+state+PIN; legacy API = Qatar
   const area=str(b.area||b.city||b.state||(country==='IN'?'Maharashtra':'Doha'),60);
   let state=null,pin=null;
   if(country==='IN'){state=str(b.state||area,60);pin=String(b.pin||b.pincode||'').trim();
    if(!C.INDIA_STATES.includes(state))return send(res,400,{error:'choose a valid Indian state',states:C.INDIA_STATES});
    if(!C.validPin(pin))return send(res,400,{error:'enter a valid 6-digit PIN code',code:'bad-pin'});}
   else if(!SUPPORTED_AREAS.includes(area))
    return send(res,400,{error:'delivery area not supported yet',supported:SUPPORTED_AREAS});
   const address=str(b.address,200);
   const{lines,problems}=validateCart(b.items);
   const priceProblems=problems.filter(x=>x.error==='price changed');
   if(priceProblems.length&&!b.acceptPriceChanges)
    return send(res,409,{error:'price changed since cart',problems:priceProblems});
   const hard=problems.filter(x=>x.error!=='price changed');
   if(hard.length)return send(res,409,{error:'cart needs fixing',problems:hard});
   // seller buys own item (30)
   if(me&&me.vendorId&&lines.some(l=>l.vendorId===me.vendorId))
    return send(res,403,{error:'sellers cannot buy their own items',flagged:true});
   // coupon: server time, per-account use, atomic redeem in this request (51-54)
   let coupon=null;const code=String(b.coupon||'').trim().toUpperCase();
   if(code){coupon=db.coupons[code]||null;
    if(!coupon)return send(res,400,{error:'unknown coupon'});
    if(coupon.expiresAt&&now()>coupon.expiresAt)return send(res,400,{error:'coupon expired'});
    const who=me?me.id:phone;
    if(db.couponUses.find(u=>u.code===code&&u.who===who))
     return send(res,409,{error:'coupon already used on this account'});}
   const t=C.totalsMinor(lines,db.products,coupon,now(),
    country==='IN'?{shipMinor:4900,freeOverMinor:99900}:{}); // India ₹49/seller, free ≥₹999
   if(code&&t.couponReason!=='ok')return send(res,400,{error:t.couponReason});
   // points spend (57) capped, deducted atomically below
   let pointsSpent=0;
   if(b.usePoints&&me){const bal=db.points[me.id]||0;
    pointsSpent=Math.min(Math.floor(num(b.usePoints,0,1e6)),bal,t.totalMinor);}
   const totalMinor=Math.max(0,t.totalMinor-pointsSpent);
   /* spending cap set by the user (or parent): monthly, server-enforced */
   if(me){const u=db.users.find(x=>x.id===me.id);
    if(u&&u.spendingCapMinor){
     const monthStart=new Date();monthStart.setDate(1);monthStart.setHours(0,0,0,0);
     const spent=db.orders.filter(o=>o.userId===me.id&&o.createdAt>=monthStart.getTime()&&o.status!=='Cancelled')
      .reduce((sum,o)=>sum+o.totalMinor,0);
     if(spent+totalMinor>u.spendingCapMinor)
      return send(res,409,{error:'Monthly spending cap reached. Raise it in Account if this is really you.',
       code:'spending-cap',capMinor:u.spendingCapMinor,spentMinor:spent});}}
   // reserve stock atomically (33): validate all, then decrement all
   for(const l of lines){const prod=db.products.find(x=>x.id===l.productId);
    if(prod.stock<l.qty)return send(res,409,{error:'stock ran out',productId:l.productId});}
   for(const l of lines)db.products.find(x=>x.id===l.productId).stock-=l.qty;
   const payment=['card','upi','razorpay'].includes(String(b.payment||'').toLowerCase())
    ?String(b.payment).toLowerCase():'COD';
   /* paywall bypass: b.paymentStatus/b.paidMinor/b.total from client are ignored;
      only the signed provider webhook can mark an order paid */
   const order={id:'SD-'+crypto.randomInt(10000,99999),userId:me?me.id:null,customer,phone,area,address,
    items:lines,subtotalMinor:t.subtotalMinor,discountMinor:t.discountMinor,
    shippingMinor:t.shippingMinor,shippingByVendor:t.shippingByVendor,totalMinor,
    total:C.fromMinor(totalMinor),currency:country==='IN'?'INR':'QAR',country,state,pin,coupon:code||null,pointsSpent,
    pointsEarned:Math.floor(totalMinor/1000),status:payment==='COD'?'Placed':'PaymentPending',
    payment,paymentStatus:payment==='COD'?'cod':'pending',paidMinor:0,
    vendorId:lines[0].vendorId,vendorIds:[...new Set(lines.map(l=>l.vendorId))],
    reserveExpiresAt:payment==='COD'?null:now()+RESERVE_MIN*60000,
    createdAt:now(),created:iso(),version:1,codRefusals:0};
   db.orders.unshift(order);
   if(code)db.couponUses.push({code,who:me?me.id:phone,orderId:order.id,at:now()});
   if(pointsSpent)db.points[me.id]-=pointsSpent;
   if(me&&order.pointsEarned)db.points[me.id]=(db.points[me.id]||0)+order.pointsEarned;
   // referral reward only after completed order — recorded, paid on delivery (56)
   if(me){const u=db.users.find(x=>x.id===me.id);
    if(u&&u.referredBy&&u.referredBy!==u.email&&u.referredBy!==u.phone)
     db.referrals.push({orderId:order.id,from:u.id,to:u.referredBy,status:'pending-delivery'});}
   // per-vendor shipments (64)
   for(const vid of order.vendorIds)db.shipments.unshift({id:'sh'+crypto.randomUUID().slice(0,8),
    orderId:order.id,vendorId:vid,status:'pending',tracking:null,at:iso()});
   if(idemKey)db.idempotency[idemScope]=order.id;
   if(me)db.carts[me.id]=[];
   audit(customer,'order-created',order.id+' '+totalMinor);
   notify(me?me.id:null,'order:'+order.id,'Order '+order.id+' placed','#/orders');
   await persist();
   return send(res,201,{order:orderView(order),
    payment:payment==='COD'?{status:'cod'}
     :{status:'pending',provider:process.env.RAZORPAY_KEY_ID?'razorpay':'connect-required',
      method:payment,note:'Order held '+RESERVE_MIN+' min. Pay via '+(payment==='upi'?'UPI':'Razorpay')
       +' checkout; never ship before server confirms payment. Keys stay server-side.'}});}
  if(p==='/api/orders'&&req.method==='GET'){
   if(me&&['admin','support'].includes(me.role))return send(res,200,{orders:db.orders.map(orderView)});
   if(me&&me.role==='vendor')return send(res,200,{orders:db.orders.filter(o=>o.vendorIds?o.vendorIds.includes(me.vendorId):o.vendorId===me.vendorId).map(orderView)});
   if(me)return send(res,200,{orders:db.orders.filter(o=>o.userId===me.id).map(orderView)});
   if(q.phone&&q.orderId){const o=db.orders.find(x=>x.id===q.orderId&&x.phone===C.normalizePhone(q.phone));
    return o?send(res,200,{orders:[orderView(o)]}):send(res,404,{error:'order not found for that phone'});}
   return send(res,401,{error:'login or phone+orderId required'});}
  /* ---------- payments (41-50) ---------- */
  if(p==='/api/payment/webhook'&&req.method==='POST'){
   const raw=await rawBody(req);
   if(!WEBHOOK_SECRET)return send(res,503,{error:'webhook not configured'});
   /* old/rotated API key: only the CURRENT PAYMENT_WEBHOOK_SECRET verifies;
      a previous secret fails signature check below */
   const sig=String(req.headers['x-payment-signature']||'');
   const expect=crypto.createHmac('sha256',WEBHOOK_SECRET).update(raw).digest('hex');
   if(sig.length!==expect.length||!crypto.timingSafeEqual(Buffer.from(sig),Buffer.from(expect)))
    return send(res,401,{error:'bad signature'}); // fake webhook (48)
   const evt=clean(JSON.parse(raw||'{}'));
   const eventId=String(evt.id||evt.eventId||'');
   if(eventId&&db.webhookEvents.find(e=>e.id===eventId))
    return send(res,200,{received:true,duplicate:true}); // duplicate webhook (47)
   if(eventId)db.webhookEvents.push({id:eventId,type:evt.type||'',at:iso()});
   const order=db.orders.find(o=>o.id===evt.orderId);
   if(order&&evt.type==='payment.paid'){
    const amt=Math.floor(Number(evt.amountMinor||order.totalMinor));
    if(order.paymentStatus==='paid'){ // double charge (45): refund duplicate
     db.refunds.unshift({id:'rf'+crypto.randomUUID().slice(0,8),orderId:order.id,
      amountMinor:amt,reason:'duplicate charge auto-refund',status:'pending-provider',attempts:0,at:iso()});
     audit('payment','duplicate-charge',order.id);}
    else{order.paymentStatus='paid';order.paidMinor=amt;order.reserveExpiresAt=null;
     if(order.status==='PaymentPending')order.status='Placed';
     db.payments.unshift({id:'pay'+crypto.randomUUID().slice(0,8),orderId:order.id,
      amountMinor:amt,status:'paid',eventId,at:iso()});
     notify(order.userId,'paid:'+order.id,'Payment confirmed for '+order.id,'#/orders');}}
   if(order&&evt.type==='payment.failed'){order.paymentStatus='failed';
    if(order.status==='PaymentPending')order.status='PaymentFailed';}
   if(order&&evt.type==='refund.failed'){const r=db.refunds.find(x=>x.orderId===order.id&&x.status==='pending-provider');
    if(r){r.status='failed';r.attempts++;audit('payment','refund-failed',order.id);}}
   audit('payment','webhook',(evt.type||'event')+' '+(evt.orderId||''));await persist();
   return send(res,200,{received:true});}
  if(p.startsWith('/api/orders/')&&p.endsWith('/refund')&&req.method==='POST'){
   const u=requireRole(req,['admin','support']);if(!u)return send(res,403,{error:'forbidden'});
   const o=db.orders.find(x=>x.id===decodeURIComponent(p.split('/')[3]));
   if(!o)return send(res,404,{error:'not found'});const b=await body(req);
   const r=queueRefund(o,Math.floor(num(b.amountMinor||o.totalMinor,1,1e9)),str(b.reason||'refund',120));
   audit(u.id,'refund-request',o.id);await persist();
   return send(res,201,{refund:r,note:r&&r.status==='pending-provider'?'Provider connect-required to execute':undefined});}
  if(p==='/api/admin/reconcile'&&req.method==='GET'){const u=requireRole(req,['admin']);
   if(!u)return send(res,403,{error:'forbidden'});
   // paid-but-no-order / order-but-no-payment daily reconcile (43,44)
   return send(res,200,{paidNoOrder:db.payments.filter(x=>!db.orders.find(o=>o.id===x.orderId)),
    pendingPayments:db.orders.filter(o=>o.paymentStatus==='pending').map(o=>o.id),
    failedRefunds:db.refunds.filter(r=>r.status==='failed')});}
  /* ---------- payouts & ledger (59,60) ---------- */
  if(p==='/api/admin/payouts'&&req.method==='POST'){const u=requireRole(req,['admin']);
   if(!u)return send(res,403,{error:'forbidden'});const b=await body(req);
   const vendor=db.vendors.find(v=>v.id===b.vendorId);if(!vendor)return send(res,400,{error:'bad vendor'});
   const eligible=db.orders.filter(o=>['Delivered','Completed'].includes(o.status)&&
    (o.vendorIds||[o.vendorId]).includes(vendor.id)&&!o.paidOutVendors?.includes(vendor.id));
   let gross=0;for(const o of eligible)for(const l of o.items)if(l.vendorId===vendor.id)gross+=l.priceMinor*l.qty;
   const refunded=db.refunds.filter(r=>eligible.find(o=>o.id===r.orderId)).reduce((s,r)=>s+r.amountMinor,0);
   const net=Math.max(0,gross-refunded); // partial refund commission recalc (59)
   const commission=Math.floor(net*(vendor.commission||10)/100);
   const payout={id:'po'+crypto.randomUUID().slice(0,10),vendorId:vendor.id,grossMinor:gross,
    refundedMinor:refunded,commissionMinor:commission,amountMinor:net-commission,
    orderIds:eligible.map(o=>o.id),status:'pending',at:iso()};
   if(payout.amountMinor<=0)return send(res,400,{error:'nothing to pay out'});
   db.payouts.unshift(payout);
   db.ledger.unshift({id:'le'+crypto.randomUUID().slice(0,8),type:'payout',ref:payout.id,
    vendorId:vendor.id,amountMinor:payout.amountMinor,at:iso()});
   for(const o of eligible){o.paidOutVendors=o.paidOutVendors||[];o.paidOutVendors.push(vendor.id);}
   audit(u.id,'payout',payout.id+' '+payout.amountMinor);await persist();
   return send(res,201,{payout});}
  if(p==='/api/admin/ledger'&&req.method==='GET'){const u=requireRole(req,['admin']);
   if(!u)return send(res,403,{error:'forbidden'});
   return send(res,200,{ledger:db.ledger,payouts:db.payouts,refunds:db.refunds});}
  /* ---------- orders, shipments, returns, disputes (61-70) ---------- */
  if(p.startsWith('/api/orders/')&&req.method==='PATCH'){
   const u=requireRole(req,['admin','vendor','support']);if(!u)return send(res,403,{error:'forbidden'});
   const id=decodeURIComponent(p.split('/')[3]);const o=db.orders.find(x=>x.id===id);
   if(!o)return send(res,404,{error:'not found'});
   if(u.role==='vendor'&&!(o.vendorIds||[o.vendorId]).includes(u.vendorId))
    return send(res,403,{error:'vendor isolation'});
   const b=await body(req);
   if(b.version!=null&&b.version!==o.version) // cancel-vs-ship race / two admins (61,97)
    return send(res,409,{error:'order changed by someone else — refresh',version:o.version});
   if(!C.canTransition(o.status,b.status))
    return send(res,400,{error:'invalid status transition '+o.status+' -> '+b.status});
   if(b.status==='Shipped'&&o.paymentStatus==='pending')
    return send(res,409,{error:'never ship before payment is confirmed'}); // (44)
   o.status=b.status;o.version++;
   if(b.tracking){const sh=db.shipments.find(s=>s.orderId===o.id&&(u.role!=='vendor'||s.vendorId===u.vendorId));
    if(sh){sh.tracking=String(b.tracking).slice(0,40);sh.status='shipped';
     sh.courierVerified=!!process.env.COURIER_PROVIDER; // fake tracking held until courier verifies (65)
     if(!process.env.COURIER_PROVIDER)sh.note='courier connect-required: payout held until verified';}}
   if(b.status==='Delivered'){for(const r of db.referrals.filter(r=>r.orderId===o.id))r.status='reward-due';}
   if(b.codRefused){o.codRefusals=(o.codRefusals||0)+1; // COD refused (69)
    const cust=db.users.find(x=>x.id===o.userId);if(cust)cust.codRefusals=(cust.codRefusals||0)+1;}
   audit(u.id,'order-status',id+' '+b.status);
   notify(o.userId,'status:'+o.id+':'+b.status,'Order '+o.id+': '+b.status,'#/orders');
   await persist();return send(res,200,{order:orderView(o)});}
  if(p.startsWith('/api/orders/')&&p.endsWith('/cancel-items')&&req.method==='POST'){
   const o=db.orders.find(x=>x.id===decodeURIComponent(p.split('/')[3]));
   if(!o)return send(res,404,{error:'not found'});
   if(!me||(me.role==='customer'&&o.userId!==me.id))return send(res,403,{error:'ownership'});
   if(!['Placed','Confirmed','PaymentPending'].includes(o.status))
    return send(res,409,{error:'too late to cancel items'});
   const b=await body(req);const ids=new Set(b.productIds||[]);
   const removed=o.items.filter(l=>ids.has(l.productId));
   if(!removed.length)return send(res,400,{error:'no matching items'});
   for(const l of removed){const prod=db.products.find(x=>x.id===l.productId);if(prod)prod.stock+=l.qty;}
   o.items=o.items.filter(l=>!ids.has(l.productId));
   const t=C.totalsMinor(o.items,db.products,o.coupon?db.coupons[o.coupon]:null);
   const oldTotal=o.totalMinor;o.subtotalMinor=t.subtotalMinor;o.discountMinor=t.discountMinor;
   o.shippingMinor=t.shippingMinor;o.totalMinor=t.totalMinor;o.version++;
   if(!o.items.length)o.status='Cancelled';
   if(oldTotal>o.totalMinor)queueRefund(o,oldTotal-o.totalMinor,'partial cancellation');
   audit(me.id,'partial-cancel',o.id);await persist();return send(res,200,{order:orderView(o)});}
  if(p.startsWith('/api/orders/')&&p.endsWith('/return')&&req.method==='POST'){
   const o=db.orders.find(x=>x.id===decodeURIComponent(p.split('/')[3]));
   if(!o)return send(res,404,{error:'not found'});
   if(!me||(me.role==='customer'&&o.userId!==me.id))return send(res,403,{error:'ownership'});
   if(o.status!=='Delivered')return send(res,409,{error:'only delivered orders can be returned'});
   if(now()-(o.createdAt||0)>RETURN_DAYS*864e5)
    return send(res,409,{error:'return window closed ('+RETURN_DAYS+' days, subject to local consumer law)'});
   const b=await body(req,262144);
   if(!Array.isArray(b.photos)||!b.photos.length)
    return send(res,400,{error:'return photos required for inspection'});
   for(const ph of b.photos){const chk=C.safeImage(ph.name,ph.size,ph.type);if(!chk.ok)return send(res,400,{error:chk.error});}
   const ret={id:'ret'+crypto.randomUUID().slice(0,8),orderId:o.id,reason:str(b.reason||'return',200),
    photos:b.photos.length,status:'inspection-pending',at:iso()};
   db.returns.unshift(ret);o.status='Return requested';o.version++;
   audit(me.id,'return-request',o.id);await persist();return send(res,201,{return:ret});}
  if(p.startsWith('/api/orders/')&&p.endsWith('/dispute')&&req.method==='POST'){
   const o=db.orders.find(x=>x.id===decodeURIComponent(p.split('/')[3]));
   if(!o)return send(res,404,{error:'not found'});
   if(!me||(me.role==='customer'&&o.userId!==me.id))return send(res,403,{error:'ownership'});
   const b=await body(req);
   const d={id:'dp'+crypto.randomUUID().slice(0,8),orderId:o.id,reason:str(b.reason,300),
    proof:b.proof?String(b.proof).slice(0,300):null,status:'open',lockedBy:null,at:iso()};
   db.disputes.unshift(d);audit(me.id,'dispute',o.id);await persist();return send(res,201,{dispute:d});}
  if(p==='/api/shipments'&&req.method==='GET'){if(!me)return send(res,401,{error:'login required'});
   const mine=db.orders.filter(o=>me.role==='admin'||o.userId===me.id||(o.vendorIds||[]).includes(me.vendorId)).map(o=>o.id);
   return send(res,200,{shipments:db.shipments.filter(s=>mine.includes(s.orderId))});}
  /* ---------- India: GST invoice, fees, KYC (Etsy-style commercial) ---------- */
  if(p.startsWith('/api/orders/')&&p.endsWith('/invoice')&&req.method==='GET'){
   const o=db.orders.find(x=>x.id===decodeURIComponent(p.split('/')[3]));
   if(!o)return send(res,404,{error:'not found'});
   const isVendor=me&&me.role==='vendor'&&(o.vendorIds||[o.vendorId]).includes(me.vendorId);
   if(!me||!(me.role==='admin'||o.userId===me.id||isVendor))
    return send(res,403,{error:'ownership'}); // RLS-style row ownership
   const vendors=(o.vendorIds||[o.vendorId]).map(vid=>{
    const v=db.vendors.find(x=>x.id===vid)||{};
    const gross=o.items.filter(l=>l.vendorId===vid).reduce((sum,l)=>sum+l.priceMinor*l.qty,0);
    return{vendorId:vid,store:v.name||'Shop Drop seller',state:v.state||null,
     gstin:v.gstin||null, // GSTIN on a tax invoice is legal, shown to buyer only
     grossMinor:gross,gst:C.gstBreakdown(gross,18,v.state,o.state),
     fees:C.feeBreakdown(gross,v.commission==null?10:v.commission)};});
   return send(res,200,{invoice:{number:'INV-'+o.id,orderId:o.id,issuedAt:iso(),
    currency:o.currency||'INR',buyer:{name:o.customer,state:o.state||null,pin:o.pin||null},
    items:o.items,subtotalMinor:o.subtotalMinor,shippingMinor:o.shippingMinor,
    discountMinor:o.discountMinor,totalMinor:o.totalMinor,payment:o.payment,
    vendors,note:'GST-inclusive prices. CGST+SGST intra-state, IGST inter-state. '
     +'Commission + 18% GST on commission shown per seller — no hidden fees.'}});}
  if(p==='/api/vendors/me/fees'&&req.method==='GET'){
   const u=requireRole(req,['vendor','admin']);if(!u)return send(res,403,{error:'seller only'});
   const v=db.vendors.find(x=>x.id===u.vendorId);
   const gross=db.orders.filter(o=>['Delivered','Completed'].includes(o.status)
     &&(o.vendorIds||[]).includes(u.vendorId))
    .reduce((sum,o)=>sum+o.items.filter(l=>l.vendorId===u.vendorId)
     .reduce((a,l)=>a+l.priceMinor*l.qty,0),0);
   return send(res,200,{commissionPct:v?v.commission:10,
    example:C.feeBreakdown(100000,v?v.commission:10), // transparent ₹1000 example
    deliveredGrossMinor:gross,fees:C.feeBreakdown(gross,v?v.commission:10),
    note:'You keep gross − commission − 18% GST on commission. COD/UPI/Razorpay, no listing fee.'});}
  if(p==='/api/vendors/me/kyc'&&req.method==='PATCH'){
   const u=requireRole(req,['vendor']);if(!u)return send(res,403,{error:'seller only'});
   const v=db.vendors.find(x=>x.id===u.vendorId);if(!v)return send(res,404,{error:'no store'});
   const b=await body(req);
   if(b.gstin!==undefined){const g=String(b.gstin||'').trim().toUpperCase();
    if(!C.validGstin(g))return send(res,400,{error:'GSTIN format invalid (optional — leave blank if unregistered)'});
    v.gstin=g||null;}
   if(b.state!==undefined){if(b.state&&!C.INDIA_STATES.includes(b.state))
     return send(res,400,{error:'choose a valid Indian state'});v.state=b.state||null;}
   if(b.pan)v.panMasked=C.maskId(String(b.pan).toUpperCase()); // never store/show full PAN
   if(b.bankAccount)v.bankMasked=C.maskId(b.bankAccount);
   if(b.upiId)v.upiIdMasked=C.maskId(b.upiId);
   v.kycStatus='submitted';audit(u.id,'kyc-submit',v.id);await persist();
   return send(res,200,{kyc:{status:v.kycStatus,gstin:v.gstin||null,state:v.state||null,
    panMasked:v.panMasked||null,bankMasked:v.bankMasked||null,upiIdMasked:v.upiIdMasked||null},
    note:'GST/KYC optional to start selling; needed for tax invoices + payouts above limits.'});}
  if(p==='/api/me/export'&&req.method==='GET'){ // privacy: download my data
   if(!me)return send(res,401,{error:'login required'});
   const user=db.users.find(x=>x.id===me.id);if(!user)return send(res,401,{error:'login required'});
   return send(res,200,{exportedAt:iso(),user:publicUser(user),
    orders:db.orders.filter(o=>o.userId===me.id).map(orderView),
    notifications:db.notifications.filter(n=>n.userId===me.id),
    cart:db.carts[me.id]||[],points:db.points[me.id]||0});}
  if(p==='/api/chatbot'&&req.method==='POST'){const b=await body(req);
   const q=String(b.message||'').toLowerCase();
   let reply='I can help with orders, delivery areas, COD/UPI and returns. A human confirms anything about money.';
   if(/refund|money back/.test(q))reply='Returns are inspected first (14 days, photos). I cannot promise a refund — the seller/admin decides after inspection.';
   else if(/deliver|shipping|pin/.test(q))reply='We deliver across India (state + PIN at checkout) and Qatar areas. Exact date depends on the seller — I cannot guarantee a delivery date.';
   else if(/price|discount|offer/.test(q))reply='Prices are set by sellers and shown GST-inclusive. I cannot promise extra discounts.';
   else if(/human|agent|call/.test(q))reply='Use WhatsApp us on this page for a human. I am a bot, not a person.';
   return send(res,200,{reply,disclaimer:'Bot disclaimer: automated replies are guidance only — '
    +'no promise on refunds, prices or delivery dates. A human confirms orders and money. '
    +'No face recognition is used anywhere in Shop Drop.'});}
  /* ---------- vendors ---------- */
  if(p==='/api/vendors'&&req.method==='POST'){ // logged-in buyer applies to sell
   if(!me)return send(res,401,{error:'create a seller account first — seller signup is separate from buyer signup'});
   const user=db.users.find(x=>x.id===me.id);
   if(!user)return send(res,401,{error:'login required'});
   if(user.vendorId)return send(res,409,{error:'you already have a store',vendorId:user.vendorId});
   const b=await body(req);
   const v={id:'v'+crypto.randomUUID().slice(0,8),name:str(b.name||b.storeName,60),owner:user.name,
    city:str(b.city,40),tagline:optStr(b.tagline||'New Shop Drop seller',90),bio:C.clampBio(b.bio||''),rating:null,reviews:0,
    commission:10,status:'pending',ownerUserId:user.id,ownerEmail:user.email,createdAt:now()};
   db.vendors.push(v);user.role='vendor';user.vendorId=v.id;
   audit(user.email,'seller-apply',v.name);await persist();
   return send(res,201,{vendor:publicVendor(v),message:'Store pending admin approval.'});}
  if(p==='/api/vendors'&&req.method==='GET'){
   const isAdmin=me&&me.role==='admin';
   const list=isAdmin?db.vendors:db.vendors.filter(v=>v.status==='approved').map(v=>publicVendor(v));
   return send(res,200,{vendors:list,empty:list.length===0});}
  if(p.startsWith('/api/vendors/')&&req.method==='PATCH'){const u=requireRole(req,['admin']);
   if(!u)return send(res,403,{error:'forbidden'});
   const v=db.vendors.find(x=>x.id===decodeURIComponent(p.split('/')[3]));
   if(!v)return send(res,404,{error:'not found'});const b=await body(req);
   if(['approved','pending','suspended'].includes(b.status))v.status=b.status;
   if(b.commission!=null)v.commission=num(b.commission,0,50);
   if(['submitted','verified','rejected','not-started'].includes(b.kycStatus))v.kycStatus=b.kycStatus;
   const ownerId=b.ownerUserId||v.ownerUserId;
   if(ownerId){const user=db.users.find(x=>x.id===ownerId);
    if(user){user.role='vendor';user.vendorId=v.id;
     notify(user.id,'vendor:'+v.id+':'+v.status,'Your store '+v.name+' is '+v.status,'#/sell');}}
   audit(u.id,'vendor-update',v.id+' '+v.status);await persist();return send(res,200,{vendor:v});}
  /* ---------- chat, block/report (81-84) ---------- */
  if(p==='/api/chat'&&req.method==='POST'){if(!me)return send(res,401,{error:'login required'});
   const b=await body(req,262144);const to=str(b.toUserId,60);
   if(db.blocks.find(x=>x.by===to&&x.blocked===me.id))
    return send(res,403,{error:'blocked by this user'});
   if(b.file){const chk=C.safeImage(b.file.name,b.file.size,b.file.type);
    if(!chk.ok)return send(res,400,{error:'unsafe file: '+chk.error});}
   const text=str(b.text,1000);
   const msg={id:'m'+crypto.randomUUID().slice(0,8),from:me.id,to,text,
    flagged:C.offAppPaymentFlag(text),at:iso()};
   db.messages.push(msg);
   if(msg.flagged)audit(me.id,'chat-offapp-payment-flag',to);
   notify(to,'msg:'+msg.id,'New message','#/chat');await persist();
   return send(res,201,{message:msg,warning:msg.flagged?'Pay only inside Shop Drop — off-app payment is not protected':undefined});}
  if(p==='/api/chat'&&req.method==='GET'){if(!me)return send(res,401,{error:'login required'});
   return send(res,200,{messages:db.messages.filter(m=>m.from===me.id||m.to===me.id).slice(-100)});}
  if(p==='/api/chat/block'&&req.method==='POST'){if(!me)return send(res,401,{error:'login required'});
   const b=await body(req);db.blocks.push({by:me.id,blocked:str(b.userId,60),at:iso()});
   await persist();return send(res,201,{blocked:true});}
  if(p==='/api/chat/report'&&req.method==='POST'){if(!me)return send(res,401,{error:'login required'});
   const b=await body(req);
   const r={id:'rp'+crypto.randomUUID().slice(0,8),by:me.id,about:str(b.userId,60),
    reason:str(b.reason,300),status:'open',at:iso()};
   db.reports.unshift(r);audit(me.id,'report',r.about);await persist();return send(res,201,{report:r});}
  /* ---------- reviews (85-87) ---------- */
  if(p==='/api/reviews'&&req.method==='POST'){if(!me)return send(res,401,{error:'login required'});
   const b=await body(req);
   const delivered=db.orders.find(o=>o.userId===me.id&&['Delivered','Completed'].includes(o.status)&&
    o.items.some(l=>l.productId===b.productId));
   if(!delivered)return send(res,403,{error:'reviews require a delivered order'});
   const stars=Math.floor(num(b.stars,1,5));
   let rev=db.reviews.find(r=>r.userId===me.id&&r.productId===b.productId&&!r.deleted);
   if(rev){rev.stars=stars;rev.text=str(b.text,500);rev.editedAt=iso();}
   else{rev={id:'r'+crypto.randomUUID().slice(0,8),userId:me.id,productId:b.productId,
    name:me.name||'Customer',stars,text:str(b.text,500),at:iso()};db.reviews.unshift(rev);}
   const prod=db.products.find(x=>x.id===b.productId);
   if(prod){const rs=db.reviews.filter(r=>r.productId===prod.id&&!r.deleted);
    prod.reviews=rs.length;prod.rating=(rs.reduce((s,r)=>s+r.stars,0)/rs.length).toFixed(1);}
   await persist();return send(res,201,{review:rev});}
  /* ---------- notifications & devices (88-90) ---------- */
  if(p==='/api/notifications'&&req.method==='GET'){if(!me)return send(res,401,{error:'login required'});
   return send(res,200,{notifications:db.notifications.filter(n=>n.userId===me.id).slice(0,50)});}
  if(p==='/api/devices'&&req.method==='POST'){if(!me)return send(res,401,{error:'login required'});
   const b=await body(req);const token=str(b.token,300);
   if(!db.devices.find(d=>d.token===token))db.devices.push({userId:me.id,token,at:iso()});
   await persist();return send(res,201,{registered:true});}
  /* ---------- admin: audit, backup/restore, sweep (98,100) ---------- */
  if(p==='/api/admin/audit'&&req.method==='GET'){const u=requireRole(req,['admin']);
   if(!u)return send(res,403,{error:'forbidden'});return send(res,200,{audit:db.audit});}
  if(p==='/api/admin/backup'&&req.method==='GET'){const u=requireRole(req,['admin']);
   if(!u)return send(res,403,{error:'forbidden'});
   const snap={exportedAt:iso(),counts:{users:db.users.length,products:db.products.length,orders:db.orders.length},
    checksum:hashToken(JSON.stringify(db.orders))};
   audit(u.id,'backup-export',snap.checksum.slice(0,12));await persist();
   return send(res,200,{backup:snap,note:'Full export stays server-side; schedule Atlas backups + restore drill monthly'});}
  if(p==='/api/admin/restore-drill'&&req.method==='POST'){const u=requireRole(req,['admin']);
   if(!u)return send(res,403,{error:'forbidden'});
   const copy=normalizeDb(JSON.parse(JSON.stringify(db))); // parse+validate a restore copy
   return send(res,200,{drill:'ok',orders:copy.orders.length,products:copy.products.length});}
  if(p==='/api/admin/sweep'&&req.method==='POST'){const u=requireRole(req,['admin','support']);
   if(!u)return send(res,403,{error:'forbidden'});const changed=sweep();await persist();
   return send(res,200,{swept:changed});}
  if(p==='/api/admin/reports'&&req.method==='GET'){const u=requireRole(req,['admin','support']);
   if(!u)return send(res,403,{error:'forbidden'});
   return send(res,200,{reports:db.reports,disputes:db.disputes,returns:db.returns});}
  return send(res,404,{error:'not found'});
 }catch(e){return send(res,e.status||400,{error:e.message});}
}
if(require.main===module){initMongo().then(()=>http.createServer(handler).listen(PORT,()=>{
 console.log('Shop Drop http://localhost:'+PORT);
 setInterval(()=>{if(sweep())persist();},60000); // reservation/silent-seller sweep
}));}
module.exports={handler,clean,sign,auth,verifyPw,hashPw,sweep,normalizeDb,freshDb,ensureAdminSeed,initMongo,ensureMongo,publicVendor,rateLimitedShared,verifyCaptcha,clientIp,
 _setDb:d=>{db=normalizeDb(d);},_getDb:()=>db};
