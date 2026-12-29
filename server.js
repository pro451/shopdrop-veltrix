'use strict';
/* Shop Drop server — hardened. No system is 100% unhackable; defence in depth:
   auth roles + vendor isolation, validation, rate limit, CSP/security headers,
   CORS allowlist, CSRF token for cookie-less API via custom header, HMAC webhook
   verify, audit log, env secrets only, Mongo or local JSON persistence. */
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const seed=require('./data.js'),S=require('./store.js');
const ROOT=__dirname,PORT=process.env.PORT||8790;
const SECRET=process.env.AUTH_SECRET||''; // required in production
const WEBHOOK_SECRET=process.env.PAYMENT_WEBHOOK_SECRET||'';
const ALLOWED_ORIGINS=(process.env.ALLOWED_ORIGINS||'https://pro451.github.io,https://shopdrop-veltrix.vercel.app,http://localhost:8790').split(',');
const DB_FILE=process.env.DATA_FILE||path.join(ROOT,'data','db.json');
let db=null,mongo=null;
function loadDb(){if(db)return db;
 try{db=JSON.parse(fs.readFileSync(DB_FILE,'utf8'));}catch(e){db={vendors:seed.vendors,products:seed.products,orders:seed.orders,reviews:seed.reviews,users:[],audit:[]};}
 return db;}
async function initMongo(){if(!process.env.MONGODB_URI)return false;
 try{const {MongoClient}=require('mongodb');const c=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:5000});
  await c.connect();mongo=c.db(process.env.MONGODB_DB||'shopdrop');
  const doc=await mongo.collection('state').findOne({_id:'main'});
  if(doc&&doc.data)db=doc.data;else{loadDb();await persist();}
  return true;}catch(e){console.error('Mongo unavailable, local fallback');return false;}}
let persistQueue=Promise.resolve();
function persist(){const snap=JSON.stringify(db);
 persistQueue=persistQueue.then(async()=>{
  if(mongo){await mongo.collection('state').updateOne({_id:'main'},{$set:{data:JSON.parse(snap),updatedAt:new Date()}},{upsert:true});}
  else{fs.mkdirSync(path.dirname(DB_FILE),{recursive:true});const tmp=DB_FILE+'.tmp';fs.writeFileSync(tmp,snap);fs.renameSync(tmp,DB_FILE);}
 }).catch(e=>console.error('persist failed',e.message));
 return persistQueue;}
function audit(actor,action,detail){db.audit=db.audit||[];db.audit.unshift({at:new Date().toISOString(),actor:actor||'anon',action,detail:String(detail||'').slice(0,200)});db.audit=db.audit.slice(0,500);}
/* --- validation: reject NoSQL operators, prototype pollution, oversize --- */
function clean(v,depth){depth=depth||0;if(depth>6)throw new Error('too deep');
 if(Array.isArray(v))return v.slice(0,200).map(x=>clean(x,depth+1));
 if(v&&typeof v==='object'){const o={};for(const k of Object.keys(v)){if(k.startsWith('$')||k.includes('.')||['__proto__','constructor','prototype'].includes(k))throw new Error('bad key');o[k]=clean(v[k],depth+1);}return o;}
 if(typeof v==='string')return v.slice(0,2000);
 return v;}
function str(v,max){if(typeof v!=='string'||!v.trim()||v.length>(max||120))throw new Error('invalid string');return v.trim();}
function num(v,min,max){const n=Number(v);if(!Number.isFinite(n)||n<min||n>max)throw new Error('invalid number');return n;}
/* --- auth: scrypt passwords, HMAC tokens, roles --- */
function hashPw(pw){const salt=crypto.randomBytes(16).toString('hex');return salt+':'+crypto.scryptSync(pw,salt,64).toString('hex');}
function verifyPw(pw,stored){const[salt,h]=String(stored).split(':');if(!salt||!h)return false;
 return crypto.timingSafeEqual(Buffer.from(h,'hex'),crypto.scryptSync(pw,salt,64));}
function sign(payload){if(!SECRET)throw new Error('AUTH_SECRET not set');
 const body=Buffer.from(JSON.stringify({...payload,exp:Date.now()+7*864e5})).toString('base64url');
 return body+'.'+crypto.createHmac('sha256',SECRET).update(body).digest('base64url');}
function auth(req){const h=req.headers.authorization||'';if(!h.startsWith('Bearer ')||!SECRET)return null;
 const[body,sig]=h.slice(7).split('.');if(!body||!sig)return null;
 const expect=crypto.createHmac('sha256',SECRET).update(body).digest('base64url');
 if(sig.length!==expect.length||!crypto.timingSafeEqual(Buffer.from(sig),Buffer.from(expect)))return null;
 try{const p=JSON.parse(Buffer.from(body,'base64url').toString());return p.exp>Date.now()?p:null;}catch(e){return null;}}
