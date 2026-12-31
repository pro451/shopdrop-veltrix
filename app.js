(function(){'use strict';
/* ShopDrop REAL app — no demo/seed data. Catalogue, sellers and orders come
   from the backend API only. Empty marketplace = honest empty states +
   onboarding. Buyer/seller signup separate; admin invite-only (no UI). */
var S=window.ShopDrop;
var API_BASE=(location.hostname==='pro451.github.io')?'https://shopdrop-veltrix.vercel.app':'';
function load(k,d){try{var v=JSON.parse(localStorage.getItem('shopdrop.'+k));return v==null?d:v;}catch(e){return d;}}
/* purge old demo caches from the seed era */
['orders','vendors','products','reviews'].forEach(function(k){localStorage.removeItem('shopdrop.'+k);});
var state={cart:load('cart',[]),wishlist:load('wishlist',[]),user:load('user',null),
 products:[],vendors:[],orders:[],coupon:null,loaded:false,apiError:null};
function save(){localStorage.setItem('shopdrop.cart',JSON.stringify(state.cart));
 localStorage.setItem('shopdrop.wishlist',JSON.stringify(state.wishlist));
 localStorage.setItem('shopdrop.user',JSON.stringify(state.user));}
function $(s){return document.querySelector(s);}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function banner(msg){var d=document.getElementById('netBanner');
 if(!d){d=document.createElement('div');d.id='netBanner';d.className='banner';document.body.appendChild(d);}
 d.textContent=msg;d.hidden=!msg;clearTimeout(banner._t);
 if(msg)banner._t=setTimeout(function(){d.hidden=true;},6000);}
function idemKey(){var k=localStorage.getItem('shopdrop.idem');
 if(!k){k='ck-'+Date.now()+'-'+Math.random().toString(36).slice(2,10);localStorage.setItem('shopdrop.idem',k);}return k;}
function slowData(){var c=navigator.connection||{};
 return !!(c.saveData||/2g/.test(c.effectiveType||''));}
function api(path,opts){opts=opts||{};var ctrl=new AbortController();
 var timer=setTimeout(function(){ctrl.abort();},slowData()?30000:12000);
 return fetch(API_BASE+path,{method:opts.method||'GET',signal:ctrl.signal,
  headers:Object.assign({'Content-Type':'application/json','X-ShopDrop-CSRF':'1',
   'Idempotency-Key':opts.idem||idemKey(),'Authorization':'Bearer '+(localStorage.getItem('shopdrop.token')||'')},opts.headers||{}),
  body:opts.body?JSON.stringify(opts.body):undefined})
  .then(function(r){clearTimeout(timer);return r.json().then(function(j){return{status:r.status,json:j};});})
  .catch(function(e){clearTimeout(timer);
   if(!opts.method&&!opts._retried){opts._retried=true;return api(path,opts);} // slow data: retry GET once
   throw e;});}
function fmtDate(iso){try{return new Intl.DateTimeFormat(lang==='ar'?'ar-QA':undefined,
 {dateStyle:'medium',timeStyle:'short'}).format(new Date(iso));}catch(e){return iso||'';}}
window.ShopDropAPI=api;
function vendor(id){return state.vendors.find(function(v){return v.id===id;})||{name:'Shop Drop seller'};}
var _prevCounts={};
function hopCount(id,val){var el=$(id);if(!el)return;
 if(_prevCounts[id]!=null&&_prevCounts[id]!==val&&motionOk()){
  el.classList.remove('mi-hop');void el.offsetWidth;el.classList.add('mi-hop');}
 _prevCounts[id]=val;el.textContent=val;}
function counts(){hopCount('#cartCount',state.cart.reduce(function(s,l){return s+l.qty;},0));
 hopCount('#wishCount',state.wishlist.length);
 $('#kProducts').textContent=state.products.length;
 $('#kVendors').textContent=state.vendors.length;
 $('#kOrders').textContent=state.orders.length;
 $('#authBtn').textContent=state.user?state.user.name+' ('+(state.user.accountType||state.user.role)+')':'Sign in';
 $('#heroNote').textContent=state.apiError?'Could not reach the marketplace server — retry in a moment.'
  :state.products.length?state.products.length+' real products from '+state.vendors.length+' approved sellers.'
  :'The marketplace just opened — no products yet. Be the first seller, or check back soon.';}
function refresh(){return api('/api/products?limit=100').then(function(r){
  if(r.status===200){state.products=r.json.products||[];state.vendors=r.json.vendors||[];state.apiError=null;
   try{localStorage.setItem('shopdrop.catalogCache',JSON.stringify({products:state.products,vendors:state.vendors}));}catch(e){}}
  else state.apiError=r.json.error||'server error';
  state.loaded=true;counts();route();
 }).catch(function(){state.apiError='offline';state.loaded=true;counts();route();});}
function stars(p){return p.reviews?('★ '+p.rating+' ('+p.reviews+' reviews)'):'No reviews yet';}
function productCard(p){var wished=state.wishlist.includes(p.id);
 var thumb=p.image?'<img src="'+esc(p.image)+'" alt="">':esc(p.emoji||'🛍️');
 return '<article class="card product"><div class="thumb">'+thumb+'</div><p><span class="tag">'+esc(p.category)+'</span> <span class="muted">'+esc(p.vendorName||vendor(p.vendorId).name)+'</span></p><h3>'+esc(p.name)+'</h3><p class="muted">'+stars(p)+' · '+p.stock+' in stock</p><p><span class="price">'+S.money(p.price)+'</span>'+(p.oldPrice?' <span class="old">'+S.money(p.oldPrice)+'</span>':'')+'</p><div class="row"><button class="primary" data-add="'+p.id+'"'+(p.stock<=0?' disabled':'')+'>'+(p.stock<=0?'Sold out':'Add to cart')+'</button><button data-wish="'+p.id+'">'+(wished?'♥ Saved':'♡ Wishlist')+'</button><button data-view="'+p.id+'">Details</button></div></article>';}
function emptyShop(filtered){
 if(filtered)return '<section class="card empty"><span class="big-emoji">🔍</span><h2>No results</h2><p>Nothing matches that search/filter yet.</p><button class="primary" id="clearFilters">Clear all filters</button></section>';
 return '<section class="card empty"><span class="big-emoji">🏪</span><h2>The marketplace is open — shelves are empty</h2>'+
 '<p>No products yet. This is a brand-new real marketplace: products appear here only when approved sellers add them.</p>'+
 '<div class="row" style="justify-content:center"><button class="accent big" data-auth-tab="seller">🏪 Be the first seller</button>'+
 '<button class="primary big" data-auth-tab="buyer">🛒 Create buyer account</button></div>'+
 '<p class="hint">Seller stores are approved by the admin before products go live.</p></section>';}
function renderStudio(){var u=state.user;
 if(!u||u.role!=='vendor'){$('#view').innerHTML='<section class="studio"><h2>🏪 Seller Studio</h2><p>Your artisan business HQ — products, fees, KYC/GST, payouts. Separate from the buyer marketplace.</p><button class="accent big" data-auth-tab="seller">🏪 Sign up as Seller</button> <button class="ghost big" data-auth-tab="login">Seller log in</button></section>';return;}
 $('#view').innerHTML='<section class="studio"><h2>🏪 Seller Studio — '+esc(u.storeName||'')+'</h2>'+
 '<p>Fees are transparent: commission + 18% GST on commission. No listing fee. COD · UPI · Razorpay.</p>'+
 '<div class="grid"><div class="card" id="feeBox"><h3>Fees & earnings</h3><p class="muted">Loading…</p></div>'+
 '<div class="card"><h3>KYC / GST (optional to start)</h3><form id="kycForm">'+
 '<label>State<select name="state"><option value="">Select state</option>'+ShopDropCore.INDIA_STATES.map(function(x){return '<option>'+esc(x)+'</option>';}).join('')+'</select></label>'+
 '<label>GSTIN (optional)<input name="gstin" maxlength="15" placeholder="27ABCDE1234F1Z5"></label>'+
 '<label>PAN (masked, optional)<input name="pan" maxlength="10"></label>'+
 '<label>UPI ID for payouts (masked)<input name="upiId" maxlength="60"></label>'+
 '<button class="primary">Save KYC/GST</button><p class="hint" id="kycMsg"></p></form></div>'+
 '<div class="card"><h3>Quick links</h3><p><a class="primary btn" href="#/sell">Add products</a></p><p><a class="ghost btn" href="#/orders">Store orders + GST invoices</a></p></div></div></section>';
 api('/api/vendors/me/fees').then(function(r){if(r.status!==200)return;var f=r.json;
  $('#feeBox').innerHTML='<h3>Fees & earnings</h3><p>Commission <b>'+f.commissionPct+'%</b></p>'+
  '<p class="muted">Example ₹1,000 sale: commission '+S.money(f.example.commissionMinor/100)+
  ' + GST on fee '+S.money(f.example.gstOnCommissionMinor/100)+' → you receive <b>'+
  S.money(f.example.sellerReceivesMinor/100)+'</b></p><p>Delivered gross: <b>'+
  S.money(f.deliveredGrossMinor/100)+'</b> · you receive '+S.money(f.fees.sellerReceivesMinor/100)+'</p>';});
 $('#kycForm').onsubmit=function(e){e.preventDefault();var f=new FormData(e.target);
  api('/api/vendors/me/kyc',{method:'PATCH',body:{state:f.get('state')||undefined,
   gstin:f.get('gstin')||undefined,pan:f.get('pan')||undefined,upiId:f.get('upiId')||undefined}})
  .then(function(r){$('#kycMsg').textContent=r.status<300?'KYC '+r.json.kyc.status+'. '+r.json.note:r.json.error;});};}
function renderShop(){var q={search:$('#search').value,category:$('#category').value,sort:$('#sort').value};
 var list=S.filterProducts(state.products,q);
 $('#view').innerHTML='<div class="row between buyer-hero"><h2>🛍️ Buyer Marketplace — Handmade & Artisan India</h2><span class="muted">'+list.length+' products</span></div>'+
  (list.length?'<div class="grid">'+list.map(productCard).join('')+'</div>':emptyShop(!!(q.search||q.category!=='All')));
 var c=$('#clearFilters');if(c)c.onclick=function(){$('#search').value='';$('#category').value='All';renderShop();};
 counts();}
function renderVendors(){
 if(!state.vendors.length){$('#view').innerHTML='<section class="card empty"><span class="big-emoji">🌱</span><h2>No sellers yet</h2><p>Approved seller stores will appear here. Want to sell on Shop Drop?</p><button class="accent big" data-auth-tab="seller">🏪 Sign up as Seller</button></section>';return;}
 $('#view').innerHTML='<h2>Sellers</h2><div class="grid">'+state.vendors.map(function(v){
  var ps=state.products.filter(function(p){return p.vendorId===v.id;});
  return '<article class="card"><span class="tag approved">approved seller</span><h3>'+esc(v.name)+'</h3><p>'+esc(v.tagline||'')+'</p>'+(v.bio?'<p class="muted">'+esc(v.bio.slice(0,280))+(v.bio.length>280?'…':'')+'</p>':'')+(v.contactEmail?'<p class="muted">'+esc(v.contactEmail)+'</p>':'')+'<p class="muted">'+esc(v.city||'')+' · '+ps.length+' products</p><button class="primary" data-vendor-shop="'+v.id+'">Shop this seller</button></article>';}).join('')+'</div>';}
function renderSell(){var u=state.user;
 if(!u){$('#view').innerHTML='<section class="card empty"><span class="big-emoji">🏪</span><h2>Sell on Shop Drop</h2><p>Seller signup is separate from buyer signup. Create a seller account, admin approves your store, then you add real products.</p><button class="accent big" data-auth-tab="seller">🏪 Sign up as Seller</button> <button class="ghost big" data-auth-tab="login">Already a seller? Log in</button></section>';return;}
 if(u.role==='customer'){$('#view').innerHTML='<section class="card"><h2>Open your store</h2><p class="muted">You have a buyer account. Apply to sell — your store stays <b>pending</b> until admin approves it.</p><form id="applyForm"><label>Store name<input required name="storeName" maxlength="60"></label><label>City<input required name="city" maxlength="40"></label><label>Tagline<input name="tagline" maxlength="90"></label><button class="accent">Apply to sell</button><p class="hint" id="applyMsg"></p></form></section>';
  $('#applyForm').onsubmit=function(e){e.preventDefault();var f=new FormData(e.target);
   api('/api/vendors',{method:'POST',body:{storeName:f.get('storeName'),city:f.get('city'),tagline:f.get('tagline')}})
   .then(function(r){if(r.status<300){banner(r.json.message||'Application sent — pending approval');refreshMe();}
    else $('#applyMsg').textContent=r.json.error;});};return;}
 if(u.role==='vendor'&&u.vendorStatus!=='approved'){
  $('#view').innerHTML='<section class="card empty"><span class="big-emoji">⏳</span><h2>'+esc(u.storeName||'Your store')+' is '+esc(u.vendorStatus||'pending')+'</h2><p>Admin approval is required before you can add products. You will get a notification here once approved.</p><button class="primary" id="recheck">Check approval status</button></section>';
  $('#recheck').onclick=function(){refreshMe().then(renderSell);};return;}
 if(u.role==='vendor'||u.role==='admin'){
  var mine=state.products.filter(function(p){return p.vendorId===u.vendorId;});
  $('#view').innerHTML='<div class="two"><section class="card"><h2>Add a real product</h2><p class="muted">Store: <b>'+esc(u.storeName||'Admin')+'</b> · approved ✅</p><form id="productForm"><label>Product name<input required name="name" maxlength="70"></label><label>Category<select name="category"><option>Handmade</option><option>Artisan</option><option>Textiles & Weaving</option><option>Jewellery</option><option>Pottery & Ceramics</option><option>Woodwork</option><option>Paintings & Art</option><option>Metalwork</option><option>Leather Goods</option><option>Home Decor</option><option>Vintage</option><option>Grocery</option><option>Home</option><option>Fashion</option><option>Electronics</option><option>Beauty</option><option>Sports</option><option>Other</option></select></label><label>Price ₹ (GST-inclusive)<input required type="number" min="1" max="100000" step="0.01" name="price"></label><label>Stock<input required type="number" min="0" max="100000" name="stock" value="10"></label><label>Emoji / icon<input name="emoji" maxlength="4" placeholder="🛍️"></label><label>Description<textarea name="desc" maxlength="500"></textarea></label><button class="primary">Publish product</button><p class="hint" id="prodMsg"></p></form></section>'+
  '<section class="card"><h2>Your products ('+mine.length+')</h2>'+(mine.length?mine.map(function(p){return '<div class="line"><span>'+esc(p.emoji||'🛍️')+' <b>'+esc(p.name)+'</b><br><span class="muted">'+S.money(p.price)+' · '+p.stock+' in stock</span></span><button data-del-product="'+p.id+'">Remove</button></div>';}).join(''):'<p class="muted">No products yet — add your first real product on the left. It appears in the shop instantly.</p>')+'</section></div>';
  $('#productForm').onsubmit=function(e){e.preventDefault();var f=new FormData(e.target);
   var payload={name:f.get('name'),category:f.get('category'),price:+f.get('price'),stock:+f.get('stock'),
    emoji:f.get('emoji')||undefined,desc:f.get('desc')||undefined,
    idempotencyKey:'prod-'+Date.now()+'-'+Math.random().toString(36).slice(2,10)};
   if(!navigator.onLine){queueUpload(payload);
    $('#prodMsg').textContent='Airplane/offline — product queued, uploads automatically when back online.';return;}
   api('/api/products',{method:'POST',body:payload,idem:payload.idempotencyKey})
   .then(function(r){if(r.status<300){banner('Product live: '+r.json.product.name);refresh();}
    else $('#prodMsg').textContent=r.json.error;})
   .catch(function(){queueUpload(payload);
    $('#prodMsg').textContent='Connection lost — product queued, retries automatically. No duplicate.';});};return;}
 $('#view').innerHTML='<section class="card empty"><h2>Sell on Shop Drop</h2><p>Log in with a seller account to manage your store.</p></section>';}
function orderTable(orders,admin){if(!orders.length)return '<p class="muted">No orders yet.</p>';
 return '<table><tr><th>Order</th><th>Status</th><th>Payment</th><th>Total</th>'+(admin?'<th>Actions</th>':'')+'</tr>'+
 orders.map(function(o){return '<tr><td><b>'+esc(o.id)+'</b><br><span class="muted">'+esc(o.customer||'')+(o.created?' · '+esc(fmtDate(o.created)):'')+'</span></td><td>'+esc(o.status)+'</td><td>'+esc(o.payment)+'</td><td>'+S.money(o.total)+'</td>'+(admin?'<td><button data-advance="'+o.id+'" data-status="'+esc(o.status)+'">Advance</button></td>':'')+'</tr>';}).join('')+'</table>';}
function renderOrders(){var u=state.user;
 if(!u){$('#view').innerHTML='<section class="card empty"><span class="big-emoji">📦</span><h2>My orders</h2><p>Log in to see your orders, or track with order ID + phone after checkout.</p><button class="primary big" data-auth-tab="login">Log in</button></section>';return;}
 $('#view').innerHTML='<section class="card"><h2>'+(u.role==='vendor'?'Store orders':'My orders')+'</h2><p class="muted">Loading…</p></section>';
 api('/api/orders').then(function(r){state.orders=r.status===200?r.json.orders:[];
  $('#view').innerHTML='<section class="card"><h2>'+(u.role==='vendor'?'Store orders':'My orders')+'</h2>'+orderTable(state.orders,u.role==='vendor'||u.role==='admin')+'</section>';counts();})
 .catch(function(){$('#view').innerHTML='<section class="card empty"><h2>Offline</h2><p>Retry when connected.</p></section>';});}
function renderAdmin(){var u=state.user;
 if(!u||u.role!=='admin'){$('#view').innerHTML='<section class="card empty"><span class="big-emoji">🔒</span><h2>Admin — invite only</h2><p>Admin accounts are created by Veltrix Solutions for the store owner. There is no public admin signup — nobody can register as admin.</p>'+(u?'<p class="muted">You are signed in as '+(u.accountType||u.role)+'.</p>':'<button class="primary big" data-auth-tab="login">Admin log in</button>')+'</section>';return;}
 $('#view').innerHTML='<h2>Admin dashboard</h2><section class="card"><p class="muted">Loading sellers & orders…</p></section>';
 Promise.all([api('/api/vendors'),api('/api/orders')]).then(function(rs){
  var vendors=rs[0].json.vendors||[];state.orders=rs[1].json.orders||[];
  var pending=vendors.filter(function(v){return v.status==='pending';});
  $('#view').innerHTML='<h2>Admin dashboard</h2><div class="grid">'+
  '<div class="card"><b>'+state.products.length+'</b><p class="muted">Live products</p></div>'+
  '<div class="card"><b>'+pending.length+'</b><p class="muted">Sellers awaiting approval</p></div>'+
  '<div class="card"><b>'+state.orders.length+'</b><p class="muted">Orders</p></div></div>'+
  '<section class="card"><h3>Seller approvals</h3>'+(vendors.length?vendors.map(function(v){
   return '<div class="line"><span><b>'+esc(v.name)+'</b> · '+esc(v.owner||'')+' · '+esc(v.city||'')+' <span class="tag '+esc(v.status)+'">'+esc(v.status)+'</span></span><span>'+(v.status!=='approved'?'<button class="primary" data-approve="'+v.id+'">Approve seller</button> ':'')+(v.status==='approved'?'<button data-suspend="'+v.id+'">Suspend</button>':'')+'</span></div>';}).join(''):'<p class="muted">No seller applications yet.</p>')+'</section>'+
  '<section class="card"><h3>Orders</h3>'+orderTable(state.orders,true)+'</section>'+
  '<div class="two"><section class="card"><h3>Create coupon</h3><form id="couponCreate"><label>Code<input required name="code" maxlength="24"></label><label>% off<input required type="number" name="pct" min="0" max="90"></label><label>Min spend QAR<input type="number" name="min" min="0" value="0"></label><button class="primary">Create coupon</button><p class="hint" id="couponMsg"></p></form></section>'+
  '<section class="card"><h3>Invite admin / support</h3><p class="muted">Single-use invite token, 7 days. Only give it to your team.</p><form id="inviteForm"><label>Role<select name="role"><option>support</option><option>admin</option></select></label><button class="accent">Create invite token</button><p class="hint" id="inviteOut"></p></form></section></div>';
  $('#couponCreate').onsubmit=function(e){e.preventDefault();var f=new FormData(e.target);
   api('/api/admin/coupons',{method:'POST',body:{code:f.get('code'),pct:+f.get('pct'),min:+f.get('min')}})
   .then(function(r){$('#couponMsg').textContent=r.status<300?'Coupon live: '+r.json.coupon.code:r.json.error;});};
  $('#inviteForm').onsubmit=function(e){e.preventDefault();var f=new FormData(e.target);
   api('/api/admin/invite',{method:'POST',body:{role:f.get('role')}})
   .then(function(r){$('#inviteOut').textContent=r.status<300?'Invite token (copy now): '+r.json.inviteToken:r.json.error;});};
  counts();}).catch(function(){banner('Offline — admin data not loaded');});}
function renderLegal(){$('#view').innerHTML='<section class="card"><h2>Legal, privacy & policies</h2>'+
 '<h3>Privacy</h3><p>We collect only account, order, delivery and (for sellers) KYC/GST details needed to run Shop Drop. We do not sell personal data. Emails are hidden from other users by default. PAN/bank details are stored masked. Download your data anytime: Account → Export my data. Delete your account anytime after open orders/payouts finish.</p>'+
 '<h3>Kids & parents</h3><p>Buyers under 18 need parent/guardian consent at signup. Sellers must be 18+ (KYC/GST). Parents can set a monthly spending cap in Account.</p>'+
 '<h3>SMS consent</h3><p>SMS codes/order messages only if you tick consent. Reply STOP or use opt-out to stop SMS. Rate-limited, never marketing spam.</p>'+
 '<h3>Keys & security</h3><p>No secret keys in the frontend — payment/CAPTCHA secrets stay on the server. Row ownership is checked on every request (your orders/cart/invoices are yours only). No face recognition anywhere; camera/mic are disabled by policy. Fonts are system/self-hosted — no third-party font tracking.</p>'+
 '<h3>Chatbot disclaimer</h3><p>Bot replies are guidance only — no promise on refunds, prices or delivery dates. A human confirms orders and money.</p>'+
 '<h3>Terms & fees</h3><p>Prices in ₹, GST-inclusive, set by sellers. Marketplace commission (default 10%) + 18% GST on commission is shown in Seller Studio before you sell — no hidden fees, no listing fee. GST invoice (CGST/SGST or IGST) is generated per order.</p>'+
 '<h3>Returns & refunds</h3><p>Unused items may be returned within 14 days with photos for inspection. Refunds go to the original payment method (UPI/Razorpay), or cash for COD after inspection.</p>'+
 '<h3>Shipping India</h3><p>₹49 per seller, free at ₹999+ per seller. State + 6-digit PIN required. Qatar areas also supported by API.</p></section>';}
function renderAccount(){var u=state.user;
 if(!u){$('#view').innerHTML='<section class="card empty"><span class="big-emoji">👋</span><h2>Account</h2><p>Create a buyer or seller account — they are separate.</p><div class="row" style="justify-content:center"><button class="primary big" data-auth-tab="buyer">🛒 Buyer signup</button><button class="accent big" data-auth-tab="seller">🏪 Seller signup</button><button class="ghost big" data-auth-tab="login">Log in</button></div></section>';return;}
 $('#view').innerHTML='<section class="card"><h2>'+esc(u.name)+'</h2><p><span class="tag">'+esc(u.accountType||u.role)+'</span> '+esc(u.email)+(u.storeName?' · Store: <b>'+esc(u.storeName)+'</b> ('+esc(u.vendorStatus||'')+')':'')+'</p><p class="muted">Points, notifications and messages load from the server. Reviews need a delivered order. Pay only inside Shop Drop.</p><div class="row"><button class="primary" id="notifBtn">My notifications</button><button id="logoutBtn">Log out</button></div><div id="accountOut"></div></section>';
 $('#logoutBtn').onclick=function(){api('/api/auth/logout',{method:'POST',body:{}}).catch(function(){});
  localStorage.removeItem('shopdrop.token');state.user=null;save();counts();route();};
 $('#accountOut').insertAdjacentHTML('beforebegin',
  '<div class="row"><button id="permBtn">Enable notifications</button></div>'+
  '<form id="profileForm"><label>Bio (max 5000 chars)<textarea name="bio" maxlength="5000" rows="3">'+esc(u.bio||'')+'</textarea></label>'+
  '<label class="check"><input type="checkbox" name="hideEmail"'+(u.hideEmail!==false?' checked':'')+'> Hide my email from other users</label>'+
  '<button class="primary">Save profile</button><p class="hint" id="profileMsg"></p></form>'+
  '<form id="capForm"><label>Monthly spending cap ₹ (0 = no cap)<input name="cap" type="number" min="0" value="'+(u.spendingCapMinor?u.spendingCapMinor/100:0)+'"></label><button>Set spending cap</button><p class="hint" id="capMsg"></p></form>'+
  '<div class="row"><button id="exportBtn">Export my data</button><button id="lockBtn">'+(localStorage.getItem('shopdrop.lockCred')?'🔐 Device lock ON (tap to turn off)':'🔐 Enable Face ID / device lock')+'</button></div><p class="hint">Device lock uses your phone Face ID/fingerprint/passkey to re-open Shop Drop after 1 min away. Local lock only — server login is unchanged.</p>'+
  '<hr><button id="deleteBtn" class="accent">Delete my account</button>'+
  '<p class="hint">Finish open orders/payouts first. After deletion you can sign up again with the same email.</p>');
 $('#profileForm').onsubmit=function(e){e.preventDefault();var f=new FormData(e.target);
  api('/api/me',{method:'PATCH',body:{bio:f.get('bio'),hideEmail:!!f.get('hideEmail')}})
  .then(function(r){$('#profileMsg').textContent=r.status<300?'Saved.':r.json.error;
   if(r.status<300){state.user=r.json.user;save();}});};
 $('#permBtn').onclick=function(){
  if(!('Notification' in window)){banner('Notifications not supported here — in-app notifications still work.');return;}
  Notification.requestPermission().then(function(p){
   banner(p==='granted'?'Notifications on.':'Notifications denied — no problem, in-app notifications still work.');})
  .catch(function(){banner('Notification permission unavailable — in-app notifications still work.');});};
 $('#capForm').onsubmit=function(e){e.preventDefault();var v=+new FormData(e.target).get('cap');
  api('/api/me',{method:'PATCH',body:{spendingCapMinor:v>0?Math.round(v*100):null}})
  .then(function(r){$('#capMsg').textContent=r.status<300?'Cap saved. Server blocks orders over it.':r.json.error;});};
 $('#lockBtn').onclick=toggleDeviceLock;
 $('#exportBtn').onclick=function(){api('/api/me/export').then(function(r){
  var blob=new Blob([JSON.stringify(r.json,null,2)],{type:'application/json'});
  var a=document.createElement('a');a.href=URL.createObjectURL(blob);
  a.download='shopdrop-my-data.json';a.click();});};
 $('#deleteBtn').onclick=function(){if(!confirm('Delete your account? This cannot be undone.'))return;
  api('/api/me',{method:'DELETE'}).then(function(r){
   if(r.status<300){localStorage.removeItem('shopdrop.token');state.user=null;state.cart=[];save();
    banner('Account deleted. You can sign up again with the same email.');counts();route();}
   else banner(r.json.error);});};
 $('#notifBtn').onclick=function(){api('/api/notifications').then(function(r){
  $('#accountOut').innerHTML=r.status===200?(r.json.notifications.map(function(n){return '<p>'+esc(n.title)+' <span class="muted">'+esc(fmtDate(n.at))+'</span> <a href="'+esc(n.link)+'">Open</a></p>';}).join('')||'<p>No notifications.</p>'):'<p>Sign in again.</p>';});};}
var cartSyncTimer=null;
function syncCartToServer(){if(!localStorage.getItem('shopdrop.token'))return;
 clearTimeout(cartSyncTimer);cartSyncTimer=setTimeout(function(){
  api('/api/cart',{method:'POST',body:{items:state.cart}}).catch(function(){});},400);}
function syncCartFromServer(){if(!localStorage.getItem('shopdrop.token'))return;
 api('/api/cart').then(function(r){if(r.status!==200)return;
  var server=r.json.items||[];
  var merged=window.ShopDropCore?ShopDropCore.mergeCarts(state.cart,server):server;
  state.cart=server.length?server:merged;save();counts();}).catch(function(){});}
document.addEventListener('visibilitychange',function(){
 if(!document.hidden){syncCartFromServer();retryUploads();}});
window.addEventListener('focus',syncCartFromServer);
function route(){var h=location.hash||'#/';
 if(h.startsWith('#/studio'))renderStudio();else if(h.startsWith('#/vendors'))renderVendors();else if(h.startsWith('#/sell'))renderSell();
 else if(h.startsWith('#/orders'))renderOrders();else if(h.startsWith('#/admin'))renderAdmin();
 else if(h.startsWith('#/legal'))renderLegal();else if(h.startsWith('#/account'))renderAccount();
 else renderShop();counts();restoreFormDrafts();}
function openDrawer(html){$('#drawerBody').innerHTML=html;$('#drawer').classList.add('open');
 $('#drawer').setAttribute('aria-hidden','false');
 if(!history.state||!history.state.drawer)history.pushState({drawer:true},'');}
function closeDrawer(){$('#drawer').classList.remove('open');$('#drawer').setAttribute('aria-hidden','true');}
window.addEventListener('popstate',function(){
 if(!$('#authModal').hidden){$('#authModal').hidden=true;return;} // back quits onboarding, draft kept
 if($('#drawer').classList.contains('open')){saveCheckoutDraft();closeDrawer();route();}});
function renderCart(){var t=S.cartTotals(state.cart,state.products,state.coupon);
 var lines=state.cart.map(function(l){var p=state.products.find(function(x){return x.id===l.productId;});
  return p?'<div class="line"><span>'+esc(p.emoji||'🛍️')+' <b>'+esc(p.name)+'</b><br><span class="muted">'+S.money(p.price)+' × '+l.qty+'</span></span><span><button data-dec="'+p.id+'">−</button> <button data-inc="'+p.id+'">+</button></span></div>':'';}).join('')||'<p>Cart is empty. Add real products from the shop.</p>';
 openDrawer('<h2>Your cart</h2>'+lines+'<form id="couponForm"><label>Coupon (if the store gave you one)<input name="code"></label><button>Apply</button></form>'+
 '<div class="line"><span>Subtotal</span><b>'+S.money(t.subtotal)+'</b></div><div class="line"><span>Shipping (est.)</span><b>'+S.money(t.shipping)+'</b></div><div class="line"><span>Total (server confirms)</span><b>'+S.money(t.total)+'</b></div>'+
 '<h3>Checkout · India</h3><form id="checkoutForm"><label>Name<input required name="customer" maxlength="60" value="'+esc(state.user?state.user.name:'')+'"></label><label>Phone / WhatsApp<input required name="phone" maxlength="20" inputmode="tel"></label><label>State<select name="state">'+(window.ShopDropCore?ShopDropCore.INDIA_STATES:['Maharashtra']).map(function(x){return '<option>'+esc(x)+'</option>';}).join('')+'</select></label><label>PIN code<input required name="pin" maxlength="6" inputmode="numeric" pattern="[1-9][0-9]{5}" placeholder="411001"></label><label>Address<textarea required name="address" maxlength="200"></textarea></label><label>Payment<select name="payment"><option value="COD">COD — Cash on Delivery</option><option value="upi">UPI</option><option value="razorpay">Razorpay (card/UPI/netbanking)</option></select></label><button class="primary wide">Place order</button><p class="muted">GST-inclusive total, GST invoice after order. Shipping ₹49/seller, free ≥₹999. Totals recalculated on server. Never enter card/UPI PIN on this page.</p></form>');
 var draft=load('checkoutDraft',{});
 ['customer','phone','address','state','pin','payment'].forEach(function(k){var el=document.querySelector('#checkoutForm [name="'+k+'"]');
  if(el&&draft[k]&&(k==='state'||k==='payment'||!el.value))el.value=draft[k];});
 document.querySelectorAll('#checkoutForm input,#checkoutForm textarea,#checkoutForm select').forEach(function(el){
  el.addEventListener('input',saveCheckoutDraft);el.addEventListener('change',saveCheckoutDraft);});
 $('#couponForm').onsubmit=function(e){e.preventDefault();
  var code=new FormData(e.target).get('code').trim().toUpperCase();
  state.coupon=code?{code:code,pct:0,min:0}:null;
  if(code)sentButton(e.target.querySelector('button'),'Applied');
  banner(code?'Coupon '+code+' will be checked by the server at checkout':'');};
 $('#checkoutForm').onsubmit=checkout;}
function saveCheckoutDraft(){var f=document.getElementById('checkoutForm');if(!f)return;
 var d={};['customer','phone','address','state','pin','payment'].forEach(function(k){var el=f.querySelector('[name="'+k+'"]');
  if(el)d[k]=el.value;});localStorage.setItem('shopdrop.checkoutDraft',JSON.stringify(d));}
var checkoutBusy=false;
function checkout(e){e.preventDefault();if(!state.cart.length||checkoutBusy)return;checkoutBusy=true;keepAwake(true);
 var f=new FormData(e.target);var btn=e.target.querySelector('button.primary');
 if(btn){btn.disabled=true;btn.textContent='Placing order…';}
 var payload={customer:f.get('customer'),phone:f.get('phone'),address:f.get('address'),
  country:'IN',state:f.get('state'),pin:f.get('pin'),payment:f.get('payment'),
  coupon:state.coupon?state.coupon.code:undefined,
  items:state.cart,idempotencyKey:idemKey()};
 localStorage.setItem('shopdrop.pendingOrder',JSON.stringify(payload));
 api('/api/orders',{method:'POST',body:payload,idem:payload.idempotencyKey}).then(function(r){
  checkoutBusy=false;keepAwake(false);if(btn)btn.disabled=false;
  if(r.status<300){localStorage.removeItem('shopdrop.pendingOrder');localStorage.removeItem('shopdrop.idem');
   localStorage.removeItem('shopdrop.checkoutDraft');
   history.replaceState({confirmed:r.json.order.id},''); // back shows confirmation, not payment form
   state.cart=[];state.coupon=null;save();syncCartToServer();counts();
   if(btn)sentButton(btn,'Order sent',1600);
   var showConfirm=function(){openDrawer('<h2>Order placed 🎉</h2><p>Order <b>'+esc(r.json.order.id)+'</b> · '+S.money(r.json.order.total)+' · '+esc(r.json.order.payment)+'</p><p>Track it under My orders.</p><a class="primary btn" href="#/orders">My orders</a>');refresh();};
   if(motionOk())setTimeout(showConfirm,650);else showConfirm();}
  else banner(r.json.error||'Checkout failed — cart kept.');})
 .catch(function(){checkoutBusy=false;keepAwake(false);if(btn)btn.disabled=false;
  banner('Offline or slow network — order queued, retries with the same key. No double charge.');});}
function renderWishlist(){var list=state.products.filter(function(p){return state.wishlist.includes(p.id);});
 openDrawer('<h2>Wishlist</h2>'+(list.map(function(p){return '<div class="line"><span>'+esc(p.emoji||'🛍️')+' <b>'+esc(p.name)+'</b></span><button data-add="'+p.id+'">Add</button></div>';}).join('')||'<p>Nothing saved yet.</p>'));}
function renderProduct(id){var p=state.products.find(function(x){return x.id===id;});if(!p)return;
 openDrawer('<div class="thumb" style="font-size:90px;text-align:center;padding:30px;background:#ffeef5;border:3px dashed #26221c;border-radius:24px">'+(p.image?'<img src="'+esc(p.image)+'" style="max-width:100%">':esc(p.emoji||'🛍️'))+'</div><h2>'+esc(p.name)+'</h2><p>'+esc(p.desc||'')+'</p><p class="muted">Sold by '+esc(p.vendorName||vendor(p.vendorId).name)+' · '+stars(p)+' · '+p.stock+' in stock</p><p class="price">'+S.money(p.price)+'</p><button class="primary wide" data-add="'+p.id+'"'+(p.stock<=0?' disabled':'')+'>'+(p.stock<=0?'Sold out':'Add to cart')+'</button><div id="revBox"><p class="muted">Loading reviews…</p></div>');
 api('/api/products/'+encodeURIComponent(id)).then(function(r){
  var revs=r.status===200?r.json.reviews:[];
  $('#revBox').innerHTML='<h3>Reviews</h3>'+(revs.length?revs.map(function(rv){return '<p><b>'+esc(rv.name)+'</b> '+'★'.repeat(rv.stars)+'<br>'+esc(rv.text)+'</p>';}).join(''):'<p class="muted">No reviews yet — reviews come from delivered orders only.</p>');})
 .catch(function(){$('#revBox').innerHTML='';});}
/* ---------- auth: separate buyer / seller, admin invite-only ---------- */
var authTab='buyer';
var AUTH_COPY={buyer:{title:'🛒 Buyer signup',hint:'Shop from approved sellers, track orders, wishlist and reviews.',submit:'Create buyer account'},
 seller:{title:'🏪 Seller signup',hint:'Open your store. Admin approves it first, then you add real products and get orders.',submit:'Create seller account'},
 login:{title:'Log in',hint:'Buyers, sellers and invited admins log in here with the same form.',submit:'Log in'}};
function setAuthTab(tab){authTab=tab;
 document.querySelectorAll('[data-tab]').forEach(function(b){b.classList.toggle('active',b.dataset.tab===tab);});
 $('#authTitle').textContent=AUTH_COPY[tab].title;$('#authHint').textContent=AUTH_COPY[tab].hint;
 $('#authSubmit').textContent=AUTH_COPY[tab].submit;$('#authMsg').textContent='';
 document.querySelectorAll('[data-field="name"]').forEach(function(el){el.hidden=tab==='login';});
 document.querySelectorAll('[data-field="store"]').forEach(function(el){el.hidden=tab!=='seller';});
 var f=$('#authForm');f.name.required=tab!=='login';
 if(f.storeName)f.storeName.required=tab==='seller';if(f.city)f.city.required=tab==='seller';}
function openAuth(tab){var d=load('authDraft',null);
 setAuthTab(tab||(d&&d.tab)||'buyer');restoreAuthDraft();$('#authModal').hidden=false;
 if(!history.state||!history.state.auth)history.pushState({auth:true},'');}
function refreshMe(){if(!localStorage.getItem('shopdrop.token'))return Promise.resolve();
 return api('/api/me').then(function(r){if(r.status===200){state.user=r.json.user;save();counts();}
  else{state.user=null;localStorage.removeItem('shopdrop.token');save();counts();}}).catch(function(){});}
document.addEventListener('click',function(e){
 var tabBtn=e.target.closest('[data-auth-tab]');if(tabBtn){openAuth(tabBtn.dataset.authTab);return;}
 var t=e.target.closest('[data-tab]');if(t){setAuthTab(t.dataset.tab);return;}
 var b=e.target.closest('button');if(!b)return;
 if(b.dataset.add){var l=state.cart.find(function(x){return x.productId===b.dataset.add;});
  l?l.qty++:state.cart.push({productId:b.dataset.add,qty:1});save();syncCartToServer();counts();renderCart();}
 if(b.dataset.wish){var i=state.wishlist.indexOf(b.dataset.wish);
  i>=0?state.wishlist.splice(i,1):state.wishlist.push(b.dataset.wish);save();route();}
 if(b.dataset.view)renderProduct(b.dataset.view);
 if(b.dataset.inc){state.cart.find(function(x){return x.productId===b.dataset.inc;}).qty++;save();syncCartToServer();counts();renderCart();}
 if(b.dataset.dec){var l2=state.cart.find(function(x){return x.productId===b.dataset.dec;});l2.qty--;
  if(l2.qty<1)state.cart=state.cart.filter(function(x){return x!==l2;});save();syncCartToServer();counts();renderCart();}
 if(b.dataset.vendorShop){var vid=b.dataset.vendorShop;location.hash='#/';
  var list=state.products.filter(function(p){return p.vendorId===vid;});
  $('#view').innerHTML='<h2>'+esc(vendor(vid).name)+'</h2>'+(list.length?'<div class="grid">'+list.map(productCard).join('')+'</div>':'<section class="card empty"><h3>No products yet</h3><p>This seller has not added products yet.</p></section>');}
 if(b.dataset.approve)api('/api/vendors/'+b.dataset.approve,{method:'PATCH',body:{status:'approved'}})
  .then(function(r){banner(r.status<300?'Seller approved — they can add products now':r.json.error);refresh();});
 if(b.dataset.suspend)api('/api/vendors/'+b.dataset.suspend,{method:'PATCH',body:{status:'suspended'}})
  .then(function(){banner('Seller suspended');refresh();});
 if(b.dataset.delProduct)api('/api/products/'+b.dataset.delProduct,{method:'DELETE'})
  .then(function(r){banner(r.status<300?'Product removed':r.json.error);refresh();});
 if(b.dataset.invoice)api('/api/orders/'+b.dataset.invoice+'/invoice').then(function(r){
  if(r.status!==200){banner(r.json.error);return;}var inv=r.json.invoice;
  openDrawer('<h2>GST Invoice '+esc(inv.number)+'</h2><p>'+esc(inv.buyer.name)+' · '+
   esc(inv.buyer.state||'')+' '+esc(inv.buyer.pin||'')+'</p>'+
   inv.vendors.map(function(v){return '<div class="line"><span><b>'+esc(v.store)+'</b><br><span class="muted">GSTIN '+
    esc(v.gstin||'unregistered')+' · Taxable '+S.money(v.gst.taxableMinor/100)+
    (v.gst.igstMinor?' · IGST '+S.money(v.gst.igstMinor/100)
     :' · CGST '+S.money(v.gst.cgstMinor/100)+' + SGST '+S.money(v.gst.sgstMinor/100))+
    '<br>Commission '+S.money(v.fees.commissionMinor/100)+' + GST on fee '+
    S.money(v.fees.gstOnCommissionMinor/100)+'</span></span><b>'+S.money(v.grossMinor/100)+'</b></div>';}).join('')+
   '<div class="line"><span>Total (GST-inclusive)</span><b>'+S.money(inv.totalMinor/100)+'</b></div><p class="hint">'+esc(inv.note)+'</p>');});
 if(b.dataset.advance){var flow=['Placed','Confirmed','Packed','Shipped','Delivered'];
  var next=flow[flow.indexOf(b.dataset.status)+1];if(!next)return;
  api('/api/orders/'+b.dataset.advance,{method:'PATCH',body:{status:next}})
  .then(function(r){banner(r.status<300?'Order '+next:r.json.error);route();});}
});
var authBusy=false;
function saveAuthDraft(){var f=new FormData($('#authForm'));var d={tab:authTab};
 ['name','storeName','city','tagline','bio','email','phone'].forEach(function(k){d[k]=f.get(k)||'';});
 localStorage.setItem('shopdrop.authDraft',JSON.stringify(d));}
function restoreAuthDraft(){var d=load('authDraft',null);if(!d)return;
 var form=$('#authForm');['name','storeName','city','tagline','bio','email','phone'].forEach(function(k){
  if(form[k]&&d[k])form[k].value=d[k];});}
$('#authForm').addEventListener('input',function(){saveAuthDraft();
 var bio=document.querySelector('[name="bio"]'),bc=$('#bioCount');
 if(bio&&bc)bc.textContent=bio.value.length+' / 5000';});
$('#authForm').onsubmit=function(e){e.preventDefault();if(authBusy)return;
 var f=new FormData(e.target);
 var email=String(f.get('email')||'').trim();
 if(!email){$('#authMsg').textContent='Email is required — it cannot be blank.';return;}
 if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){$('#authMsg').textContent='Enter a valid email address.';return;}
 var pw=String(f.get('password')||'');
 if(pw.length<10){$('#authMsg').textContent='Password min 10 characters.';return;}
 if(!pw.trim()){$('#authMsg').textContent='Password cannot be only spaces.';return;}
 authBusy=true;
 var payload={email:email,password:pw,website:f.get('website')||undefined,
  captchaToken:(document.querySelector('[name="cf-turnstile-response"],[name="h-captcha-response"]')||{}).value||undefined};
 var path='/api/auth/login';
 if(authTab!=='login'){path='/api/auth/register';payload.accountType=authTab;
  payload.name=f.get('name');payload.phone=f.get('phone')||undefined;
  payload.hideEmail=!!f.get('hideEmail');payload.ageConfirmed=!!f.get('ageConfirmed');
  payload.parentConsent=!!f.get('parentConsent');payload.isMinor=!f.get('ageConfirmed');
  payload.smsConsent=!!f.get('smsConsent');
  if(!payload.ageConfirmed&&!payload.parentConsent){authBusy=false;
   $('#authMsg').textContent='Tick "I am 18+" — or parent/guardian consent if under 18.';return;}
  if(authTab==='seller'){payload.storeName=f.get('storeName');payload.city=f.get('city');
   payload.tagline=f.get('tagline')||undefined;payload.bio=f.get('bio')||undefined;}}
 $('#authSubmit').disabled=true;
 api(path,{method:'POST',body:payload}).then(function(r){authBusy=false;$('#authSubmit').disabled=false;
  if(r.status<300&&r.json.token){localStorage.setItem('shopdrop.token',r.json.token);
   state.user=r.json.user;save();localStorage.removeItem('shopdrop.authDraft');$('#authModal').hidden=true;counts();syncCartFromServer();
   banner(r.json.message||('Welcome, '+state.user.name+' ('+(state.user.accountType||state.user.role)+')'));
   location.hash=state.user.role==='admin'?'#/admin':state.user.role==='vendor'?'#/sell':'#/';
   refresh();}
  else $('#authMsg').textContent=r.json.error||'Failed — check details.';})
 .catch(function(){authBusy=false;$('#authSubmit').disabled=false;$('#authMsg').textContent='Offline — draft saved, finish signup when connected.';});};
$('#cartBtn').onclick=renderCart;$('#wishBtn').onclick=renderWishlist;
$('#drawerClose').onclick=function(){saveCheckoutDraft();closeDrawer();};
$('#authBtn').onclick=function(){if(state.user)location.hash='#/account';else openAuth('login');};
$('#authClose').onclick=function(){saveAuthDraft();$('#authModal').hidden=true;banner('Signup draft saved — resume anytime.');};
['search','category','sort'].forEach(function(id){document.getElementById(id).addEventListener('input',function(){
 if(location.hash&&location.hash!=='#/')location.hash='#/';renderShop();});});
window.addEventListener('hashchange',route);
window.addEventListener('offline',function(){banner('No internet — cart saved on this device.');});
window.addEventListener('online',function(){banner('Back online');refresh();retryPending();retryUploads();syncCartFromServer();});
function queueUpload(payload){var q=load('uploadQueue',[]);q.push(payload);
 if(window.ShopDropCore)q=ShopDropCore.dedupeQueue(q);
 localStorage.setItem('shopdrop.uploadQueue',JSON.stringify(q));}
var uploadsBusy=false,pendingBusy=false;
function retryUploads(){if(uploadsBusy)return;var q=load('uploadQueue',[]);if(!q.length||!navigator.onLine)return;
 uploadsBusy=true;keepAwake(true);
 var item=q[0];
 api('/api/products',{method:'POST',body:item,idem:item.idempotencyKey}).then(function(r){
  if(r.status<300||r.status===400||r.status===403){q.shift();
   localStorage.setItem('shopdrop.uploadQueue',JSON.stringify(q));
   if(r.status<300)banner('Queued product uploaded: '+r.json.product.name);
   refresh();uploadsBusy=false;keepAwake(false);retryUploads();return;}
  uploadsBusy=false;keepAwake(false);}).catch(function(){uploadsBusy=false;keepAwake(false);});}
function retryPending(){if(pendingBusy)return;var raw=localStorage.getItem('shopdrop.pendingOrder');if(!raw)return;
 pendingBusy=true;
 api('/api/orders',{method:'POST',body:JSON.parse(raw)}).then(function(r){
  if(r.status<300){localStorage.removeItem('shopdrop.pendingOrder');localStorage.removeItem('shopdrop.idem');
   state.cart=[];save();banner('Order confirmed: '+r.json.order.id);refresh();}
  pendingBusy=false;}).catch(function(){pendingBusy=false;});}
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(function(){});
var deferredInstall=null;
window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();deferredInstall=e;
 var b=document.getElementById('installBtn');if(b){b.hidden=false;b.onclick=function(){deferredInstall.prompt();};}});
