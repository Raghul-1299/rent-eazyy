import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync,cpSync,mkdirSync,writeFileSync} from 'node:fs';
import {once} from 'node:events';
import os from 'node:os';
import path from 'node:path';
import {initializeOrderSequence,nextOrderIdentity} from '../server/order-sequence.js';
import {translate} from '../server/postgres-dialect.js';

test('legacy order migration is additive, deterministic, preserves references and never reuses committed numbers',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY); INSERT INTO users VALUES(1); CREATE TABLE orders(id TEXT PRIMARY KEY,user_id INTEGER REFERENCES users(id),created TEXT); CREATE TABLE items(order_id TEXT REFERENCES orders(id)); INSERT INTO orders VALUES('RE-ABCDEF1234',1,'2026-01-02'),('RE-ABCDEF1235',1,'2026-01-01'); INSERT INTO items VALUES('RE-ABCDEF1234');");
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
 tx(()=>initializeOrderSequence(db));tx(()=>initializeOrderSequence(db));
 assert.deepEqual(db.prepare('SELECT id,order_number FROM orders ORDER BY order_number').all().map(x=>[x.id,x.order_number]),[['RE-ABCDEF1235',1],['RE-ABCDEF1234',2]]);
 assert.equal(db.prepare('SELECT order_id FROM items').get().order_id,'RE-ABCDEF1234');
 assert.throws(()=>tx(()=>{assert.equal(nextOrderIdentity(db).id,'RE-000003');throw Error('rollback');}),/rollback/);
 tx(()=>{const x=nextOrderIdentity(db);assert.equal(x.id,'RE-000003');db.prepare('INSERT INTO orders VALUES(?,?,?,?)').run(x.id,1,'2026-01-03',x.number);});
 assert.throws(()=>db.prepare('INSERT INTO orders VALUES(?,?,?,?)').run('duplicate',1,'2026-01-03',3),/UNIQUE/);
 db.exec("DELETE FROM orders WHERE id='RE-000003'");tx(()=>initializeOrderSequence(db));assert.equal(tx(()=>nextOrderIdentity(db)).id,'RE-000004');db.close();
});
test('new migration SQL is PostgreSQL-compatible via existing dialect',()=>{
 assert.equal(translate('ALTER TABLE orders ADD COLUMN order_number BIGINT').sql,'ALTER TABLE orders ADD COLUMN order_number BIGINT');
 assert.equal(translate('INSERT OR IGNORE INTO order_counters(name,last_number) VALUES(?,?)').sql,'INSERT INTO order_counters(name,last_number) VALUES($1,$2) ON CONFLICT DO NOTHING');
 assert.equal(translate('UPDATE order_counters SET last_number=? WHERE name=? AND last_number<?').sql,'UPDATE order_counters SET last_number=$1 WHERE name=$2 AND last_number<$3');
});
test('clean launch with spaces, local isolation, production frontend, persistent orders and customer ownership',async()=>{
 const dir=mkdtempSync(path.join(os.tmpdir(),'Rent Eazyy V22.2 (test) '));let proc,base;
 const start=async()=>{proc=spawn(process.execPath,[path.join(dir,'scripts/start.mjs'),'--local-test'],{cwd:dir,env:{...process.env,DATABASE_URL:'invalid-live-url',PUBLIC_DEMO:'1',HOST:'0.0.0.0',PAYMENT_PROVIDER:'razorpay',RENT_EAZYY_LOCAL_PORT:'0'}});base=await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('startup timeout')),12000);let err='';proc.stderr.on('data',b=>err+=b);proc.stdout.on('data',b=>{const m=String(b).match(/http:\/\/127\.0\.0\.1:\d+/);if(m){clearTimeout(t);resolve(m[0]);}});proc.once('exit',c=>{clearTimeout(t);reject(Error('startup exit '+c+' '+err));});});};
 const stop=async()=>{if(proc?.exitCode===null&&proc.signalCode===null){const done=once(proc,'exit');proc.kill();await done;}};
 const call=async(p,data,cookie)=>{const r=await fetch(base+'/api'+p,{method:data?'POST':'GET',headers:{...(data?{'content-type':'application/json'}:{}),...(cookie?{cookie}:{})},...(data?{body:JSON.stringify(data)}:{})});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};};
 const login=async(email,password)=>(await call('/login',{email,password})).cookie;
 const data={items:[{id:'voltas-123inv',qty:1,months:12}],pin:'600001',address:'123 Fictional Chennai Street',location:{lat:13.08,lon:80.24},demoKyc:true,demoPayment:true};
 const register=async(email)=>(await call('/register',{firstName:'Demo',lastName:'Person',contactPhone:'9000000000',email,password:'DemoTest123!'})).cookie;
 const create=async(cookie,method)=>{const a=await call('/payments/create-order',{...data,method},cookie);assert.equal(a.status,201);return a.body.attemptId;};
 const verify=async(cookie,id,outcome='success')=>call('/payments/verify',{attemptId:id,outcome},cookie);
 try{
  for(const p of ['server','scripts','offline','src','public'])cpSync(p,path.join(dir,p),{recursive:true});
  writeFileSync(path.join(dir,'package.json'),'{"type":"module"}');
  // npm test also runs in clean source checkouts; use actual dist if built, otherwise use fixture.
  try{cpSync('dist',path.join(dir,'dist'),{recursive:true});}catch{mkdirSync(path.join(dir,'dist'));writeFileSync(path.join(dir,'dist/index.html'),'React build fixture');}
  writeFileSync(path.join(dir,'.env'),'DATABASE_URL=invalid-should-not-be-loaded\n');
  await start();const health=(await call('/health')).body;assert.equal(health.database,'sqlite');assert.equal(health.version,'22.2.0');assert.equal(health.frontend,'react-production');
  assert.equal((await fetch(base+'/products/ac')).status,200);
  const a=await register('a@example.test'),b=await register('b@example.test');assert.ok(a&&b);
  const failed=await create(a);await verify(a,failed,'failure');
  const first=await create(a);const r=await verify(a,first);assert.equal(r.status,201);assert.equal(r.body.id,'RE-000001');assert.equal(r.body.orderNumber,1);
  assert.equal((await verify(a,first)).body.id,r.body.id);
  assert.equal((await call('/orders',undefined,b)).body.length,0);
  assert.equal((await call('/orders/RE-000001/agreement',undefined,b)).status,404);
  const second=await create(b,'Cash on delivery');const s=await verify(b,second);assert.equal(s.body.id,'RE-000002');
  assert.equal((await call('/orders',undefined,b)).body[0].user_id,(await call('/me',undefined,b)).body.user.id);
  assert.equal((await call('/orders/RE-000001/cancel',{},a)).status,200);
  await stop();await start();const c=await login('a@example.test','DemoTest123!');assert.ok(c);
  const third=await create(c);assert.equal((await verify(c,third)).body.id,'RE-000003');
  const pair=await Promise.all([create(c),create(await login('b@example.test','DemoTest123!'))]);
  const bAgain=await login('b@example.test','DemoTest123!');
  const concurrent=await Promise.all([verify(c,pair[0]),verify(bAgain,pair[1]),verify(c,pair[0])]);
  assert.deepEqual([...new Set(concurrent.map(x=>x.body.id))].sort(),['RE-000004','RE-000005']);
  const admin=await login('admin@rentedunga.demo','AdminDemo123!');const all=(await call('/orders',undefined,admin)).body;
  assert.deepEqual(all.map(x=>x.order_number).sort((x,y)=>x-y),[1,2,3,4,5]);assert.equal(all.find(x=>x.id==='RE-000002').email,'b@example.test');
  // A local checkout must still work when dist was not built; deployment must not silently fall back.
  await stop();rmSync(path.join(dir,'dist'),{recursive:true});await start();assert.equal((await call('/health')).body.frontend,'offline');assert.equal((await fetch(base+'/')).status,200);
  await stop();
  const prod=spawn(process.execPath,[path.join(dir,'server/index.js')],{cwd:dir,env:{...process.env,PUBLIC_DEMO:'1',ADMIN_PASSWORD:'UniqueTestAdmin1234!',DATABASE_URL:'',HOST:'127.0.0.1'}});let err='';prod.stderr.on('data',d=>err+=d);const [code]=await once(prod,'exit');assert.notEqual(code,0);assert.match(err,/Production build missing/);
 }finally{await stop();rmSync(dir,{recursive:true,force:true});}
});
