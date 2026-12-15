import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {scryptSync} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const dir=mkdtempSync(path.join(os.tmpdir(),'rent-edunga-')); let server,url,customer,admin,other,order,originalStock;
before(async()=>{const legacy=new DatabaseSync(path.join(dir,'test.sqlite'));legacy.exec("CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT UNIQUE NOT NULL,name TEXT NOT NULL,password TEXT NOT NULL,role TEXT NOT NULL DEFAULT 'customer',mobile TEXT,blocked INTEGER NOT NULL DEFAULT 0)");const salt='migration-test';legacy.prepare('INSERT INTO users(email,name,password) VALUES(?,?,?)').run('legacy221@example.test','Existing Customer',salt+':'+scryptSync('LegacyTest123!',salt,64).toString('hex'));legacy.close();server=spawn(process.execPath,['server/index.js','--offline'],{env:{...process.env,DATABASE_URL:'',PORT:'0',HOST:'127.0.0.1',PUBLIC_DEMO:'0',PAYMENT_PROVIDER:'mock',DB_PATH:path.join(dir,'test.sqlite')}});url=await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Server startup timed out')),8000);server.stdout.on('data',b=>{const m=String(b).match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(timeout);resolve(m[0]);}});server.on('exit',c=>{clearTimeout(timeout);reject(Error('Server exited '+c));});server.stderr.on('data',b=>process.stderr.write(b));});});
after(async()=>{if(server&&!server.killed){server.kill();await new Promise(resolve=>server.once('exit',resolve));}rmSync(dir,{recursive:true,force:true});});
async function req(p,{method='GET',data,cookie,origin}={}){const r=await fetch(url+'/api'+p,{method,headers:{...(method==='GET'?{}:{'content-type':'application/json'}),...(cookie?{cookie}:{}),...(origin?{origin}:{})},...(method==='GET'?{}:{body:JSON.stringify(data||{})})});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};}
const rawPost=(p,data,cookie)=>req(p,{method:'POST',data,cookie});
const post=async(p,data,cookie)=>{if(p!=='/orders')return rawPost(p,data,cookie);const c=await rawPost('/payments/create-order',data,cookie);return c.status===201?rawPost('/payments/verify',{attemptId:c.body.attemptId,outcome:'success'},cookie):c;};
const checkout=(items,extras={})=>({items,pin:'600001',address:'123 Demo Street, Chennai',location:{lat:13.08,lon:80.24},demoKyc:true,demoPayment:true,...extras});
async function createStockedModel(p){assert.equal((await rawPost('/admin/products',{...p,stock:0},admin)).status,200);for(let n=0;n<p.stock;n++)assert.equal((await rawPost('/admin/assets',{id:p.id+'-asset-'+n,serial:p.id+'-serial-'+n,productId:p.id,cost:1000,mode:'new',ready:true},admin)).status,201);}
test('catalog and serviceability',async()=>{const r=await req('/products');assert.equal(r.status,200);assert.equal(r.body.length,16);let sofa=r.body.find(p=>p.id==='voltas-123inv');originalStock=sofa.stock;assert.ok(r.body.every(p=>['AC','Water purifiers'].includes(p.category)&&p.brand&&p.option&&p.source));assert.deepEqual(sofa.plans.map(x=>x.rate),[1249,1099,999]);assert.equal((await req('/serviceability?pin=600001')).body.serviceable,true);assert.equal((await req('/serviceability?pin=110001')).body.serviceable,false);});
test('register, login, duplicate account, session and roles',async()=>{let r=await post('/register',{name:'Test Customer',firstName:'Test',lastName:'Tester',contactPhone:'9000000000',email:'test@example.test',password:'TestPass123!'});assert.equal(r.status,200);customer=r.cookie;assert.ok(customer);assert.equal((await req('/me',{cookie:customer})).body.user.role,'customer');assert.equal((await post('/register',{name:'Other',firstName:'Other',lastName:'Tester',contactPhone:'9000000000',email:'test@example.test',password:'TestPass123!'})).status,409);assert.equal((await post('/login',{email:'test@example.test',password:'WrongPass!'})).status,401);r=await post('/login',{email:'admin@rentedunga.demo',password:'AdminDemo123!'});assert.equal(r.status,200);admin=r.cookie;assert.equal(r.body.user.role,'admin');other=(await post('/register',{name:'Other Test',firstName:'Other',lastName:'Tester',contactPhone:'9000000000',email:'other@example.test',password:'OtherPass123!'})).cookie;assert.equal((await req('/admin/products',{cookie:customer})).status,403);assert.equal((await req('/orders')).status,401);});
test('checkout rejects invalid PIN, missing verification, and out-of-stock with rollback',async()=>{assert.equal((await post('/orders',checkout([{id:'voltas-123inv',months:12,qty:1}],{pin:'110001'}),customer)).status,400);assert.equal((await post('/orders',checkout([{id:'voltas-123inv',months:12,qty:1}],{demoKyc:false}),customer)).status,400);assert.equal((await post('/orders',checkout([{id:'voltas-123inv',months:12,qty:1},{id:'daikin-ftkm35',months:12,qty:5}]),customer)).status,409);assert.equal((await req('/products')).body.find(p=>p.id==='voltas-123inv').stock,originalStock);});
test('server pricing and reservation ignore client price; customer isolation',async()=>{const r=await post('/orders',checkout([{id:'voltas-123inv',months:6,qty:2,rate:1}]),customer);assert.equal(r.status,201);assert.equal(r.body.monthly,2198);assert.equal(r.body.due,4396);order=r.body.id;assert.equal((await req('/products')).body.find(p=>p.id==='voltas-123inv').stock,originalStock-2);assert.equal((await req('/orders',{cookie:other})).body.length,0);assert.equal((await post('/orders/'+order+'/cancel',{},other)).status,404);assert.equal((await post('/orders/'+order+'/status',{status:'Dispatched'},customer)).status,403);});
test('admin dispatch, activate; demo payment and support; return closes and restores stock',async()=>{assert.equal((await post('/orders/'+order+'/status',{status:'Active'},admin)).status,409);assert.equal((await post('/orders/'+order+'/status',{status:'Dispatched'},admin)).status,200);assert.equal((await post('/orders/'+order+'/status',{status:'Active'},admin)).status,200);assert.equal((await post('/orders/'+order+'/pay',{demoPayment:true},customer)).status,200);assert.equal((await req('/orders',{cookie:customer})).body[0].bills,2);assert.equal((await post('/tickets',{orderId:order,kind:'Maintenance',message:'Demo repair'},customer)).status,201);const ticket=(await req('/tickets',{cookie:admin})).body[0];assert.equal((await post('/admin/tickets/'+ticket.id,{status:'Resolved'},admin)).status,200);assert.equal((await post('/tickets',{orderId:order,kind:'Return',message:'Demo return'},customer)).status,201);assert.equal((await post('/orders/'+order+'/status',{status:'Closed'},admin)).status,200);assert.equal((await post('/orders/'+order+'/status',{status:'Closed'},admin)).status,409);assert.equal((await req('/products')).body.find(p=>p.id==='voltas-123inv').stock,originalStock);});
test('cancel and stock restored exactly once; inventory edit and hidden product',async()=>{const r=await post('/orders',checkout([{id:'voltas-123inv',months:12,qty:1}]),customer);assert.equal(r.status,201);assert.equal((await post('/orders/'+r.body.id+'/cancel',{},customer)).status,200);assert.equal((await post('/orders/'+r.body.id+'/cancel',{},customer)).status,409);assert.equal((await req('/products')).body.find(p=>p.id==='voltas-123inv').stock,originalStock);const p={id:'test-item',name:'Demo Product',category:'AC',brand:'Demo Brand',option:'1 ton',model:'Test Model',spec:'Demo split AC',source:'',base:300,stock:2,description:'Test product',room:'Home',active:true};await createStockedModel(p);assert.ok((await req('/products')).body.some(x=>x.id===p.id));assert.equal((await post('/admin/products',{...p,active:false},admin)).status,200);assert.ok(!(await req('/products')).body.some(x=>x.id===p.id));});
test('verified rental reviews, validation, moderation and public privacy',async()=>{const r=await post('/orders',checkout([{id:'voltas-123inv',months:12,qty:1}]),customer);const id=r.body.id;const b={orderId:id,productId:'voltas-123inv',rating:4,message:'Demo review of cooling performance.'};assert.equal((await post('/reviews',b,customer)).status,201);assert.equal((await post('/orders/'+id+'/status',{status:'Dispatched'},admin)).status,200);assert.equal((await post('/orders/'+id+'/status',{status:'Active'},admin)).status,200);assert.equal((await post('/reviews',b,other)).status,404);assert.equal((await post('/reviews',{...b,productId:'daikin-ftkm35'},customer)).status,400);assert.equal((await post('/reviews',{...b,rating:6},customer)).status,400);assert.equal((await post('/reviews',b,customer)).status,409);assert.equal((await req('/reviews')).body.length,0);assert.equal((await req('/my-reviews',{cookie:other})).body.length,0);const review=(await req('/my-reviews',{cookie:customer})).body[0];assert.equal(review.status,'Pending');assert.equal((await req('/admin/reviews',{cookie:customer})).status,403);assert.equal((await post('/admin/reviews/'+review.id,{status:'Published'},customer)).status,403);assert.equal((await post('/admin/reviews/'+review.id,{status:'Published'},admin)).status,200);const pub=(await req('/reviews')).body[0];assert.equal(pub.rating,4);assert.equal(pub.user_id,undefined);assert.equal(pub.order_id,undefined);assert.equal((await post('/admin/reviews/'+review.id,{status:'Hidden'},admin)).status,200);assert.equal((await req('/reviews')).body.length,0);});
test('private feedback validation, rate limit and admin acknowledgement',async()=>{const b={kind:'Website',rating:5,message:'Please improve search options.'};assert.equal((await post('/feedback',b)).status,401);assert.equal((await post('/feedback',{...b,rating:0},customer)).status,400);assert.equal((await post('/feedback',b,customer)).status,201);assert.equal((await post('/feedback',b,customer)).status,429);assert.equal((await req('/admin/feedback',{cookie:other})).status,403);const r=(await req('/admin/feedback',{cookie:admin})).body[0];assert.equal(r.status,'New');assert.equal((await post('/admin/feedback/'+r.id,{status:'Read'},admin)).status,200);assert.equal((await req('/admin/feedback',{cookie:admin})).body[0].status,'Read');});
test('cross-origin rejection and logout',async()=>{assert.equal((await req('/logout',{method:'POST',cookie:customer,origin:'https://evil.example'})).status,403);assert.equal((await post('/logout',{},customer)).status,200);assert.equal((await req('/me',{cookie:customer})).body.user,null);});

test('V6 mock payment ledger: failure, cancellation, forged order, ownership and replay',async()=>{
 customer=(await rawPost('/login',{email:'test@example.test',password:'TestPass123!'})).cookie;
 const data=checkout([{id:'voltas-123inv',months:12,qty:1,rate:1}]);
 const before=(await req('/products')).body.find(p=>p.id==='voltas-123inv').stock;
 const n=(await req('/orders',{cookie:customer})).body.length;
 assert.equal((await rawPost('/orders',{...data,paymentRef:'forged'},customer)).status,409);
 for(const outcome of ['failure','cancel']){const c=await rawPost('/payments/create-order',data,customer);assert.equal(c.status,201);assert.equal(c.body.amount,1998);assert.equal((await rawPost('/payments/verify',{attemptId:c.body.attemptId,outcome},customer)).body.status,outcome==='failure'?'Failed':'Cancelled');assert.equal((await rawPost('/payments/verify',{attemptId:c.body.attemptId,outcome:'success'},customer)).status,409);}
 assert.equal((await req('/orders',{cookie:customer})).body.length,n);assert.equal((await req('/products')).body.find(p=>p.id==='voltas-123inv').stock,before);
 const c=await rawPost('/payments/create-order',data,customer);const b={attemptId:c.body.attemptId,outcome:'success'};
 assert.equal((await rawPost('/payments/verify',b,other)).status,404);
 const r=await rawPost('/payments/verify',b,customer);assert.equal(r.status,201);assert.equal(r.body.status,'Succeeded');assert.equal((await rawPost('/payments/verify',b,customer)).body.id,r.body.id);
 assert.equal((await req('/products')).body.find(p=>p.id==='voltas-123inv').stock,before-1);
 assert.equal((await req('/admin/payments',{cookie:customer})).status,403);assert.ok((await req('/admin/payments',{cookie:admin})).body.some(x=>x.order_id===r.body.id));
});
test('admin coverage changes and maintenance restrictions',async()=>{
 assert.equal((await rawPost('/admin/settings',{servicePins:'600043,110001'},admin)).status,400);
 assert.equal((await rawPost('/admin/settings',{servicePins:'600043,600043'},customer)).status,403);
 assert.equal((await rawPost('/admin/settings',{servicePins:'600043,600043'},admin)).status,200);
 assert.equal((await req('/settings')).body.servicePins,undefined);assert.equal((await req('/serviceability?pin=600043')).body.pins,undefined);assert.equal((await req('/admin/settings',{cookie:admin})).body.service_pins,'600043');assert.equal((await req('/serviceability?pin=600001')).body.serviceable,false);
 assert.equal((await rawPost('/payments/create-order',checkout([{id:'voltas-123inv',months:12,qty:1}]),customer)).status,400);
 assert.equal((await rawPost('/admin/settings',{maintenance:true,servicePins:'600001'},admin)).status,200);
 assert.equal((await req('/products')).status,503);assert.equal((await req('/settings')).body.maintenance,true);assert.equal((await req('/admin/products',{cookie:admin})).status,200);
 assert.equal((await rawPost('/admin/settings',{maintenance:false},admin)).status,200);assert.equal((await req('/products')).status,200);
});

test('V7 image files served locally and private service list',async()=>{
 const r=await req('/products');assert.ok(r.body.every(p=>p.image&&p.image.endsWith('.webp')));
 for(const name of ['hero-ac','hero-water','photo-ac','photo-water']){const im=await fetch(url+'/images/'+name+'.webp');assert.equal(im.status,200);assert.equal(im.headers.get('content-type'),'image/webp');assert.ok((await im.arrayBuffer()).byteLength>10000);}
 assert.equal((await req('/settings')).body.servicePins,undefined);assert.equal((await req('/serviceability?pin=600001')).body.pins,undefined);
});
test('V7 local mobile registration, password login and one-time OTP verification',async()=>{
 const mobile='0000000042',password='DemoPhone123!';
 assert.equal((await rawPost('/register',{mobile,password,name:'Demo Mobile'})).status,200);
 assert.equal((await rawPost('/register',{mobile,password,name:'Duplicate'})).status,409);
 assert.equal((await rawPost('/login',{mobile,password})).body.user.mobile,mobile);
 const c=await rawPost('/otp/request',{mobile});assert.equal(c.status,200);assert.match(c.body.demoCode,/^\d{6}$/);
 const wrong=c.body.demoCode==='000000'?'111111':'000000';assert.equal((await rawPost('/otp/verify',{challengeId:c.body.challengeId,code:wrong})).status,400);
 const v=await rawPost('/otp/verify',{challengeId:c.body.challengeId,code:c.body.demoCode});assert.equal(v.status,200);assert.equal((await req('/me',{cookie:v.cookie})).body.user.mobile,mobile);
 assert.equal((await rawPost('/otp/verify',{challengeId:c.body.challengeId,code:c.body.demoCode})).status,400);
 assert.equal((await rawPost('/otp/request',{mobile:'9876543210'})).status,400);
});
test('V7 admin assigns location and only order owner sees it',async()=>{
 const o=(await req('/orders',{cookie:customer})).body.find(x=>x.status==='Confirmed');assert.ok(o);
 const path='/admin/orders/'+o.id+'/location',b={lat:13.08,lon:80.24,label:'Demo handoff'};
 assert.equal((await rawPost(path,b,customer)).status,403);
 assert.equal((await rawPost(path,{...b,lat:99},admin)).status,400);
 assert.equal((await rawPost(path,b,admin)).status,200);
 const own=(await req('/orders',{cookie:customer})).body.find(x=>x.id===o.id);assert.equal(own.location_label,b.label);assert.equal(own.location_lat,b.lat);
 assert.equal((await req('/orders',{cookie:other})).body.some(x=>x.id===o.id),false);
 assert.equal((await rawPost('/orders/'+o.id+'/status',{status:'Dispatched'},admin)).status,200);
 assert.equal((await req('/orders',{cookie:customer})).body.find(x=>x.id===o.id).status,'Dispatched');
});

test('V9 quote, coupon, install, last unit race, paused inventory and email privacy',async()=>{
 const p={id:'v9-last-unit',name:'Demo last unit',category:'AC',brand:'Demo Brand',option:'1 ton',model:'Last',spec:'Demo split',base:1000,stock:1,description:'Demo inventory',room:'Home',active:true,featured:'Recommended',install_assisted:1499,install_own:499};
 assert.equal((await rawPost('/admin/products',p,customer)).status,403);
 await createStockedModel(p);
 const b=checkout([{id:p.id,months:12,qty:1,install:'assisted',fee:0}],{coupon:'WELCOME10',discount:9999});
 const quote=await rawPost('/quote',b,customer);assert.equal(quote.body.due,3399);assert.equal(quote.body.discount,100);assert.equal(quote.body.installation,1499);
 assert.equal((await rawPost('/quote',{...b,coupon:'INVALID'},customer)).status,400);
 assert.equal((await rawPost('/admin/coupons',{code:'DEMO20',percent:20,cap:150},customer)).status,403);
 assert.equal((await rawPost('/admin/coupons',{code:'DEMO20',percent:20,cap:150},admin)).status,200);
 assert.equal((await rawPost('/quote',{...b,coupon:'DEMO20'},customer)).body.discount,150);
 const a=await rawPost('/payments/create-order',b,customer),c=await rawPost('/payments/create-order',b,other);assert.equal(a.body.amount,3399);assert.equal(c.status,201);
 const results=await Promise.all([rawPost('/payments/verify',{attemptId:a.body.attemptId,outcome:'success'},customer),rawPost('/payments/verify',{attemptId:c.body.attemptId,outcome:'success'},other)]);
 assert.deepEqual(results.map(x=>x.status).sort(),[201,409]);const winner=results[0].status===201?customer:other,loser=winner===customer?other:customer,success=results.find(x=>x.status===201);const id=success.body.id;
 assert.equal(success.body.due,3399);assert.equal((await req('/products')).body.find(x=>x.id===p.id).stock,0);
 assert.equal((await req('/emails',{cookie:winner})).body.filter(x=>x.order_id===id).length,1);assert.equal((await req('/emails',{cookie:loser})).body.filter(x=>x.order_id===id).length,0);
 assert.equal((await req('/emails',{cookie:admin})).body.filter(x=>x.order_id===id).length,1);
 assert.equal((await rawPost('/orders/'+id+'/cancel',{},winner)).status,200);
 assert.equal((await req('/products')).body.find(x=>x.id===p.id).stock,1);
 assert.equal((await rawPost('/admin/products',{...p,paused:true},admin)).status,200);assert.equal((await req('/products')).body.find(x=>x.id===p.id).paused,1);assert.equal((await rawPost('/quote',b,customer)).status,409);
});
test('V9 email OTP local one-time use and admin denial',async()=>{
 const a=await rawPost('/otp/request',{email:'test@example.test'});assert.equal(a.status,200);
 const b={challengeId:a.body.challengeId,code:a.body.demoCode};assert.equal((await rawPost('/otp/verify',b)).body.user.email,'test@example.test');assert.equal((await rawPost('/otp/verify',b)).status,400);
 const c=await rawPost('/otp/request',{email:'admin@rentedunga.demo'});assert.equal((await rawPost('/otp/verify',{challengeId:c.body.challengeId,code:c.body.demoCode})).status,401);
});

test('V10 delivery gate validates coverage, stock and quote without creating a payment',async()=>{
  await rawPost('/admin/settings',{maintenance:false,servicePins:'600001,600008'},admin);
  const data=checkout([{id:'daikin-ftkm35',months:12,qty:1}]);
  const before=(await req('/admin/payments',{cookie:admin})).body.length;
  assert.equal((await rawPost('/checkout/validate',{...data,pin:'110001'},customer)).status,400);
  assert.equal((await rawPost('/checkout/validate',data)).status,401);
  const result=await rawPost('/checkout/validate',data,customer);assert.equal(result.status,200);assert.equal(result.body.pin,'600001');assert.ok(result.body.due>0);
  assert.equal((await req('/admin/payments',{cookie:admin})).body.length,before);
});
test('V10 agent assignment, restricted data and transitions, admin and customer status sync',async()=>{
  const agent=(await rawPost('/login',{email:'agent@renteazyy.demo',password:'AgentDemo123!'})).cookie;assert.ok(agent);
  const list=await req('/api/nope',{cookie:agent});assert.equal(list.status,403);
  assert.equal((await req('/admin/products',{cookie:agent})).status,403);
  assert.equal((await req('/orders',{cookie:agent})).status,403);
  assert.equal((await req('/agent/jobs',{cookie:customer})).status,403);
  assert.equal((await req('/agent/jobs',{cookie:agent})).body.length,0);
  const r=await post('/orders',checkout([{id:'daikin-ftkm35',months:12,qty:1}]),customer);assert.equal(r.status,201);const id=r.body.id;
  assert.equal((await rawPost('/agent/jobs/'+id,{status:'Dispatched'},agent)).status,404);
  const agents=(await req('/admin/agents',{cookie:admin})).body;const a=agents.find(x=>x.email==='agent@renteazyy.demo');assert.ok(a);
  assert.equal((await rawPost('/admin/orders/'+id+'/assign',{agentId:a.id},customer)).status,403);
  assert.equal((await rawPost('/admin/orders/'+id+'/assign',{agentId:a.id},admin)).status,200);
  assert.equal((await rawPost('/admin/orders/'+id+'/location',{label:'Demo Central',lat:13.08,lon:80.24},admin)).status,200);
  const job=(await req('/agent/jobs',{cookie:agent})).body.find(x=>x.id===id);assert.equal(job.location_label,'Demo Central');assert.equal(job.payment_ref,undefined);assert.equal(job.email,undefined);assert.equal(job.monthly,undefined);
  assert.equal((await rawPost('/agent/jobs/'+id,{status:'Active'},agent)).status,409);
  assert.equal((await rawPost('/agent/jobs/'+id,{status:'Dispatched'},agent)).status,200);
  assert.equal((await rawPost('/agent/jobs/'+id,{status:'Active'},agent)).status,200);
  assert.equal((await rawPost('/agent/jobs/'+id,{status:'Closed'},agent)).status,409);
  assert.equal((await req('/orders',{cookie:customer})).body.find(x=>x.id===id).status,'Active');assert.equal((await req('/orders',{cookie:admin})).body.find(x=>x.id===id).status,'Active');
  assert.equal((await req('/admin/operations',{cookie:admin})).body.filter(x=>x.order_id===id).length,2);
});
test('V10 business requests: customer ownership, staff response and invalid PIN rejection',async()=>{
  const b={company:'Demo Office',kind:'Office / startup',contact:'demo@example.test',units:3,pin:'600001',message:'Cooling and water rentals'};
  assert.equal((await rawPost('/business',{...b,pin:'110001'},customer)).status,400);
  assert.equal((await rawPost('/business',b,customer)).status,201);
  const entry=(await req('/business',{cookie:customer})).body[0];assert.equal(entry.status,'New');
  assert.equal((await req('/business',{cookie:other})).body.length,0);
  assert.equal((await req('/admin/business',{cookie:customer})).status,403);
  assert.equal((await rawPost('/admin/business/'+entry.id,{status:'Quoted',response:'Demo quote ready'},customer)).status,403);
  assert.equal((await rawPost('/admin/business/'+entry.id,{status:'Quoted',response:'Demo quote ready'},admin)).status,200);
  assert.equal((await req('/business',{cookie:customer})).body[0].response,'Demo quote ready');
});

test('V11 guest cart validation, delivery preflight, staff denial and missing geo configuration',async()=>{const data=checkout([{id:'voltas-123inv',months:12,qty:1}]);for(const route of ['/cart/validate','/delivery/preview']){assert.equal((await rawPost(route,{...data,pin:'110001'})).status,400);assert.equal((await rawPost(route,data)).status,200);assert.equal((await rawPost(route,data,admin)).status,403);}assert.equal((await rawPost('/checkout/validate',data)).status,401);assert.equal((await rawPost('/checkout/validate',data,customer)).status,200);const bad=await rawPost('/quote',{items:data.items,coupon:'INVALID'},customer);assert.equal(bad.status,400);assert.match(bad.body.error,/valid promo code/);assert.equal((await rawPost('/admin/geocode',{place:'Chennai Central',consent:true},customer)).status,403);if(!process.env.GEOAPIFY_API_KEY)assert.equal((await rawPost('/admin/geocode',{place:'Chennai Central',consent:true},admin)).status,503);});

test('V12 staff entry remains available throughout maintenance and fresh staff sessions can restore store',async()=>{
  const on=await rawPost('/admin/settings',{maintenance:true},admin);assert.equal(on.status,200);
  try{
    const page=await fetch(url+'/staff');assert.equal(page.status,200);assert.match(await page.text(),/Rent Eazyy/);
    assert.equal((await fetch(url+'/staff/')).status,200);assert.equal((await fetch(url+'/?staff=1')).status,200);
    const wrong=await rawPost('/login',{email:'customer@renteazyy.demo',password:'CustomerDemo123!',staffOnly:true});assert.equal(wrong.status,403);assert.equal(wrong.cookie,undefined);
    const bad=await rawPost('/login',{email:'admin@renteazyy.demo',password:'InvalidPass123!',staffOnly:true});assert.equal(bad.status,401);
    const fresh=await rawPost('/login',{email:'admin@renteazyy.demo',password:'AdminDemo123!',staffOnly:true});assert.equal(fresh.status,200);assert.equal(fresh.body.user.role,'admin');assert.ok(fresh.cookie);
    assert.equal((await req('/admin/settings',{cookie:fresh.cookie})).body.maintenance,1);
    assert.equal((await req('/products')).status,503);assert.equal((await rawPost('/admin/settings',{maintenance:false},customer)).status,503);
    assert.equal((await rawPost('/admin/settings',{maintenance:false},fresh.cookie)).status,200);assert.equal((await req('/products')).status,200);
  }finally{await rawPost('/admin/settings',{maintenance:false},admin);}
});

test('V13 active coupon selections enforce admin authorization and maximum count atomically',async()=>{const c=(await req('/admin/coupons',{cookie:admin})).body;assert.ok(c.some(x=>x.code==='WELCOME10'));assert.equal((await rawPost('/admin/coupon-selection',{limit:1,activeCodes:['WELCOME10']},customer)).status,403);assert.equal((await rawPost('/admin/coupon-selection',{limit:1,activeCodes:['WELCOME10','DEMO20']},admin)).status,400);assert.equal((await rawPost('/admin/coupon-selection',{limit:1,activeCodes:['WELCOME10']},admin)).status,200);assert.equal((await rawPost('/admin/coupons',{code:'DEMO20',percent:20,cap:150,active:true},admin)).status,409);assert.equal((await rawPost('/quote',{items:[{id:'voltas-123inv',months:12,qty:1}],coupon:'DEMO20'},customer)).status,400);assert.equal((await rawPost('/admin/coupon-selection',{limit:0,activeCodes:['WELCOME10','DEMO20']},admin)).status,200);assert.equal((await req('/admin/settings',{cookie:admin})).body.coupon_limit,0);});
test('V13 admin can introduce a new product category and customers can rent it',async()=>{const p={id:'demo-fridge',name:'Demo refrigerator',category:'Refrigerators',brand:'Demo',option:'250 L',model:'Demo250',spec:'250 L refrigerator',base:800,stock:2,description:'Sample refrigerator',room:'Kitchen',active:true,install_assisted:0,install_own:0};assert.equal((await rawPost('/admin/products',p,customer)).status,403);await createStockedModel(p);assert.ok((await req('/products')).body.some(x=>x.category==='Refrigerators'));const r=await post('/orders',checkout([{id:p.id,months:12,qty:1}]),customer);assert.equal(r.status,201);assert.equal((await req('/products')).body.find(x=>x.id===p.id).stock,1);assert.equal((await rawPost('/reviews',{orderId:r.body.id,productId:p.id,rating:5,message:'Booking experience review'},customer)).status,201);assert.equal((await rawPost('/reviews',{orderId:r.body.id,productId:p.id,rating:5,message:'Other account review'},other)).status,404);});

test('V15 delivery map point is mandatory and persisted in owner order',async()=>{
 const data=checkout([{id:'voltas-123inv',months:12,qty:1}]);
 for(const route of ['/delivery/preview','/checkout/validate','/payments/create-order']){
  assert.equal((await rawPost(route,{...data,location:null},customer)).status,400);
  assert.equal((await rawPost(route,{...data,location:{lat:99,lon:80}},customer)).status,400);
 }
 const c=await rawPost('/payments/create-order',data,customer);assert.equal(c.status,201);
 const r=await rawPost('/payments/verify',{attemptId:c.body.attemptId,outcome:'success'},customer);assert.equal(r.status,201);
 for(const who of [customer,admin]){const o=(await req('/orders',{cookie:who})).body.find(x=>x.id===r.body.id);assert.equal(o.location_lat,13.08);assert.equal(o.location_lon,80.24);assert.equal(o.location_label,data.address);}
 assert.equal((await req('/orders',{cookie:other})).body.some(x=>x.id===r.body.id),false);
});
test('V15 admin customer access controls revoke sessions and exclude passwords',async()=>{
 const list=await req('/admin/customers',{cookie:admin});assert.equal(list.status,200);assert.ok(list.body.every(u=>u.password===undefined&&u.role===undefined));
 const u=list.body.find(u=>u.email==='other@example.test');assert.ok(u);
 const route='/admin/customers/'+u.id+'/access';assert.equal((await req('/admin/customers',{cookie:customer})).status,403);assert.equal((await rawPost(route,{blocked:true},customer)).status,403);
 assert.equal((await rawPost(route,{blocked:true},admin)).status,200);assert.equal((await req('/me',{cookie:other})).body.user,null);
 assert.equal((await rawPost('/login',{email:u.email,password:'OtherPass123!'})).status,403);
 assert.equal((await rawPost(route,{blocked:false},admin)).status,200);assert.equal((await rawPost('/login',{email:u.email,password:'OtherPass123!'})).status,200);
});

test('V19 public contact settings are admin-only, validated, selectively public and preserved on unrelated settings updates',async()=>{
 const info={support_phone:'+91 00000 00000',support_email:'support@example.test',office_address:'Demo office, Chennai'};
 assert.equal((await rawPost('/admin/settings',info,customer)).status,403);
 assert.equal((await rawPost('/admin/settings',{support_phone:'invalid'},admin)).status,400);
 assert.equal((await rawPost('/admin/settings',{support_email:'bad@example.test?bcc=x'},admin)).status,400);
 assert.equal((await rawPost('/admin/settings',info,admin)).status,200);
 const expected={phone:info.support_phone,email:info.support_email,address:info.office_address};
 assert.deepEqual((await req('/settings')).body.contact,expected);
 assert.equal((await req('/admin/settings',{cookie:admin})).body.office_address,info.office_address);
 assert.equal((await rawPost('/admin/settings',{maintenance:true},admin)).status,200);
 assert.deepEqual((await req('/settings')).body.contact,expected);
 assert.equal((await rawPost('/admin/settings',{maintenance:false,support_phone:'',support_email:'',office_address:''},admin)).status,200);
 assert.deepEqual((await req('/settings')).body.contact,{phone:'',email:'',address:''});
});

test('V21 business settings, bundle pricing, slots, assets, COD authorization and maintenance lifecycle',async()=>{
 const cfg={tariff_home:8,tariff_business:10,bundle_percent:10,slot_capacity:1,ac_service_days:90,water_service_days:180};
 assert.equal((await rawPost('/admin/business-config',cfg,customer)).status,403);
 assert.equal((await rawPost('/admin/business-config',{...cfg,bundle_percent:99},admin)).status,400);
 assert.equal((await rawPost('/admin/business-config',cfg,admin)).status,200);
 assert.equal((await req('/settings')).body.business.bundle_percent,10);
 const products=(await req('/products')).body,ac=products.find(p=>p.category==='AC'&&p.stock>=2&&!p.paused),water=products.find(p=>p.category==='Water purifiers'&&p.stock>=2&&!p.paused);assert.ok(ac&&water);
 const items=[{id:ac.id,months:12,qty:1},{id:water.id,months:12,qty:1}],date=new Date(Date.now()+19800000+86400000).toISOString().slice(0,10),time='09:00–12:00';
 assert.equal((await req('/slots?date='+date)).body[0].available,true);
 assert.equal((await req('/slots?date=2000-01-01')).status,400);
 const asset={id:'TEST-ASSET-21',serial:'SERIAL-21',productId:ac.id,cost:25000};
 assert.equal((await rawPost('/admin/assets',asset,customer)).status,403);assert.equal((await rawPost('/admin/assets',asset,admin)).status,201);assert.equal((await rawPost('/admin/assets',asset,admin)).status,409);
 assert.equal((await rawPost('/admin/assets/status',{id:asset.id,status:'Maintenance'},admin)).status,200);assert.equal((await req('/products')).body.find(p=>p.id===ac.id).stock,ac.stock-1);
 assert.equal((await rawPost('/admin/assets/status',{id:asset.id,status:'Available'},admin)).status,200);
 const quote=await rawPost('/quote',{items},customer);assert.equal(quote.body.bundleDiscount,Math.floor((ac.base+water.base)*.1));
 const b=checkout(items,{method:'Cash on delivery',slotDate:date,slotTime:time});
 const a=await rawPost('/payments/create-order',b,customer);assert.equal(a.status,201);assert.equal(a.body.provider,'cod');
 const c=await rawPost('/payments/create-order',b,customer);assert.equal(c.status,201);
 const r=await rawPost('/payments/verify',{attemptId:a.body.attemptId,outcome:'success'},customer);assert.equal(r.status,201);assert.equal(r.body.paymentStatus,'COD pending');const id=r.body.id;
 assert.equal((await rawPost('/payments/verify',{attemptId:a.body.attemptId,outcome:'success'},customer)).body.id,id);
 assert.equal((await rawPost('/payments/verify',{attemptId:c.body.attemptId,outcome:'success'},customer)).status,409);
 assert.equal((await req('/slots?date='+date)).body[0].available,false);
 assert.equal((await req('/admin/assets',{cookie:admin})).body.find(x=>x.id===asset.id).order_id,id);
 assert.equal((await rawPost('/admin/assets/status',{id:asset.id,status:'Maintenance'},admin)).status,409);
 const getOrder=async()=> (await req('/orders',{cookie:customer})).body.find(x=>x.id===id);
 assert.equal((await getOrder()).bills,0);
 assert.equal((await rawPost('/admin/cod/'+id,{amount:r.body.due},admin)).status,409);
 const agent=(await rawPost('/login',{email:'agent@renteazyy.demo',password:'AgentDemo123!'})).cookie;
 assert.equal((await rawPost('/agent/cod/'+id,{amount:r.body.due},agent)).status,404);
 const agentId=(await req('/admin/agents',{cookie:admin})).body.find(a=>a.email==='agent@renteazyy.demo').id;
 assert.equal((await rawPost('/admin/orders/'+id+'/assign',{agentId},admin)).status,200);
 assert.equal((await rawPost('/agent/jobs/'+id,{status:'Dispatched'},agent)).status,200);
 assert.equal((await rawPost('/agent/jobs/'+id,{status:'Active'},agent)).status,409);
 assert.equal((await rawPost('/admin/cod/'+id,{amount:r.body.due},customer)).status,403);
 assert.equal((await rawPost('/agent/cod/'+id,{amount:1},agent)).status,400);
 assert.equal((await rawPost('/agent/cod/'+id,{amount:r.body.due,photo:'data:image/svg+xml;base64,AAAA'},agent)).status,400);
 assert.equal((await rawPost('/agent/cod/'+id,{amount:r.body.due,photo:'data:image/png;base64,iVBORw0KGgo='},agent)).status,200);
 assert.equal((await rawPost('/admin/cod/'+id,{amount:r.body.due},admin)).status,409);
 assert.equal((await req('/admin/cod/'+id,{cookie:customer})).status,403);
 assert.equal((await req('/admin/cod/'+id,{cookie:admin})).body.amount,r.body.due);
 assert.equal((await rawPost('/agent/jobs/'+id,{status:'Active'},agent)).status,200);
 const active=await getOrder();assert.equal(active.payment_status,'COD received (demo)');assert.equal(active.bills,1);assert.ok(active.items.every(i=>i.next_service));
 assert.equal((await rawPost('/admin/maintenance-complete',{orderId:id,productId:ac.id},customer)).status,403);
 assert.equal((await rawPost('/admin/maintenance-complete',{orderId:id,productId:ac.id},admin)).status,200);
 assert.equal((await rawPost('/orders/'+id+'/status',{status:'Return requested'},admin)).status,200);
 assert.equal((await rawPost('/orders/'+id+'/status',{status:'Closed'},admin)).status,200);
 assert.equal((await req('/admin/assets',{cookie:admin})).body.find(x=>x.id===asset.id).status,'Available');
 assert.equal((await req('/products')).body.find(p=>p.id===ac.id).stock,ac.stock);
 assert.equal((await req('/slots?date='+date)).body[0].available,true);
});

test('V22 asset-first readiness, audit, stock pause, and coupon usage limit',async()=>{
 const p=(await req('/products')).body.find(p=>p.id==='daikin-ftkm35');const before=p.stock;
 const item={id:'NEW-V22-ASSET',serial:'NEW-V22-SERIAL',productId:p.id,cost:20000,mode:'new',ready:false};
 assert.equal((await rawPost('/admin/assets',item,admin)).status,201);
 assert.equal((await req('/products')).body.find(x=>x.id===p.id).stock,before);
 assert.equal((await rawPost('/admin/assets/status',{id:item.id,status:'Available'},admin)).status,200);
 assert.equal((await req('/products')).body.find(x=>x.id===p.id).stock,before+1);
 assert.equal((await rawPost('/admin/assets/status',{id:item.id,status:'Available'},admin)).status,400);
 assert.equal((await rawPost('/admin/inventory-status',{id:p.id,paused:true},customer)).status,403);
 assert.equal((await rawPost('/admin/inventory-status',{id:p.id,paused:true},admin)).status,200);
 assert.equal((await req('/products')).body.find(x=>x.id===p.id).stock,before+1);
 assert.equal((await rawPost('/quote',{items:[{id:p.id,qty:1,months:12}]},customer)).status,409);
 assert.equal((await rawPost('/admin/inventory-status',{id:p.id,paused:false},admin)).status,200);
 assert.equal((await rawPost('/admin/products',{...p,stock:before+2},admin)).status,400);
 assert.equal((await req('/admin/inventory-audit',{cookie:customer})).status,403);
 const audit=(await req('/admin/inventory-audit',{cookie:admin})).body;assert.ok(audit.some(a=>a.reference===item.id&&a.before_qty===before&&a.after_qty===before+1));
 await rawPost('/admin/coupon-selection',{limit:0,activeCodes:[]},admin);
 assert.equal((await rawPost('/admin/coupons',{code:'V22ONCE',percent:10,cap:100,customer_limit:1},admin)).status,200);
 const b=checkout([{id:p.id,qty:1,months:12}],{coupon:'V22ONCE'});assert.equal((await post('/orders',b,customer)).status,201);
 assert.equal((await rawPost('/quote',b,customer)).status,409);const fresh=(await rawPost('/register',{name:'V22 Other',firstName:'V22',lastName:'Tester',contactPhone:'9000000000',email:'v22-other@example.test',password:'TestPass123!'})).cookie;assert.equal((await rawPost('/quote',b,fresh)).status,200);
});

test('V22 deep links and bundled images are served without credentials',async()=>{
 for(const route of ['/products/ac','/products/water-purifiers','/bag','/checkout/delivery','/checkout/payment','/checkout/confirmation','/account','/staff'])assert.equal((await fetch(url+route)).status,200,route);
 for(const p of (await req('/products')).body.filter(p=>p.image?.startsWith('/images/'))){const r=await fetch(url+p.image);assert.equal(r.status,200,p.image);assert.match(r.headers.get('content-type'),/^image\//);}
 for(const route of ['/images/photo-ac.webp','/images/photo-water.webp','/images/hero-ac.webp','/images/hero-water.webp'])assert.equal((await fetch(url+route)).status,200);
 assert.equal((await fetch(url+'/.env')).status,404);
});

async function restartForProfileTests(){
 server.kill();await new Promise(r=>server.once('exit',r));
 server=spawn(process.execPath,['server/index.js','--offline'],{env:{...process.env,DATABASE_URL:'',PORT:'0',HOST:'127.0.0.1',PUBLIC_DEMO:'0',PAYMENT_PROVIDER:'mock',DB_PATH:path.join(dir,'test.sqlite')}});
 url=await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('restart timeout')),8000);server.stdout.on('data',b=>{const m=String(b).match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(t);resolve(m[0]);}});server.on('exit',c=>{clearTimeout(t);reject(Error('restart exit '+c));});});
}
test('V22.1 signup stores separate names and unverified normalized contact; staff can see it',async()=>{
 await restartForProfileTests();admin=(await rawPost('/login',{email:'admin@rentedunga.demo',password:'AdminDemo123!'})).cookie;
 const b={firstName:'Sample',lastName:'Renter',contactPhone:'90000 00001',email:'profile221@example.test',password:'ProfileTest123!'};
 for(const field of ['firstName','lastName','contactPhone'])assert.equal((await rawPost('/register',{...b,[field]:''})).status,400,field);
 assert.equal((await rawPost('/register',{...b,contactPhone:'1234'})).status,400);
 const r=await rawPost('/register',b);assert.equal(r.status,200);assert.equal(r.body.user.name,'Sample Renter');assert.equal(r.body.user.first_name,'Sample');assert.equal(r.body.user.last_name,'Renter');assert.equal(r.body.user.contact_phone,'+919000000001');assert.equal(r.body.user.mobile,null);assert.equal(r.body.user.password,undefined);
 const me=await req('/me',{cookie:r.cookie});assert.equal(me.body.user.contact_phone,'+919000000001');
 assert.equal((await req('/admin/customers',{cookie:r.cookie})).status,403);
 const staff=(await req('/admin/customers',{cookie:admin})).body.find(x=>x.email===b.email);assert.equal(staff.contact_phone,'+919000000001');assert.equal(staff.first_name,'Sample');assert.equal(staff.last_name,'Renter');assert.equal(staff.password,undefined);
 assert.equal((await rawPost('/register',{...b,email:b.email.toUpperCase()})).status,409);
 await restartForProfileTests();const login=await rawPost('/login',{email:b.email,password:b.password});assert.equal(login.status,200);assert.equal(login.body.user.contact_phone,'+919000000001');
});

test('V22.1 legacy account remains accessible after additive migration',async()=>{const r=await rawPost('/login',{email:'legacy221@example.test',password:'LegacyTest123!'});assert.equal(r.status,200);assert.equal(r.body.user.name,'Existing Customer');assert.equal(r.body.user.first_name,null);assert.equal(r.body.user.contact_phone,null);});