/* dark mode + Arabic RTL, persisted; respects system first */
var theme=localStorage.getItem('shopdrop.theme')||
 (matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');
function applyTheme(){document.documentElement.classList.toggle('dark',theme==='dark');
 document.documentElement.classList.toggle('light',theme!=='dark');
 var b=$('#themeBtn');if(b)b.textContent=theme==='dark'?'☀️':'🌙';}
var lang=localStorage.getItem('shopdrop.lang')||'en';
var I18N={ar:{shop:'المتجر',sellers:'البائعون',sell:'بيع',studio:'استوديو البائع',orders:'طلباتي',admin:'الإدارة',legal:'قانوني',account:'الحساب',
 hero:'سوق حقيقي: المشترون يتسوقون والبائعون يفتحون متجرهم.',
 buyer:'🛒 التسجيل كمشتري',seller:'🏪 التسجيل كبائع'},
 hi:{shop:'दुकान',sellers:'विक्रेता',sell:'बेचें',studio:'सेलर स्टूडियो',orders:'मेरे ऑर्डर',admin:'एडमिन',legal:'कानूनी',account:'खाता',
 hero:'भारत का हस्तनिर्मित बाज़ार: खरीदार खरीदें, कारीगर अपना स्टोर खोलें। COD · UPI · GST बिल।',
 buyer:'🛒 खरीदार के रूप में जुड़ें',seller:'🏪 विक्रेता के रूप में जुड़ें'}};
function applyLang(){document.documentElement.lang=lang;
 document.documentElement.dir=(window.ShopDropCore?ShopDropCore.dirFor(lang):(lang==='ar'?'rtl':'ltr'));
 var b=$('#langBtn');if(b)b.textContent=lang==='en'?'हिन्दी':lang==='hi'?'العربية':'English';
 if(I18N[lang]){var t=I18N[lang];var nav=document.querySelectorAll('nav a');
  [t.shop,t.sellers,t.sell,t.studio,t.orders,t.admin,t.legal,t.account].forEach(function(x,i){if(nav[i])nav[i].textContent=x;});
  var sub=document.querySelector('.sub');if(sub)sub.textContent=t.hero;
  document.querySelectorAll('[data-auth-tab="buyer"]').forEach(function(x){x.textContent=t.buyer;});
  document.querySelectorAll('[data-auth-tab="seller"]').forEach(function(x){x.textContent=t.seller;});}}
var tb=$('#themeBtn');if(tb)tb.onclick=function(){theme=theme==='dark'?'light':'dark';
 localStorage.setItem('shopdrop.theme',theme);applyTheme();};
var lb=$('#langBtn');if(lb)lb.onclick=function(){lang=lang==='en'?'hi':lang==='hi'?'ar':'en';
 localStorage.setItem('shopdrop.lang',lang);applyLang();route();};
applyTheme();applyLang();
/* CAPTCHA hook: widget only loads if server configures a provider */
api('/api/config').then(function(r){var c=r.json||{};
 if(!c.captchaProvider||!c.captchaSiteKey)return;
 var box=$('#captchaBox');if(!box)return;
 var d=document.createElement('div');
 d.className=c.captchaProvider==='hcaptcha'?'h-captcha':'cf-turnstile';
 d.setAttribute('data-sitekey',c.captchaSiteKey);box.appendChild(d);
 var sc=document.createElement('script');sc.async=true;sc.defer=true;
 sc.src=c.captchaProvider==='hcaptcha'?'https://js.hcaptcha.com/1/api.js'
  :'https://challenges.cloudflare.com/turnstile/v0/api.js';
 document.head.appendChild(sc);}).catch(function(){});
if(slowData())banner('Slow data mode — lighter loading, longer timeouts.');
/* stale catalogue first paint on slow data, then refresh */
try{var cached=JSON.parse(localStorage.getItem('shopdrop.catalogCache')||'null');
 if(cached){state.products=cached.products||[];state.vendors=cached.vendors||[];}}catch(e){}
var botBtn=$('#botBtn');if(botBtn)botBtn.onclick=function(){$('#botBox').hidden=!$('#botBox').hidden;};
var botForm=$('#botForm');if(botForm)botForm.onsubmit=function(e){e.preventDefault();
 var q=new FormData(e.target).get('q');e.target.reset();
 $('#botLog').innerHTML+='<p><b>You:</b> '+esc(q)+'</p>';
 api('/api/chatbot',{method:'POST',body:{message:q}}).then(function(r){
  $('#botLog').innerHTML+='<p><b>Bot:</b> '+esc(r.json.reply)+'</p><p class="hint">'+esc(r.json.disclaimer)+'</p>';})
 .catch(function(){$('#botLog').innerHTML+='<p>Bot offline — use WhatsApp for a human.</p>';});};

/* ===== Interruption checklist: call/alarm/banner/control-center/app-switch,
   battery saver/low power, screen lock/Face ID, 2FA copy, upload/checkout ===== */
var wakeLock=null;
function keepAwake(on){try{
 if(on&&'wakeLock' in navigator&&!wakeLock)navigator.wakeLock.request('screen')
  .then(function(w){wakeLock=w;w.addEventListener('release',function(){wakeLock=null;});}).catch(function(){});
 if(!on&&wakeLock){wakeLock.release().catch(function(){});wakeLock=null;}}catch(e){}}
function saveUiState(){try{localStorage.setItem('shopdrop.uiState',JSON.stringify({
 route:location.hash||'#/',scrollY:window.scrollY,drawer:$('#drawer').classList.contains('open'),
 auth:!$('#authModal').hidden,authTab:authTab,at:Date.now(),
 search:($('#search')||{}).value||'',category:($('#category')||{}).value||'All',
 sort:($('#sort')||{}).value||''}));}catch(e){}}
function saveFormDrafts(){document.querySelectorAll('form[id]').forEach(function(f){
 if(f.id==='checkoutForm'){saveCheckoutDraft();return;}
 if(f.id==='authForm'){saveAuthDraft();return;}
 var d={};f.querySelectorAll('input,textarea,select').forEach(function(el){
  if(!el.name||el.type==='password'||el.type==='file'||el.type==='hidden')return;
  if(/otp|code/i.test(el.name))return; // 2FA codes never saved
  d[el.name]=el.type==='checkbox'?el.checked:el.value;});
 if(window.ShopDropCore)d=ShopDropCore.sanitizeDraft(d);
 try{localStorage.setItem('shopdrop.draft.'+f.id,JSON.stringify(d));}catch(e){}});}
function restoreFormDrafts(){document.querySelectorAll('form[id]').forEach(function(f){
 if(f.id==='checkoutForm'||f.id==='authForm')return;
 var d=load('draft.'+f.id,null);if(!d)return;
 f.querySelectorAll('input,textarea,select').forEach(function(el){
  if(!el.name||d[el.name]==null||el.type==='password'||el.type==='file')return;
  if(el.type==='checkbox')el.checked=!!d[el.name];else if(!el.value)el.value=d[el.name];});});}
function persistAll(){save();saveCheckoutDraft();saveAuthDraft();saveFormDrafts();saveUiState();
 try{localStorage.setItem('shopdrop.hiddenAt',String(Date.now()));}catch(e){}}
var resumedOnce=false;
function resume(reason){ /* call ended / alarm dismissed / back from 2FA app / unlock */
 var hiddenAt=+localStorage.getItem('shopdrop.hiddenAt')||0;
 var acts=window.ShopDropCore?ShopDropCore.resumeActions({
  pendingOrder:localStorage.getItem('shopdrop.pendingOrder'),
  uploadQueue:load('uploadQueue',[]),checkoutDraft:load('checkoutDraft',{}),
  authDraft:load('authDraft',null)}):[];
 restoreFormDrafts();retryPending();retryUploads();syncCartFromServer();refreshMe();
 if(checkoutBusy||pendingBusy)keepAwake(true);
 if(hiddenAt&&Date.now()-hiddenAt>15000&&acts.length)
  banner('Welcome back — cart, checkout and uploads restored. Nothing was lost.');
 maybeLock(hiddenAt);
 if(!document.hidden&&navigator.onLine&&!lowPowerMode)refresh();}
document.addEventListener('visibilitychange',function(){
 if(document.hidden){persistAll();keepAwake(false);}else resume('visible');});
window.addEventListener('pagehide',persistAll);           // screen lock / app killed
window.addEventListener('freeze',persistAll);             // frozen tab (battery saver)
window.addEventListener('blur',persistAll);               // call/alarm/control-center banner
window.addEventListener('pageshow',function(e){if(e.persisted)resume('bfcache');});
window.addEventListener('focus',function(){resume('focus');});
if(window.visualViewport)visualViewport.addEventListener('resize',saveUiState); // banner/keyboard/CC
window.addEventListener('resize',saveUiState);            // rotate / split-screen
document.addEventListener('input',function(e){if(e.target.form)saveFormDrafts();saveUiState();});
window.addEventListener('hashchange',saveUiState);
document.addEventListener('scroll',function(){clearTimeout(saveUiState._t);
 saveUiState._t=setTimeout(saveUiState,300);},{passive:true});
/* battery saver / low power: stop animations + defer catalogue refresh,
   but checkout/order/upload retries always run */
var lowPowerMode=false;
function applyPower(level,charging){var pol=window.ShopDropCore?
 ShopDropCore.interruptionPolicy({level:level,charging:charging,
  saveData:(navigator.connection||{}).saveData,
  effectiveType:(navigator.connection||{}).effectiveType,hidden:document.hidden}):{lowPower:false};
 var was=lowPowerMode;lowPowerMode=pol.lowPower;
 document.documentElement.classList.toggle('low-power',lowPowerMode);
 if(lowPowerMode&&!was)banner('Low power mode — animations off, cart & checkout still saved.');
 if(!lowPowerMode&&was)banner('Power ok — full mode back.');}
if(navigator.getBattery)navigator.getBattery().then(function(b){
 var upd=function(){applyPower(b.level,b.charging);};upd();
 b.addEventListener('levelchange',upd);b.addEventListener('chargingchange',upd);}).catch(function(){});
else applyPower(1,true);
if(navigator.connection&&navigator.connection.addEventListener)
 navigator.connection.addEventListener('change',function(){applyPower(1,true);});
/* Face ID / fingerprint device lock (WebAuthn platform authenticator, local) */
function b64url(buf){return btoa(String.fromCharCode.apply(null,new Uint8Array(buf)))
 .replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function unb64url(s){s=s.replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';
 return Uint8Array.from(atob(s),function(c){return c.charCodeAt(0);});}
function toggleDeviceLock(){
 if(localStorage.getItem('shopdrop.lockCred')){
  localStorage.removeItem('shopdrop.lockCred');banner('Device lock off.');route();return;}
 if(!window.PublicKeyCredential||!navigator.credentials){
  banner('Face ID/passkey not available in this browser — use your phone screen lock.');return;}
 var uid=new TextEncoder().encode((state.user&&state.user.email)||'shopdrop');
 navigator.credentials.create({publicKey:{challenge:crypto.getRandomValues(new Uint8Array(32)),
  rp:{name:'Shop Drop',id:location.hostname},
  user:{id:uid,name:(state.user&&state.user.email)||'shopdrop',displayName:(state.user&&state.user.name)||'Shop Drop'},
  pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],
  authenticatorSelection:{authenticatorAttachment:'platform',userVerification:'required',residentKey:'preferred'},
  timeout:60000}}).then(function(cred){
  localStorage.setItem('shopdrop.lockCred',b64url(cred.rawId));
  banner('Device lock on — Face ID/fingerprint after 1 minute away.');route();})
 .catch(function(){banner('Device lock not set up — cancelled or unsupported here.');});}
var lockShown=false;
function maybeLock(hiddenAt){var cred=localStorage.getItem('shopdrop.lockCred');
 if(!cred||lockShown||!state.user)return;
 var lock=window.ShopDropCore?ShopDropCore.shouldLock({enabled:true,hiddenAt:hiddenAt,now:Date.now()}):false;
 if(!lock)return;lockShown=true;
 var d=document.createElement('div');d.id='lockScreen';d.className='lock-screen';
 d.innerHTML='<div class="card"><h2>🔐 Shop Drop locked</h2><p>Unlock with Face ID / fingerprint to continue. Your cart and checkout are saved.</p><button class="primary wide" id="unlockBtn">Unlock</button><button class="ghost wide" id="lockLogout">Use password instead (log out)</button></div>';
 document.body.appendChild(d);
 d.querySelector('#lockLogout').onclick=function(){d.remove();lockShown=false;
  localStorage.removeItem('shopdrop.token');localStorage.removeItem('shopdrop.hiddenAt');state.user=null;save();counts();openAuth('login');};
 d.querySelector('#unlockBtn').onclick=function(){
  navigator.credentials.get({publicKey:{challenge:crypto.getRandomValues(new Uint8Array(32)),
   allowCredentials:[{type:'public-key',id:unb64url(cred)}],
   userVerification:'required',timeout:60000,rpId:location.hostname}})
  .then(function(){d.remove();lockShown=false;localStorage.removeItem('shopdrop.hiddenAt');banner('Unlocked — welcome back.');})
  .catch(function(){banner('Unlock failed — try Face ID again or use password.');});};}
/* 2FA / OTP copy: switch to SMS/mail app and back, draft + timer survive;
   code itself is never saved. WebOTP autofill where the phone supports it. */
var otpTimer=null;
function otpCountdown(){var until=+localStorage.getItem('shopdrop.otpUntil')||0;
 var el=$('#otpMsg');if(!el)return;clearInterval(otpTimer);
 var tick=function(){var left=Math.ceil((until-Date.now())/1000);
  if(left<=0){clearInterval(otpTimer);return;}
  el.textContent='Code sent — switch apps to copy it, come back and paste. Expires in '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0')+'.';};
 tick();otpTimer=setInterval(tick,1000);}
function wireOtp(){var req=$('#otpRequest'),ver=$('#otpVerify');if(!req)return;
 var dest=function(){return ($('#otpDest').value||'').trim();};
 req.onclick=function(){if(!dest()){$('#otpMsg').textContent='Enter email or phone for the code.';return;}
  api('/api/auth/otp/request',{method:'POST',body:{dest:dest(),consent:true}}).then(function(r){
   if(r.status<300){sentButton(req,'Sent',3000);
    localStorage.setItem('shopdrop.otpUntil',String(Date.now()+5*60000));
    localStorage.setItem('shopdrop.otpDest',dest());otpCountdown();
    if('OTPCredential' in window)navigator.credentials.get({otp:{transport:['sms']}})
     .then(function(c){if(c&&c.code)$('#otpCode').value=c.code;}).catch(function(){});}
   else $('#otpMsg').textContent=r.json.error;})
  .catch(function(){$('#otpMsg').textContent='Offline — request the code again when connected.';});};
 ver.onclick=function(){var code=($('#otpCode').value||'').replace(/\D/g,'');
  if(code.length<4){$('#otpMsg').textContent='Paste the code from SMS/email.';return;}
  api('/api/auth/otp/verify',{method:'POST',body:{dest:dest()||localStorage.getItem('shopdrop.otpDest'),code:code}})
  .then(function(r){$('#otpCode').value='';
   if(r.status<300)sentButton(ver,'Verified',3000);
   $('#otpMsg').textContent=r.status<300?'✅ Code verified.':(r.json.error||'Wrong code — request a new one.');})
  .catch(function(){$('#otpMsg').textContent='Offline — code kept on screen, verify when connected.';});};
 var savedDest=localStorage.getItem('shopdrop.otpDest');
 if(savedDest&&$('#otpDest'))$('#otpDest').value=savedDest;otpCountdown();}
wireOtp();
/* headphones / device change + notification banner tap: state already saved,
   just re-sync so nothing looks stale */
if(navigator.mediaDevices&&navigator.mediaDevices.addEventListener)
 navigator.mediaDevices.addEventListener('devicechange',function(){saveUiState();});
if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',function(e){
 if(e.data&&e.data.type==='shopdrop-resume')resume('sw');});
