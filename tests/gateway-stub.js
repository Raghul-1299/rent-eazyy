// Test-only provider adapter. Never imported by the application or used on Render.
const orig=globalThis.fetch;
const orders=new Map();let n=0;
globalThis.fetch=async(url,options={})=>{
 if(!String(url).startsWith('https://api.razorpay.com/v1/'))return orig(url,options);
 const p=new URL(url).pathname;
 if(p==='/v1/orders'){const b=JSON.parse(options.body);const order={id:'order_stub'+(++n),amount:b.amount,currency:b.currency};orders.set(order.id,order);return Response.json(order);}
 if(p.startsWith('/v1/payments/pay_')){const id=p.split('/').pop(),match=id.match(/^pay_(good|badamount|uncaptured|wrongorder)(\d+)$/);if(!match)return Response.json({}, {status:404});const [,kind,num]=match;const o=orders.get('order_stub'+num);if(!o)return Response.json({}, {status:404});return Response.json({id,order_id:kind==='wrongorder'?'order_other':o.id,amount:o.amount+(kind==='badamount'?1:0),currency:'INR',status:kind==='uncaptured'?'authorized':'captured',captured:kind!=='uncaptured'});}
 return Response.json({}, {status:404});
};
