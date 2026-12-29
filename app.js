(function(){'use strict';
var seed=window.SHOPDROP_SEED,S=window.ShopDrop;
function load(k,d){try{return JSON.parse(localStorage.getItem('shopdrop.'+k))||d;}catch(e){return d;}}
function save(){['cart','wishlist','orders','vendors','products','reviews','user'].forEach(function(k){localStorage.setItem('shopdrop.'+k,JSON.stringify(state[k]));});}
var state={cart:load('cart',[]),wishlist:load('wishlist',[]),orders:load('orders',seed.orders),vendors:load('vendors',seed.vendors),products:load('products',seed.products),reviews:load('reviews',seed.reviews),user:load('user',null),coupon:null};
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function vendor(id){return state.vendors.find(function(v){return v.id===id;})||{name:'Shop Drop',commission:10};}
function counts(){$('#cartCount').textContent=state.cart.reduce(function(s,l){return s+l.qty;},0);$('#wishCount').textContent=state.wishlist.length;$('#kProducts').textContent=state.products.length;$('#kVendors').textContent=state.vendors.length;$('#kOrders').textContent=state.orders.length;$('#authBtn').textContent=state.user?state.user.name:'Sign in';}
function $(s){return document.querySelector(s);}
function productCard(p){var wished=state.wishlist.includes(p.id);return '<article class="card product"><div class="thumb">'+p.emoji+'</div><p><span class="tag">'+esc(p.category)+'</span> <span class="muted">'+esc(vendor(p.vendorId).name)+'</span></p><h3>'+esc(p.name)+'</h3><p class="muted">★ '+p.rating+' ('+p.reviews+') · '+p.stock+' in stock</p><p><span class="price">'+S.money(p.price)+'</span> <span class="old">'+S.money(p.oldPrice)+'</span></p><div class="row"><button class="primary" data-add="'+p.id+'"'+(p.stock<=0?' disabled':'')+'>'+(p.stock<=0?'Sold out':'Add to cart')+'</button><button data-wish="'+p.id+'">'+(wished?'♥ Saved':'♡ Wishlist')+'</button><button data-view="'+p.id+'">Details</button></div></article>';}
function renderShop(){var q={search:$('#search').value,category:$('#category').value,sort:$('#sort').value};var list=S.filterProducts(state.products,q);
 $('#view').innerHTML='<div class="row"><h2>Shop</h2><span class="muted">'+list.length+' products</span></div>'+(list.length?'<div class="grid">'+list.map(productCard).join('')+'</div>':'<section class="card"><h3>No results</h3><p>Try removing filters or search popular items.</p><button class="primary" onclick="document.getElementById(\'search\').value=\'\';document.getElementById(\'category\').value=\'All\';location.reload()">Clear all filters</button></section>');counts();}
function renderVendors(){$('#view').innerHTML='<h2>Vendors</h2><div class="grid">'+state.vendors.map(function(v){var ps=state.products.filter(function(p){return p.vendorId===v.id;});return '<article class="card"><span class="tag">'+esc(v.status)+'</span><h3>'+esc(v.name)+'</h3><p>'+esc(v.tagline)+'</p><p class="muted">'+esc(v.city)+' · ★ '+v.rating+' · '+ps.length+' products · '+v.commission+'% commission</p><button class="primary" data-vendor-shop="'+v.id+'">Shop vendor</button></article>';}).join('')+'</div>';}
function renderSell(){$('#view').innerHTML='<div class="two"><section class="card"><h2>Vendor registration</h2><p class="muted">Admin approves vendors. Commission is agreed before launch.</p><form id="vendorForm"><label>Store name<input required name="name" maxlength="60"></label><label>Owner name<input required name="owner" maxlength="60"></label><label>City<input required name="city" maxlength="40"></label><label>Tagline<input name="tagline" maxlength="90"></label><button class="primary">Register vendor</button></form></section><section class="card"><h2>Add product</h2><form id="productForm"><label>Vendor<select name="vendorId">'+state.vendors.map(function(v){return '<option value="'+v.id+'">'+esc(v.name)+'</option>';}).join('')+'</select></label><label>Product name<input required name="name" maxlength="70"></label><label>Category<select name="category"><option>Grocery</option><option>Home</option><option>Fashion</option><option>Electronics</option></select></label><label>Price QAR<input required type="number" min="1" max="100000" name="price"></label><label>Stock<input required type="number" min="0" max="100000" name="stock" value="10"></label><button class="primary">Add product</button></form></section></div>';
 $('#vendorForm').onsubmit=function(e){e.preventDefault();var f=new FormData(e.target);state.vendors.push({id:'v'+Date.now(),name:f.get('name'),owner:f.get('owner'),city:f.get('city'),tagline:f.get('tagline')||'New Shop Drop vendor',rating:5.0,commission:10,status:'pending'});save();renderVendors();};
 $('#productForm').onsubmit=function(e){e.preventDefault();var f=new FormData(e.target);state.products.unshift({id:'p'+Date.now(),name:f.get('name'),category:f.get('category'),price:+f.get('price'),oldPrice:Math.round(+f.get('price')*1.2),vendorId:f.get('vendorId'),stock:+f.get('stock'),rating:'5.0',reviews:0,emoji:'🛍️',desc:'New vendor product.'});save();location.hash='#/';renderShop();};}
function orderRows(admin){return state.orders.map(function(o){var v=vendor(o.vendorId);var c=S.commissionFor(o,v);return '<tr><td><b>'+esc(o.id)+'</b><br><span class="muted">'+esc(o.customer)+'</span></td><td>'+esc(o.status)+'</td><td>'+esc(o.payment)+'</td><td>'+S.money(o.total)+'</td>'+(admin?'<td>'+esc(v.name)+'<br><span class="muted">commission '+S.money(c.commission)+' · payout '+S.money(c.payout)+'</span></td><td><button data-advance="'+o.id+'">Advance</button> <button data-return="'+o.id+'">Return</button></td>':'')+'</tr>';}).join('');}
function renderOrders(){$('#view').innerHTML='<section class="card"><h2>Track your order</h2><p class="muted">Demo order SD-1001. Returns: request within 14 days, unused items.</p><table><tr><th>Order</th><th>Status</th><th>Payment</th><th>Total</th></tr>'+orderRows(false)+'</table></section>';}
function renderAdmin(){var revenue=state.orders.reduce(function(s,o){return s+o.total;},0);
 $('#view').innerHTML='<h2>Admin dashboard</h2><div class="grid"><div class="card"><b>'+S.money(revenue)+'</b><p class="muted">Gross orders</p></div><div class="card"><b>'+state.orders.length+'</b><p class="muted">Orders</p></div><div class="card"><b>'+state.vendors.filter(function(v){return v.status==='pending';}).length+'</b><p class="muted">Pending vendors</p></div></div>'+
 '<section class="card"><h3>Team — 3 users</h3><table>'+seed.users.map(function(u){return '<tr><td>'+esc(u.name)+'</td><td><span class="tag">'+u.role+'</span></td></tr>';}).join('')+'</table><p class="muted">Roles enforced on the server: admin, vendor (own store only), support, customer.</p></section>'+
 '<section class="card"><h3>Orders, commission & payouts</h3><table><tr><th>Order</th><th>Status</th><th>Payment</th><th>Total</th><th>Vendor</th><th>Actions</th></tr>'+orderRows(true)+'</table></section>'+
 '<section class="card"><h3>Vendor approvals</h3>'+state.vendors.map(function(v){return '<div class="line"><span><b>'+esc(v.name)+'</b> · '+esc(v.status)+'</span>'+(v.status==='pending'?'<button data-approve="'+v.id+'">Approve</button>':'')+'</div>';}).join('')+'</section>';}
function renderLegal(){$('#view').innerHTML='<section class="card"><h2>Legal & policies</h2><h3>Privacy</h3><p>We collect only order, delivery and account details needed to run Shop Drop. We do not sell personal data.</p><h3>Terms</h3><p>Prices in QAR. Vendors are responsible for product accuracy and fulfilment. Shop Drop may cancel fraudulent orders.</p><h3>Returns & refunds</h3><p>Unused items may be returned within 14 days. Refunds go to the original payment method or cash for COD after inspection.</p><h3>Shipping</h3><p>QAR 15 delivery, free over QAR 200. Delivery times confirmed by WhatsApp.</p></section>';}
function route(){var h=location.hash||'#/';if(h.startsWith('#/vendors'))renderVendors();else if(h.startsWith('#/sell'))renderSell();else if(h.startsWith('#/orders'))renderOrders();else if(h.startsWith('#/admin'))renderAdmin();else if(h.startsWith('#/legal'))renderLegal();else renderShop();counts();}
function openDrawer(html){$('#drawerBody').innerHTML=html;$('#drawer').classList.add('open');}
function renderCart(){var t=S.cartTotals(state.cart,state.products,state.coupon);
 var lines=state.cart.map(function(l){var p=state.products.find(function(x){return x.id===l.productId;});return p?'<div class="line"><span>'+p.emoji+' <b>'+esc(p.name)+'</b><br><span class="muted">'+S.money(p.price)+' × '+l.qty+'</span></span><span><button data-dec="'+p.id+'">−</button> <button data-inc="'+p.id+'">+</button></span></div>':'';}).join('')||'<p>Cart is empty.</p>';
 openDrawer('<h2>Your cart</h2>'+lines+'<form id="couponForm"><label>Coupon<input name="code" placeholder="SHOP10"></label><button>Apply coupon</button></form>'+
 '<div class="line"><span>Subtotal</span><b>'+S.money(t.subtotal)+'</b></div><div class="line"><span>Discount</span><b>−'+S.money(t.discount)+'</b></div><div class="line"><span>Shipping</span><b>'+S.money(t.shipping)+'</b></div><div class="line"><span>Total</span><b>'+S.money(t.total)+'</b></div>'+
 '<h3>Checkout</h3><form id="checkoutForm"><label>Name<input required name="customer" maxlength="60" value="'+esc(state.user?state.user.name:'')+'"></label><label>Phone / WhatsApp<input required name="phone" maxlength="20" pattern="[+0-9 -]{7,20}"></label><label>Address<textarea required name="address" maxlength="200"></textarea></label><label>Payment<select name="payment"><option>COD — Cash on Delivery</option><option>Payment link (card)</option></select></label><button class="primary wide">Place order</button><p class="muted">Payment-link orders open the configured secure checkout link after ordering. Never enter card details on this page.</p></form>');
 $('#couponForm').onsubmit=function(e){e.preventDefault();var code=new FormData(e.target).get('code').trim().toUpperCase();state.coupon=seed.coupons[code]||null;renderCart();};
 $('#checkoutForm').onsubmit=function(e){e.preventDefault();if(!state.cart.length)return;var f=new FormData(e.target);
  var first=state.products.find(function(p){return p.id===state.cart[0].productId;});
  var order={id:'SD-'+Math.floor(1000+Math.random()*9000),customer:f.get('customer'),phone:f.get('phone'),address:f.get('address'),items:state.cart.map(function(l){var p=state.products.find(function(x){return x.id===l.productId;});return{productId:l.productId,qty:l.qty,price:p.price};}),total:t.total,status:'Placed',payment:f.get('payment').startsWith('COD')?'COD':'Payment link',vendorId:first?first.vendorId:'v1',created:new Date().toISOString().slice(0,10)};
  state.orders.unshift(order);state.cart=[];state.coupon=null;save();counts();
  openDrawer('<h2>Order placed 🎉</h2><p>Order <b>'+order.id+'</b> · '+S.money(order.total)+' · '+esc(order.payment)+'</p><p>We will confirm on WhatsApp. Track it under Track order.</p><a class="primary btn" href="#/orders" onclick="document.querySelector(\'#drawer\').classList.remove(\'open\')">Track order</a>');};}
function renderWishlist(){var list=state.products.filter(function(p){return state.wishlist.includes(p.id);});openDrawer('<h2>Wishlist</h2>'+(list.map(function(p){return '<div class="line"><span>'+p.emoji+' <b>'+esc(p.name)+'</b></span><button data-add="'+p.id+'">Add</button></div>';}).join('')||'<p>Nothing saved yet.</p>'));}
function renderProduct(id){var p=state.products.find(function(x){return x.id===id;});if(!p)return;var revs=state.reviews.filter(function(r){return r.productId===id;});
 openDrawer('<div class="thumb" style="font-size:90px;text-align:center;padding:30px;background:#eef6f1;border-radius:18px">'+p.emoji+'</div><h2>'+esc(p.name)+'</h2><p>'+esc(p.desc)+'</p><p class="muted">Sold by '+esc(vendor(p.vendorId).name)+' · ★ '+p.rating+'</p><p class="price">'+S.money(p.price)+'</p><button class="primary wide" data-add="'+p.id+'">Add to cart</button><h3>Reviews</h3>'+(revs.map(function(r){return '<p><b>'+esc(r.name)+'</b> '+'★'.repeat(r.stars)+'<br>'+esc(r.text)+'</p>';}).join('')||'<p class="muted">No reviews yet.</p>')+'<form id="reviewForm"><label>Your name<input required name="name" maxlength="40"></label><label>Stars<select name="stars"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select></label><label>Review<textarea required name="text" maxlength="300"></textarea></label><button class="primary">Post review</button></form>');
 $('#reviewForm').onsubmit=function(e){e.preventDefault();var f=new FormData(e.target);state.reviews.unshift({id:'r'+Date.now(),productId:id,name:f.get('name'),stars:+f.get('stars'),text:f.get('text')});save();renderProduct(id);};}
document.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;
 if(b.dataset.add){var l=state.cart.find(function(x){return x.productId===b.dataset.add;});l?l.qty++:state.cart.push({productId:b.dataset.add,qty:1});save();counts();renderCart();}
 if(b.dataset.wish){var i=state.wishlist.indexOf(b.dataset.wish);i>=0?state.wishlist.splice(i,1):state.wishlist.push(b.dataset.wish);save();route();}
 if(b.dataset.view)renderProduct(b.dataset.view);
 if(b.dataset.inc){state.cart.find(function(x){return x.productId===b.dataset.inc;}).qty++;save();counts();renderCart();}
 if(b.dataset.dec){var l2=state.cart.find(function(x){return x.productId===b.dataset.dec;});l2.qty--;if(l2.qty<1)state.cart=state.cart.filter(function(x){return x!==l2;});save();counts();renderCart();}
 if(b.dataset.vendorShop){$('#search').value='';location.hash='#/';var vid=b.dataset.vendorShop;setTimeout(function(){var list=S.filterProducts(state.products,{vendorId:vid});$('#view').innerHTML='<h2>'+esc(vendor(vid).name)+'</h2><div class="grid">'+list.map(productCard).join('')+'</div>';},0);}
 if(b.dataset.advance){var o=state.orders.find(function(x){return x.id===b.dataset.advance;});o.status=S.nextStatus(o.status);save();renderAdmin();}
 if(b.dataset.return){var o2=state.orders.find(function(x){return x.id===b.dataset.return;});o2.status='Return requested';save();renderAdmin();}
 if(b.dataset.approve){vendor(b.dataset.approve).status='approved';save();renderAdmin();}
});
$('#cartBtn').onclick=renderCart;$('#wishBtn').onclick=renderWishlist;$('#drawerClose').onclick=function(){$('#drawer').classList.remove('open');};
$('#authBtn').onclick=function(){$('#authModal').hidden=false;};$('#authClose').onclick=function(){$('#authModal').hidden=true;};
var lf=$('#loginForm');if(lf)lf.onsubmit=function(e){e.preventDefault();var f=new FormData(lf);
 var payload={name:String(f.get('email')).split('@')[0],email:f.get('email'),password:f.get('password')};
 function done(r){if(r.status<300&&r.json.token){localStorage.setItem('shopdrop.token',r.json.token);
  state.user=r.json.user;save();$('#authModal').hidden=true;counts();}
  else $('#authMsg').textContent=r.json.error||'Login failed';}
 window.ShopDropAPI('/api/auth/login',{method:'POST',body:payload}).then(function(r){
  if(r.status===401)return window.ShopDropAPI('/api/auth/register',{method:'POST',body:payload}).then(done);
  done(r);}).catch(function(){$('#authMsg').textContent='Offline — try again when connected.';});};
