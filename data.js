(function(root){'use strict';
var vendors=[
{id:'v1',name:'Doha Daily Goods',owner:'Vendor One',city:'Doha',rating:4.8,commission:10,status:'approved',tagline:'Everyday essentials, delivered fast.'},
{id:'v2',name:'Pearl Fashion House',owner:'Vendor Two',city:'Lusail',rating:4.7,commission:12,status:'approved',tagline:'Modest fashion and accessories.'},
{id:'v3',name:'Souq Electronics',owner:'Vendor Three',city:'Al Wakrah',rating:4.6,commission:8,status:'approved',tagline:'Phones, audio and smart home.'}];
var names=[['Organic Dates 1kg','Grocery',49,'v1'],['Arabic Coffee 500g','Grocery',38,'v1'],['Saffron Rice Kit','Grocery',72,'v1'],['Olive Oil 750ml','Grocery',44,'v1'],['Honey Jar 350g','Grocery',55,'v1'],['Prayer Mat Premium','Home',89,'v1'],['Ceramic Dinner Set','Home',149,'v1'],['LED Lantern','Home',64,'v1'],['Cotton Bath Towels','Home',59,'v1'],['Storage Boxes 4pk','Home',79,'v1'],
['Abaya Classic Black','Fashion',199,'v2'],['Linen Shirt','Fashion',119,'v2'],['Summer Dress','Fashion',159,'v2'],['Leather Wallet','Fashion',99,'v2'],['Sunglasses','Fashion',129,'v2'],['Running Shoes','Fashion',249,'v2'],['Canvas Tote Bag','Fashion',69,'v2'],['Silk Scarf','Fashion',89,'v2'],['Denim Jacket','Fashion',179,'v2'],['Kids Hoodie','Fashion',79,'v2'],
['Wireless Earbuds','Electronics',149,'v3'],['Bluetooth Speaker','Electronics',199,'v3'],['Smart Watch','Electronics',299,'v3'],['USB-C Fast Charger','Electronics',59,'v3'],['Power Bank 20000','Electronics',119,'v3'],['Mechanical Keyboard','Electronics',229,'v3'],['Wireless Mouse','Electronics',89,'v3'],['Phone Stand','Electronics',39,'v3'],['HDMI Cable 2m','Electronics',29,'v3'],['Smart Bulb 2pk','Electronics',79,'v3']];
var products=names.map(function(n,i){return{id:'p'+(i+1),name:n[0],category:n[1],price:n[2],oldPrice:Math.round(n[2]*1.25),vendorId:n[3],stock:8+(i%17),rating:(4.2+(i%7)/10).toFixed(1),reviews:12+i*3,emoji:['🌴','☕','🍚','🫒','🍯','🧎','🍽️','🏮','🛁','📦','👗','👕','👒','👛','🕶️','👟','👜','🧣','🧥','🧒','🎧','🔊','⌚','🔌','🔋','⌨️','🖱️','📱','🔗','💡'][i],desc:n[0]+' — quality checked, ready for same-week delivery in Qatar.'};});
var coupons={SHOP10:{code:'SHOP10',pct:10,min:100,expiresAt:Date.parse('2027-12-31')},FIRST15:{code:'FIRST15',pct:15,min:200,expiresAt:Date.parse('2027-12-31')},FREESHIP:{code:'FREESHIP',pct:0,min:0,freeShip:true,expiresAt:Date.parse('2027-12-31')}};
var seed={vendors:vendors,products:products,coupons:coupons,
users:[{id:'u-admin',name:'Admin (Owner)',role:'admin'},{id:'u-vendor',name:'Vendor Manager',role:'vendor'},{id:'u-support',name:'Support',role:'support'}],
orders:[{id:'SD-1001',customer:'Demo Customer',items:[{productId:'p1',qty:2,price:49}],total:113,status:'Shipped',payment:'COD',vendorId:'v1',created:'2026-12-28'}],
reviews:[{id:'r1',productId:'p1',name:'Aisha',stars:5,text:'Fresh and fast delivery.'},{id:'r2',productId:'p21',name:'Omar',stars:4,text:'Great sound for the price.'}]};
if(typeof module!=='undefined')module.exports=seed; root.SHOPDROP_SEED=seed;
})(typeof window!=='undefined'?window:globalThis);