/* ask browser not to evict PWA storage under low-storage pressure */
if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(function(){});
/* restore scroll/search after kill/reopen */
(function(){var ui=load('uiState',null);if(!ui)return;
 if(ui.search&&$('#search'))$('#search').value=ui.search;
 if(ui.category&&$('#category'))$('#category').value=ui.category;
 if(ui.sort&&$('#sort'))$('#sort').value=ui.sort;
 if(ui.route&&(location.hash||'#/')===ui.route&&ui.scrollY)
  setTimeout(function(){window.scrollTo(0,ui.scrollY);},600);})();

/* ===== v3.4 micro-interactions (reel @thedzianis DhLe7ZJpwJT, named):
   1 arrow relay 2 letter roll 3 square fill 4 tracing outline
   5 lift and tilt 6 closing brackets 7 button becomes Sent
   8 selection hop 9 plus to cross 10 pen underline 11 cursor ring.
   Springs: cubic-bezier(.34,1.56,.64,1). All off under
   prefers-reduced-motion and low-power/save-data (see styles.css). */
function motionOk(){return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
 &&!document.documentElement.classList.contains('low-power');}
function sentButton(btn,label,ms){if(!btn||btn.classList.contains('mi-sent'))return;
 var orig=btn.innerHTML,wasDisabled=btn.disabled;
 btn.classList.add('mi-sent');btn.disabled=true;btn.textContent='✓ '+label;
 setTimeout(function(){btn.classList.remove('mi-sent');btn.innerHTML=orig;
  btn.disabled=wasDisabled;decorateMicro(btn.parentNode||document);},ms||2400);}