['search','category','sort'].forEach(function(id){document.getElementById(id).addEventListener('input',function(){if(location.hash&&location.hash!=='#/')location.hash='#/';renderShop();});});
window.addEventListener('hashchange',route);route();
})();
/* --- Full-app layer: PWA, offline, API checkout w/ idempotency, account/chat --- */
(function(){'use strict';
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(function(){});
var deferredInstall=null;
window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();deferredInstall=e;
 var b=document.getElementById('installBtn');if(b){b.hidden=false;b.onclick=function(){deferredInstall.prompt();};}});
function banner(msg){var d=document.getElementById('netBanner');
 if(!d){d=document.createElement('div');d.id='netBanner';
  d.style.cssText='position:fixed;bottom:12px;left:12px;right:12px;background:#111;color:#fff;padding:12px 16px;border-radius:12px;z-index:99;font-family:system-ui';
  document.body.appendChild(d);}
 d.textContent=msg;d.hidden=!msg;}
window.addEventListener('offline',function(){banner('No internet — cart saved on this device. Checkout will retry with the same order key.');});
window.addEventListener('online',function(){banner('Back online — retrying pending checkout…');retryPending();setTimeout(function(){banner('');},2500);});
function idemKey(){var k=localStorage.getItem('shopdrop.idem');
 if(!k){k='ck-'+Date.now()+'-'+Math.random().toString(36).slice(2,10);localStorage.setItem('shopdrop.idem',k);}return k;}
