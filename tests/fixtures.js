'use strict';
/* Test-only fixtures (NOT app seed data — the real marketplace starts empty).
   Injected via srv._setDb({meta:{realApp:true},...}) in tests only. */
const vendors=[
{id:'v1',name:'Fixture Goods',owner:'Vendor One',city:'Doha',rating:4.8,commission:10,status:'approved',tagline:'Fixture'},
{id:'v2',name:'Fixture Fashion',owner:'Vendor Two',city:'Lusail',rating:4.7,commission:12,status:'approved',tagline:'Fixture'},
{id:'v3',name:'Fixture Electronics',owner:'Vendor Three',city:'Al Wakrah',rating:4.6,commission:8,status:'approved',tagline:'Fixture'}];
const names=[['Organic Dates 1kg','Grocery',49,'v1'],['Arabic Coffee 500g','Grocery',38,'v1'],
['Fixture Tea','Grocery',25,'v1'],['Fixture Lamp','Home',65,'v1']];
/* pad to p23 for free-shipping fixture */
for(let i=5;i<=30;i++)names.push(['Fixture Item '+i,i%2?'Home':'Grocery',20+i,'v'+(1+i%3)]);
names[6]=['Fixture Big Item','Home',149,'v1']; // p7 over coupon min
names[20]=['Wireless Earbuds','Electronics',149,'v3']; // p21
names[22]=['Smart Watch','Electronics',299,'v3'];     // p23
const products=names.map((n,i)=>({id:'p'+(i+1),name:n[0],category:n[1],price:n[2],
 oldPrice:Math.round(n[2]*1.25),vendorId:n[3],stock:20,rating:'4.5',reviews:10,emoji:'🛍️',desc:n[0]}));
module.exports={vendors,products,
 coupons:{SHOP10:{code:'SHOP10',pct:10,min:100,expiresAt:Date.parse('2027-12-31')}},
 orders:[{id:'SD-1001',customer:'Fixture Customer',items:[{productId:'p1',qty:2,price:49,priceMinor:4900,vendorId:'v1'}],
  total:113,totalMinor:11300,status:'Shipped',payment:'COD',paymentStatus:'cod',vendorId:'v1',vendorIds:['v1'],created:'2026-12-28',version:1}],
 reviews:[]};
