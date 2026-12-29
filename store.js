(function(root){'use strict';
var currency='INR';
function money(n){return (currency==='INR'?'₹':'QAR ')+Number(n||0).toLocaleString(currency==='INR'?'en-IN':'en',{minimumFractionDigits:2,maximumFractionDigits:2});}
function setCurrency(c){currency=c;}
function cartTotals(cart,products,coupon){
 var subtotal=0,items=0; (cart||[]).forEach(function(l){var p=products.find(function(x){return x.id===l.productId;}); if(p){subtotal+=p.price*l.qty;items+=l.qty;}});
 var discount=0,shipping=items?(currency==='INR'?49:15):0;
 if(coupon&&subtotal>=coupon.min){discount=Math.round(subtotal*coupon.pct)/100; if(coupon.freeShip)shipping=0;}
 if(subtotal>=(currency==='INR'?999:200))shipping=0;
 return{subtotal:subtotal,discount:discount,shipping:shipping,total:Math.max(0,subtotal-discount+shipping),items:items};
}
function commissionFor(order,vendor){var gross=(order.items||[]).reduce(function(s,i){return s+i.price*i.qty;},0);var rate=vendor?vendor.commission:10;return{gross:gross,rate:rate,commission:Math.round(gross*rate)/100,payout:gross-Math.round(gross*rate)/100};}
function filterProducts(products,q){q=q||{};return products.filter(function(p){
 if(q.search&&!(p.name+' '+p.category).toLowerCase().includes(q.search.toLowerCase()))return false;
 if(q.category&&q.category!=='All'&&p.category!==q.category)return false;
 if(q.vendorId&&p.vendorId!==q.vendorId)return false;
 if(q.maxPrice&&p.price>q.maxPrice)return false;
 return true;}).sort(function(a,b){if(q.sort==='low')return a.price-b.price;if(q.sort==='high')return b.price-a.price;if(q.sort==='rating')return b.rating-a.rating;return 0;});}
function nextStatus(s){var flow=['Placed','Confirmed','Packed','Shipped','Delivered'];var i=flow.indexOf(s);return i>=0&&i<flow.length-1?flow[i+1]:s;}
var api={money:money,setCurrency:setCurrency,cartTotals:cartTotals,commissionFor:commissionFor,filterProducts:filterProducts,nextStatus:nextStatus};
if(typeof module!=='undefined')module.exports=api; root.ShopDrop=api;
})(typeof window!=='undefined'?window:globalThis);