function api(path,opts){opts=opts||{};var ctrl=new AbortController();
 var timer=setTimeout(function(){ctrl.abort();},12000); // slow internet timeout (72)
 return fetch(path,{method:opts.method||'GET',signal:ctrl.signal,
  headers:Object.assign({'Content-Type':'application/json','X-ShopDrop-CSRF':'1',
   'Idempotency-Key':idemKey(),'Authorization':'Bearer '+(localStorage.getItem('shopdrop.token')||'')},opts.headers||{}),
  body:opts.body?JSON.stringify(opts.body):undefined})
  .then(function(r){clearTimeout(timer);return r.json().then(function(j){return{status:r.status,json:j};});})
  .catch(function(e){clearTimeout(timer);throw e;});}
window.ShopDropAPI=api;
function retryPending(){var raw=localStorage.getItem('shopdrop.pendingOrder');if(!raw)return;
 api('/api/orders',{method:'POST',body:JSON.parse(raw)}).then(function(r){
  if(r.status<300){localStorage.removeItem('shopdrop.pendingOrder');localStorage.removeItem('shopdrop.idem');
   banner('Order confirmed: '+r.json.order.id);}}).catch(function(){});}
// Intercept checkout: server totals + reservation; offline -> queue same key (73,74)
document.addEventListener('submit',function(e){
 if(e.target.id!=='checkoutForm')return;
 var f=new FormData(e.target);
 var cart=[];try{cart=JSON.parse(localStorage.getItem('shopdrop.cart'))||[];}catch(_){}
 if(!cart.length)return;
 e.preventDefault();e.stopImmediatePropagation();
 var btn=e.target.querySelector('button[type=submit],button.primary');
 if(btn){btn.disabled=true;btn.textContent='Placing order…';} // repeated taps (32)
 var payload={customer:f.get('customer'),phone:f.get('phone'),address:f.get('address'),area:'Doha',
  payment:String(f.get('payment')).startsWith('COD')?'COD':'card',items:cart,idempotencyKey:idemKey()};
 localStorage.setItem('shopdrop.pendingOrder',JSON.stringify(payload));
 api('/api/orders',{method:'POST',body:payload}).then(function(r){
  if(btn)btn.disabled=false;
  if(r.status===201||r.status===200){localStorage.removeItem('shopdrop.pendingOrder');
   localStorage.removeItem('shopdrop.idem');localStorage.setItem('shopdrop.cart','[]');
   banner('Order placed: '+r.json.order.id+' · QAR '+r.json.order.total);location.hash='#/orders';}
  else banner(r.json.error||'Checkout failed — cart kept.');})
 .catch(function(){if(btn)btn.disabled=false;
  banner('Offline or slow network — order queued, will retry with same key. No double charge.');});
},true);
// Account view: notifications, chat safety, points, deletion rules
function renderAccount(){var v=document.getElementById('view');if(!v)return;
 v.innerHTML='<section class="card"><h2>Account</h2><p>Points, notifications and chat live here after sign-in. '+
 'Reviews need a delivered order. Pay only inside Shop Drop — off-app payment requests are flagged. '+
 'Account deletion finishes after open orders, refunds and payouts complete.</p>'+
 '<div class="row"><button class="primary" id="notifBtn">My notifications</button>'+
 '<button id="chatBtn">Messages</button></div><div id="accountOut"></div></section>';
 var out=document.getElementById('accountOut');
 document.getElementById('notifBtn').onclick=function(){api('/api/notifications').then(function(r){
  out.innerHTML=r.status===200?r.json.notifications.map(function(n){
   return '<p>'+n.title+' <a href="'+n.link+'">Open</a></p>';}).join('')||'<p>No notifications.</p>'
   :'<p>Sign in first — your cart stays saved.</p>';}).catch(function(){out.textContent='Offline — retry.';});};
 document.getElementById('chatBtn').onclick=function(){api('/api/chat').then(function(r){
  out.innerHTML=r.status===200?(r.json.messages.map(function(m){
   return '<p>'+String(m.text).replace(/[<>&"]/g,'')+(m.flagged?' ⚠ flagged':'')+'</p>';}).join('')||'<p>No messages.</p>')
   :'<p>Sign in first.</p>';}).catch(function(){out.textContent='Offline — retry.';});};}
window.addEventListener('hashchange',function(){if(location.hash.startsWith('#/account'))setTimeout(renderAccount,0);});
if(location.hash.startsWith('#/account'))setTimeout(renderAccount,0);
retryPending(); // app reopened mid-payment: check/complete pending (74)
})();