function requireRole(req,roles){const u=auth(req);if(!u||!roles.includes(u.role))return null;return u;}
/* --- rate limit per IP+route --- */
const hits=new Map();
function rateLimited(req,route,limit){const key=(req.socket.remoteAddress||'?')+route;const now=Date.now();
 const arr=(hits.get(key)||[]).filter(t=>now-t<60000);arr.push(now);hits.set(key,arr);return arr.length>(limit||60);}
const MIME={'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'};
const STATIC=new Set(['index.html','styles.css','app.js','data.js','store.js','clerk.js','logo.svg','README.md']);
function headers(req,res){const origin=req.headers.origin;
 if(origin&&ALLOWED_ORIGINS.includes(origin)){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');}
 res.setHeader('Access-Control-Allow-Headers','Content-Type,Authorization,X-ShopDrop-CSRF');
 res.setHeader('Access-Control-Allow-Methods','GET,POST,PATCH,DELETE,OPTIONS');
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' https://*.clerk.accounts.dev; connect-src 'self' https://*.clerk.accounts.dev; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');
 res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
 res.setHeader('Strict-Transport-Security','max-age=31536000; includeSubDomains');
 res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');}
function send(res,code,obj){res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(obj));}
function body(req){return new Promise((resolve,reject)=>{let data='',size=0;
 req.on('data',c=>{size+=c.length;if(size>65536){reject(new Error('body too large'));req.destroy();}data+=c;});
 req.on('end',()=>{try{resolve(data?clean(JSON.parse(data)):{})}catch(e){reject(e);}});req.on('error',reject);});}