function decorateMicro(root){
 (root||document).querySelectorAll('button.primary,button.accent,a.btn.primary,a.btn.accent')
 .forEach(function(b){if(b.classList.contains('mi-sent')||b.querySelector('.mi-arrow'))return;
  var s=document.createElement('span');s.className='mi-arrow';s.setAttribute('aria-hidden','true');
  s.innerHTML='<span class="mi-track"><i>→</i><i>→</i></span>';b.appendChild(s);});}
function letterRoll(el){if(!el||el.dataset.miRoll)return;el.dataset.miRoll='1';
 var label=el.textContent.trim();if(!label)return;el.setAttribute('aria-label',label);
 var out='',i=0;
 el.childNodes.forEach(function(n){
  if(n.nodeType!==3){out+=n.outerHTML||'';return;}
  n.textContent.split('').forEach(function(ch){
   if(ch===' '||ch==='\u00a0'){out+=' ';return;}
   var c=esc(ch);
   out+='<span class="mi-roll" aria-hidden="true"><i style="--d:'+(i++*28)+'ms">'+c+'</i><i style="--d:'+((i-1)*28)+'ms">'+c+'</i></span>';});});
 el.innerHTML=out;}
(function initMicro(){
 /* chatbot markup sits after the script tags: wait for full DOM */
 if(document.readyState==='loading'){
  document.addEventListener('DOMContentLoaded',initMicro);return;}
 document.querySelectorAll('nav a').forEach(letterRoll);
 letterRoll(document.querySelector('.logo'));
 decorateMicro(document);
 var moT=null;
 new MutationObserver(function(){clearTimeout(moT);
  moT=setTimeout(function(){decorateMicro(document);},60);})
  .observe(document.body,{childList:true,subtree:true});
 /* 9 plus to cross: help bot + OTP details toggles */
 [['#botBtn','#botBox'],['#otpBox summary',null]].forEach(function(pair){
  var t=document.querySelector(pair[0]);if(!t||t.querySelector('.mi-plus'))return;
  var p=document.createElement('span');p.className='mi-plus';p.setAttribute('aria-hidden','true');
  t.insertBefore(p,t.firstChild);t.classList.add('mi-toggle');
  if(pair[1]&&!t.onclick)t.onclick=function(){
   var box=document.querySelector(pair[1]);if(box)box.hidden=!box.hidden;};
  t.addEventListener('click',function(){setTimeout(function(){
   var open=pair[1]?!(document.querySelector(pair[1])||{}).hidden
    :document.querySelector('#otpBox').open;
   t.classList.toggle('open',!!open);},0);});});
 /* 8 selection hop: category/sort selects */
 ['category','sort'].forEach(function(id){var el=document.getElementById(id);
  if(el)el.addEventListener('change',function(){if(!motionOk())return;
   el.classList.remove('mi-hop');void el.offsetWidth;el.classList.add('mi-hop');});});
 /* 5 lift and tilt: product cards, fine pointer only */
 if(window.matchMedia('(pointer: fine)').matches){
  document.addEventListener('pointermove',function(e){
   var card=e.target.closest?e.target.closest('.product'):null;
   document.querySelectorAll('.product.mi-tilt').forEach(function(c){
    if(c!==card){c.classList.remove('mi-tilt');c.style.transform='';}});
   if(!card||!motionOk())return;
   var r=card.getBoundingClientRect();
   var x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;
   card.classList.add('mi-tilt');
   card.style.transform='translateY(-6px) perspective(700px) rotateX('+(-y*5).toFixed(2)
    +'deg) rotateY('+(x*5).toFixed(2)+'deg)';});
  /* 11 cursor ring: follows, grows over interactive elements,
     native cursor stays visible (accessibility) */
  var ring=document.createElement('div');ring.id='cursorRing';
  ring.setAttribute('aria-hidden','true');document.body.appendChild(ring);
  var mx=-100,my=-100,rx=-100,ry=-100;
  document.addEventListener('pointermove',function(e){mx=e.clientX;my=e.clientY;
   var hot=e.target.closest&&e.target.closest('a,button,select,input,textarea,summary,label');
   ring.classList.toggle('hot',!!hot);ring.classList.add('on');});
  document.addEventListener('pointerleave',function(){ring.classList.remove('on');});
  (function loop(){rx+=(mx-rx)*.22;ry+=(my-ry)*.22;
   ring.style.transform='translate('+rx+'px,'+ry+'px) translate(-50%,-50%)';
   requestAnimationFrame(loop);})();}
})();

counts();refreshMe().then(refresh);retryPending();retryUploads();syncCartFromServer();
})();