async function handler(req,res){headers(req,res);loadDb();
 const url=new URL(req.url,'http://x'),p=url.pathname;
 if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
 try{
  if(p==='/health')return send(res,200,{ok:true,service:'shopdrop',database:mongo?'mongodb':'local-json',persistent:true,products:db.products.length,vendors:db.vendors.length,orders:db.orders.length});
  if(p.startsWith('/api/')){
   if(rateLimited(req,p,p.includes('auth')?10:120))return send(res,429,{error:'Too many requests'});
   // CSRF: state-changing API calls must send custom header (blocks simple cross-site form posts)
   if(req.method!=='GET'&&p!=='/api/payment/webhook'&&req.headers['x-shopdrop-csrf']!=='1')return send(res,403,{error:'CSRF header required'});
   if(p==='/api/products'&&req.method==='GET')return send(res,200,{products:db.products,vendors:db.vendors});
   if(p==='/api/auth/register'&&req.method==='POST'){const b=await body(req);
     const email=str(b.email,120).toLowerCase();if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return send(res,400,{error:'bad email'});
     if(typeof b.password!=='string'||b.password.length<10)return send(res,400,{error:'password min 10 chars'});
     if(db.users.find(u=>u.email===email))return send(res,409,{error:'exists'});
     // Role can never be self-assigned admin/vendor; vendorId only set by admin approval flow.
     const user={id:'u'+crypto.randomUUID(),name:str(b.name,60),email,role:'customer',vendorId:null,pw:hashPw(b.password)};
     db.users.push(user);audit(email,'register','customer');await persist();
     return send(res,201,{token:sign({id:user.id,role:user.role,vendorId:null}),user:{name:user.name,role:user.role}});}
   if(p==='/api/auth/login'&&req.method==='POST'){const b=await body(req);
     const user=db.users.find(u=>u.email===String(b.email||'').toLowerCase());
     if(!user||!verifyPw(String(b.password||''),user.pw)){audit(b.email,'login-failed','');await persist();return send(res,401,{error:'invalid credentials'});}
     audit(user.email,'login',user.role);await persist();
     return send(res,200,{token:sign({id:user.id,role:user.role,vendorId:user.vendorId}),user:{name:user.name,role:user.role,vendorId:user.vendorId}});}
   if(p==='/api/orders'&&req.method==='POST'){const b=await body(req);
     if(!Array.isArray(b.items)||!b.items.length||b.items.length>50)return send(res,400,{error:'items required'});
     const items=b.items.map(l=>{const prod=db.products.find(x=>x.id===l.productId);if(!prod)throw new Error('unknown product');
       return{productId:prod.id,qty:Math.floor(num(l.qty,1,99)),price:prod.price,vendorId:prod.vendorId};});
     const t=S.cartTotals(items,db.products,seed.coupons[String(b.coupon||'').toUpperCase()]||null);
     const order={id:'SD-'+crypto.randomInt(1000,9999),customer:str(b.customer,60),phone:str(b.phone,20),address:str(b.address,200),
       items,total:t.total,status:'Placed',payment:b.payment==='Payment link'?'Payment link':'COD',vendorId:items[0].vendorId,created:new Date().toISOString()};
     db.orders.unshift(order);audit(order.customer,'order-created',order.id+' '+order.total);await persist();
     return send(res,201,{order:{id:order.id,total:order.total,status:order.status,payment:order.payment}});}
   if(p==='/api/vendors'&&req.method==='POST'){const b=await body(req);
     const v={id:'v'+crypto.randomUUID().slice(0,8),name:str(b.name,60),owner:str(b.owner,60),city:str(b.city,40),tagline:str(b.tagline||'New vendor',90),rating:5,commission:10,status:'pending'};
     db.vendors.push(v);audit(v.owner,'vendor-register',v.name);await persist();return send(res,201,{vendor:v});}
   if(p==='/api/products'&&req.method==='POST'){const u=requireRole(req,['admin','vendor']);if(!u)return send(res,403,{error:'forbidden'});
     const b=await body(req);
     // Vendor isolation: vendors can only create for their own store.
     const vendorId=u.role==='admin'?str(b.vendorId,40):u.vendorId;
     if(!vendorId||!db.vendors.find(v=>v.id===vendorId))return send(res,400,{error:'bad vendor'});
     const prod={id:'p'+crypto.randomUUID().slice(0,8),name:str(b.name,70),category:str(b.category,30),price:num(b.price,1,100000),oldPrice:Math.round(num(b.price,1,100000)*1.2),vendorId,stock:Math.floor(num(b.stock,0,100000)),rating:'5.0',reviews:0,emoji:'🛍️',desc:'Vendor product.'};
     db.products.unshift(prod);audit(u.id,'product-create',prod.name);await persist();return send(res,201,{product:prod});}
   if(p.startsWith('/api/orders/')&&req.method==='PATCH'){const u=requireRole(req,['admin','vendor','support']);if(!u)return send(res,403,{error:'forbidden'});
     const id=decodeURIComponent(p.split('/')[3]);const order=db.orders.find(o=>o.id===id);if(!order)return send(res,404,{error:'not found'});
     if(u.role==='vendor'&&order.vendorId!==u.vendorId)return send(res,403,{error:'vendor isolation'});
     const b=await body(req);const allowed=['Placed','Confirmed','Packed','Shipped','Delivered','Return requested','Returned','Cancelled'];
     if(!allowed.includes(b.status))return send(res,400,{error:'bad status'});
     order.status=b.status;audit(u.id,'order-status',id+' '+b.status);await persist();return send(res,200,{order});}
   if(p==='/api/admin/audit'&&req.method==='GET'){const u=requireRole(req,['admin']);if(!u)return send(res,403,{error:'forbidden'});return send(res,200,{audit:db.audit||[]});}
   if(p==='/api/payment/webhook'&&req.method==='POST'){
     // Verify HMAC signature over raw body; never trust payment claims without it.
     let raw='';await new Promise(r=>{req.on('data',c=>raw+=c);req.on('end',r);});
     if(!WEBHOOK_SECRET)return send(res,503,{error:'webhook not configured'});
     const sig=req.headers['x-payment-signature']||'';
     const expect=crypto.createHmac('sha256',WEBHOOK_SECRET).update(raw).digest('hex');
     if(sig.length!==expect.length||!crypto.timingSafeEqual(Buffer.from(sig),Buffer.from(expect)))return send(res,401,{error:'bad signature'});
     const evt=clean(JSON.parse(raw));audit('payment','webhook',evt.type||'event');await persist();
     return send(res,200,{received:true});}
   return send(res,404,{error:'not found'});
  }
  // static allowlist only — no directory traversal, no source/config exposure
  const name=p==='/'?'index.html':decodeURIComponent(p.slice(1));
  if(!STATIC.has(name))return send(res,404,{error:'not found'});
  const file=path.join(ROOT,name);
  res.writeHead(200,{'Content-Type':MIME[path.extname(name)]||'text/plain','Cache-Control':'no-cache'});
  return res.end(fs.readFileSync(file));
 }catch(e){return send(res,400,{error:e.message});}
}
if(require.main===module){initMongo().then(()=>http.createServer(handler).listen(PORT,()=>console.log('Shop Drop http://localhost:'+PORT)));}
module.exports={handler,clean,sign,auth,verifyPw,hashPw,_setDb:d=>{db=d;},_getDb:()=>db};
