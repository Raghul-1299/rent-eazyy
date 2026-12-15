import http from 'node:http';
import {agreementPdf} from './agreement-pdf.js';
import {openDatabase} from './database.js';
import {initializeOrderSequence,nextOrderIdentity} from './order-sequence.js';
import {randomBytes,randomInt,scryptSync,timingSafeEqual,createHash,createHmac} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,statSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {products,metadata,tenures,rate} from './catalog.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
let offline=process.argv.includes('--offline');
const port=Number(process.env.PORT||3027), host=process.env.HOST||'127.0.0.1';
const publicDemo=process.env.PUBLIC_DEMO==='1';
const smsTestEmail=(process.env.SMS_TEST_EMAIL||'').trim().toLowerCase(), smsTestPhone=(process.env.SMS_TEST_PHONE||'').trim();
const smsTestEnabled=process.env.ENABLE_TEST_SMS==='1'&&/^\+91[6-9]\d{9}$/.test(smsTestPhone)&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(smsTestEmail)&&/^AC[a-f0-9]{32}$/i.test(process.env.TWILIO_ACCOUNT_SID||'')&&/^VA[a-f0-9]{32}$/i.test(process.env.TWILIO_VERIFY_SERVICE_SID||'')&&!!process.env.TWILIO_AUTH_TOKEN;
const hostedTestEmail=publicDemo&&process.env.ENABLE_HOSTED_TEST_EMAIL==='1'&&!!(process.env.RESEND_API_KEY&&process.env.EMAIL_TEST_TO&&process.env.EMAIL_FROM);
if(publicDemo && (!process.env.ADMIN_PASSWORD||process.env.ADMIN_PASSWORD.length<14||process.env.ADMIN_PASSWORD==='AdminDemo123!')) throw Error('Public demo needs ADMIN_PASSWORD of at least 14 characters (not default).');
if(!publicDemo&&host!=='127.0.0.1'&&host!=='localhost') throw Error('Set PUBLIC_DEMO=1 and a strong ADMIN_PASSWORD before binding externally.');
if(!offline&&!existsSync(path.join(root,'dist/index.html'))){
  if(publicDemo||process.env.DATABASE_URL)throw Error('Production build missing: run npm ci && npm run build before starting.');
  if(!existsSync(path.join(root,'offline/index.html')))throw Error('Frontend missing. Extract the full ZIP or run npm ci && npm run build.');
  offline=true;
  console.warn('Production build missing; using local-only offline preview. Run npm ci && npm run build for React 19.');
}
if(offline&&publicDemo) throw Error('Offline legacy runtime is local only. Build React 19 for public demo.');

const dbFile=process.env.DB_PATH||path.join(root,'data/rent-edunga.sqlite');
const databaseUrl=process.env.DATABASE_URL||'';
if(!databaseUrl&&dbFile!==':memory:') mkdirSync(path.dirname(dbFile),{recursive:true});
const db=openDatabase(dbFile,databaseUrl);
const q=(s,...a)=>db.prepare(s).all(...a), one=(s,...a)=>db.prepare(s).get(...a), run=(s,...a)=>db.prepare(s).run(...a);

if(databaseUrl)db.exec('BEGIN IMMEDIATE');
db.exec(`
PRAGMA foreign_keys=ON;
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS products(
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  base INTEGER NOT NULL CHECK(base>0),
  stock INTEGER NOT NULL CHECK(stock>=0),
  description TEXT NOT NULL,
  room TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  password TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer'
);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id INTEGER REFERENCES users(id),expires INTEGER);
CREATE TABLE IF NOT EXISTS orders(
  id TEXT PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  address TEXT NOT NULL,
  pin TEXT NOT NULL,
  status TEXT NOT NULL,
  monthly INTEGER NOT NULL,
  deposit INTEGER NOT NULL,
  created TEXT NOT NULL,
  bills INTEGER NOT NULL DEFAULT 1,
  kyc TEXT NOT NULL DEFAULT 'Demo declared'
);
CREATE TABLE IF NOT EXISTS items(order_id TEXT REFERENCES orders(id),product_id TEXT REFERENCES products(id),name TEXT,months INTEGER,qty INTEGER,rate INTEGER);
CREATE TABLE IF NOT EXISTS tickets(id INTEGER PRIMARY KEY,user_id INTEGER REFERENCES users(id),order_id TEXT REFERENCES orders(id),kind TEXT,message TEXT,status TEXT DEFAULT 'Open',created TEXT);
CREATE TABLE IF NOT EXISTS reviews(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),order_id TEXT NOT NULL REFERENCES orders(id),product_id TEXT NOT NULL REFERENCES products(id),rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),message TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'Pending',created TEXT NOT NULL,UNIQUE(order_id,product_id));
CREATE TABLE IF NOT EXISTS feedback(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),kind TEXT NOT NULL,rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),message TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'New',created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY CHECK(id=1),maintenance INTEGER NOT NULL DEFAULT 0,banner TEXT NOT NULL DEFAULT '',updated TEXT NOT NULL DEFAULT '',service_pins TEXT NOT NULL DEFAULT '600001,600002,600004,600006,600008,600010,600028,600032,600042,600078,600083,600089,600096,600100,600107,600116,600119');
CREATE TABLE IF NOT EXISTS payment_attempts(id TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),provider TEXT NOT NULL,method TEXT NOT NULL,amount INTEGER NOT NULL,quote TEXT NOT NULL,status TEXT NOT NULL,created INTEGER NOT NULL,gateway_order TEXT UNIQUE,payment_ref TEXT UNIQUE,order_id TEXT UNIQUE REFERENCES orders(id));
`);


const productColumns=q('PRAGMA table_info(products)').map(c=>c.name);
for(const col of ['brand','option','model','spec','source','image']) if(!productColumns.includes(col)) db.exec(`ALTER TABLE products ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`);
for(const [col,def] of [['paused','INTEGER NOT NULL DEFAULT 0'],['featured',"TEXT NOT NULL DEFAULT ''"],['install_assisted','INTEGER NOT NULL DEFAULT 0'],['install_own','INTEGER NOT NULL DEFAULT 0']]) if(!productColumns.includes(col)) db.exec(`ALTER TABLE products ADD COLUMN ${col} ${def}`);
if(!productColumns.includes('install_assisted')) db.exec("UPDATE products SET install_assisted=CASE WHEN category='AC' THEN 1499 ELSE 499 END, install_own=CASE WHEN category='AC' THEN 499 ELSE 0 END");
const settingsColumns=q('PRAGMA table_info(settings)').map(c=>c.name);
for(const col of ['support_phone','support_email','office_address'])if(!settingsColumns.includes(col))db.exec(`ALTER TABLE settings ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`);
if(!settingsColumns.includes('service_pins')) db.exec("ALTER TABLE settings ADD COLUMN service_pins TEXT NOT NULL DEFAULT '600001,600002,600004,600006,600008,600010,600028,600032,600042,600078,600083,600089,600096,600100,600107,600116,600119'");
run("INSERT OR IGNORE INTO settings(id,maintenance,banner,updated) VALUES(1,0,'',datetime('now'))");
const userColumns=q('PRAGMA table_info(users)').map(c=>c.name);
if(!userColumns.includes('mobile'))db.exec('ALTER TABLE users ADD COLUMN mobile TEXT');
for(const col of ['first_name','last_name','contact_phone'])if(!userColumns.includes(col))db.exec(`ALTER TABLE users ADD COLUMN ${col} TEXT`);
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_mobile_unique ON users(mobile) WHERE mobile IS NOT NULL');
db.exec('CREATE TABLE IF NOT EXISTS otp_send_log(id TEXT PRIMARY KEY,recipient TEXT NOT NULL,created BIGINT NOT NULL)');
db.exec('CREATE TABLE IF NOT EXISTS otp_challenges(id TEXT PRIMARY KEY,mobile TEXT NOT NULL,code_hash TEXT NOT NULL,expires INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0)');
const orderColumns=q('PRAGMA table_info(orders)').map(c=>c.name);
const defaultAgreement='DEMO ONLY. No real payment or delivery obligation. Rental duration and monthly charges are shown in the order. Deposit, installation, return and service terms must be agreed separately before any real rental. This is not a signed agreement.';
for(const [col,def] of [['agreement_version',"TEXT NOT NULL DEFAULT ''"],['agreement_terms',"TEXT NOT NULL DEFAULT ''"]]) {if(!settingsColumns.includes(col))db.exec(`ALTER TABLE settings ADD COLUMN ${col} ${def}`);if(!orderColumns.includes(col))db.exec(`ALTER TABLE orders ADD COLUMN ${col} ${def}`);}
run("UPDATE settings SET agreement_version=?,agreement_terms=? WHERE agreement_version=''",'demo-1',defaultAgreement);
for(const colDef of [
  ['agent_id','INTEGER REFERENCES users(id)'],['installation','INTEGER NOT NULL DEFAULT 0'],['discount','INTEGER NOT NULL DEFAULT 0'],['coupon',"TEXT NOT NULL DEFAULT ''"],['payment_method',"TEXT NOT NULL DEFAULT 'Mock test mode'"],
  ['payment_status',"TEXT NOT NULL DEFAULT 'Test paid'"],
  ['payment_ref',"TEXT NOT NULL DEFAULT ''"],['location_lat','REAL'],['location_lon','REAL'],['location_label',"TEXT NOT NULL DEFAULT ''"],['location_updated',"TEXT NOT NULL DEFAULT ''"]
]) if(!orderColumns.includes(colDef[0])) db.exec(`ALTER TABLE orders ADD COLUMN ${colDef[0]} ${colDef[1]}`);

const itemColumns=q('PRAGMA table_info(items)').map(c=>c.name);
for(const [col,def] of [['install_type',"TEXT NOT NULL DEFAULT 'none'"],['install_fee','INTEGER NOT NULL DEFAULT 0']])if(!itemColumns.includes(col))db.exec(`ALTER TABLE items ADD COLUMN ${col} ${def}`);
db.exec(`CREATE TABLE IF NOT EXISTS coupons(code TEXT PRIMARY KEY,percent INTEGER NOT NULL CHECK(percent BETWEEN 1 AND 100),cap INTEGER NOT NULL CHECK(cap>=0),active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS email_outbox(id INTEGER PRIMARY KEY,order_id TEXT UNIQUE REFERENCES orders(id),recipient TEXT NOT NULL,subject TEXT NOT NULL,message TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'Preview',created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS business_requests(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),company TEXT NOT NULL,kind TEXT NOT NULL,contact TEXT NOT NULL,units INTEGER NOT NULL,pin TEXT NOT NULL,message TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'New',response TEXT NOT NULL DEFAULT '',created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS operation_events(id INTEGER PRIMARY KEY,order_id TEXT NOT NULL REFERENCES orders(id),actor_id INTEGER NOT NULL REFERENCES users(id),status TEXT NOT NULL,created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS business_quotes(id TEXT PRIMARY KEY,user_id INTEGER REFERENCES users(id),name TEXT NOT NULL,company TEXT NOT NULL,kind TEXT NOT NULL,email TEXT NOT NULL,phone TEXT NOT NULL,pin TEXT NOT NULL,address TEXT NOT NULL,message TEXT NOT NULL,lines TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'New',discount INTEGER NOT NULL DEFAULT 0,monthly INTEGER NOT NULL DEFAULT 0,response TEXT NOT NULL DEFAULT '',created TEXT NOT NULL,updated TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS orders_agent ON orders(agent_id);
CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id); CREATE INDEX IF NOT EXISTS items_product ON items(product_id); CREATE INDEX IF NOT EXISTS items_order ON items(order_id);`);
run("INSERT OR IGNORE INTO coupons(code,percent,cap,active) VALUES('WELCOME10',10,200,1)");
if(!q('PRAGMA table_info(settings)').some(x=>x.name==='coupon_limit'))db.exec('ALTER TABLE settings ADD COLUMN coupon_limit INTEGER NOT NULL DEFAULT 0');
if(!q('PRAGMA table_info(users)').some(x=>x.name==='blocked'))db.exec('ALTER TABLE users ADD COLUMN blocked INTEGER NOT NULL DEFAULT 0');
for(const [col,def] of [['tariff_home','INTEGER NOT NULL DEFAULT 8'],['tariff_business','INTEGER NOT NULL DEFAULT 10'],['bundle_percent','INTEGER NOT NULL DEFAULT 0'],['slot_capacity','INTEGER NOT NULL DEFAULT 3'],['ac_service_days','INTEGER NOT NULL DEFAULT 90'],['water_service_days','INTEGER NOT NULL DEFAULT 180']])if(!settingsColumns.includes(col))db.exec(`ALTER TABLE settings ADD COLUMN ${col} ${def}`);
for(const [col,def] of [['slot_date',"TEXT NOT NULL DEFAULT ''"],['slot_time',"TEXT NOT NULL DEFAULT ''"],['bundle_discount','INTEGER NOT NULL DEFAULT 0'],['activated_at',"TEXT NOT NULL DEFAULT ''"],['cod_received','INTEGER NOT NULL DEFAULT 0']])if(!orderColumns.includes(col))db.exec(`ALTER TABLE orders ADD COLUMN ${col} ${def}`);
db.exec(`CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY,product_id TEXT NOT NULL REFERENCES products(id),serial TEXT UNIQUE NOT NULL,cost INTEGER NOT NULL CHECK(cost>=0),status TEXT NOT NULL,order_id TEXT REFERENCES orders(id));
CREATE TABLE IF NOT EXISTS cod_receipts(order_id TEXT PRIMARY KEY REFERENCES orders(id),actor_id INTEGER NOT NULL REFERENCES users(id),amount INTEGER NOT NULL,photo TEXT NOT NULL,created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS maintenance_records(id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES orders(id),product_id TEXT NOT NULL REFERENCES products(id),completed TEXT NOT NULL,actor_id INTEGER NOT NULL REFERENCES users(id));`);
db.exec(`CREATE TABLE IF NOT EXISTS inventory_audit(id TEXT PRIMARY KEY,product_id TEXT NOT NULL REFERENCES products(id),actor_id INTEGER REFERENCES users(id),event TEXT NOT NULL,before_qty INTEGER NOT NULL,after_qty INTEGER NOT NULL,reference TEXT NOT NULL,created TEXT NOT NULL);`);
if(!q('PRAGMA table_info(assets)').some(x=>x.name==='business_quote_id'))db.exec('ALTER TABLE assets ADD COLUMN business_quote_id TEXT REFERENCES business_quotes(id)');
if(!q('PRAGMA table_info(coupons)').some(x=>x.name==='customer_limit'))db.exec('ALTER TABLE coupons ADD COLUMN customer_limit INTEGER NOT NULL DEFAULT 0');
const newCatalog=!one('SELECT id FROM products LIMIT 1');
function hashPassword(p){const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(p,salt,64).toString('hex');}
function verify(p,h){try{const [salt,hex]=h.split(':');return timingSafeEqual(scryptSync(p,salt,64),Buffer.from(hex,'hex'));}catch{return false;}}
function seedUser(email,name,password,role){if(!one('SELECT id FROM users WHERE email=?',email))run('INSERT INTO users(email,name,password,role) VALUES(?,?,?,?)',email,name,hashPassword(password),role);}
for(const p of products)run('INSERT OR IGNORE INTO products(id,name,category,base,stock,description,room) VALUES(?,?,?,?,?,?,?)',...p);
for(const [id,m] of Object.entries(metadata)){
  run("UPDATE products SET brand=?,option=?,model=?,spec=?,source=? WHERE id=? AND brand=''",m.brand,m.option,m.model,m.spec,m.source,id);
  const photo=m.image|| (products.find(x=>x[0]===id)?.[2]==='AC'?'/images/photo-ac.webp':'/images/photo-water.webp');
  run("UPDATE products SET image=? WHERE id=? AND (image='' OR image LIKE '/images/ac-premium-%.svg' OR image LIKE '/images/purifier-premium-%.svg' OR image IN ('/images/photo-ac.webp','/images/photo-water.webp'))",photo,id);
}
for(const row of q('SELECT id,category,image FROM products'))if(row.image.startsWith('/images/')&&!existsSync(path.join(root,'public',row.image.slice(1)))&&existsSync(path.join(root,'public/images/photo-ac.webp')))run('UPDATE products SET image=? WHERE id=?',row.category==='AC'?'/images/photo-ac.webp':row.category==='Water purifiers'?'/images/photo-water.webp':'/images/generic.svg',row.id);
if(newCatalog){run("UPDATE products SET install_assisted=CASE WHEN category='AC' THEN 1499 ELSE 499 END,install_own=CASE WHEN category='AC' THEN 499 ELSE 0 END");run("UPDATE products SET featured='Recommended' WHERE id IN ('voltas-123inv','kent-grand')");}

seedUser('admin@rentedunga.demo','Rent Eazyy Admin',process.env.ADMIN_PASSWORD||'AdminDemo123!','admin');
if(publicDemo)run('UPDATE users SET password=? WHERE email=?',hashPassword(process.env.ADMIN_PASSWORD),'admin@rentedunga.demo');
if(!publicDemo)seedUser('agent@renteazyy.demo','Field Agent','AgentDemo123!','agent');
if(!publicDemo){seedUser('customer@rentedunga.demo','Demo Customer','CustomerDemo123!','customer');run("UPDATE users SET mobile='0000000001' WHERE email='customer@rentedunga.demo' AND mobile IS NULL");}
if(publicDemo&&process.env.DEMO_CUSTOMER_PASSWORD){
 const password=process.env.DEMO_CUSTOMER_PASSWORD;
 if(password.length<14||password==='CustomerDemo123!'||password===process.env.ADMIN_PASSWORD)throw Error('DEMO_CUSTOMER_PASSWORD must be unique and at least 14 characters.');
 seedUser('customer@rentedunga.demo','Hosted Demo Customer',password,'customer');
 const old=one('SELECT * FROM users WHERE email=?','customer@rentedunga.demo');
 if(old.role!=='customer')throw Error('Demo customer email has unexpected role');
 if(!verify(password,old.password)){run('UPDATE users SET password=? WHERE id=?',hashPassword(password),old.id);run('DELETE FROM sessions WHERE user_id=?',old.id);}
}
// PostgreSQL already holds the migration transaction; SQLite needs its own write lock.
if(!databaseUrl)db.exec('BEGIN IMMEDIATE');
try{initializeOrderSequence(db);db.exec('COMMIT');}
catch(e){try{db.exec('ROLLBACK');}catch{}throw e;}

const tokenHash=t=>createHash('sha256').update(t).digest('hex');
function session(req){
  const raw=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('re_session='))?.slice(11);
  return raw?one('SELECT u.id,u.email,u.name,u.role,u.mobile,u.first_name,u.last_name,u.contact_phone FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires>? AND u.blocked=0',tokenHash(raw),Date.now())||null:null;
}
function cookie(res,id){
  const t=randomBytes(32).toString('hex');
  run('DELETE FROM sessions WHERE expires<?',Date.now());
  run('INSERT INTO sessions VALUES(?,?,?)',tokenHash(t),id,Date.now()+(one('SELECT role FROM users WHERE id=?',id).role==='admin'?3600000:86400000));
  res.setHeader('Set-Cookie',`re_session=${t}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400${publicDemo?'; Secure':''}`);
}
function fail(status,message){throw Object.assign(new Error(message),{status});}
function auth(req,role){const u=session(req);if(!u)fail(401,'Please sign in.');if(role&&u.role!==role)fail(403,'Not permitted.');return u;}
const text=(x,max,min=1)=>{if(typeof x!=='string'||x.trim().length<min||x.trim().length>max)fail(400,'Invalid or missing text field.');return x.trim();};
function integer(x,min,max){if(!Number.isInteger(x)||x<min||x>max)fail(400,'Invalid number.');return x;}
async function body(req){let b='';for await(const c of req){b+=c;if(Buffer.byteLength(b)>2*1024*1024)fail(413,'Request too large.');}try{const v=JSON.parse(b||'{}');if(!v||typeof v!=='object'||Array.isArray(v))throw Error();return v;}catch{fail(400,'Invalid JSON.');}}
function json(res,data,status=200){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
function tx(fn){db.exec('BEGIN IMMEDIATE');try{let result=fn();db.exec('COMMIT');return result;}catch(e){try{db.exec('ROLLBACK');}catch{}throw e;}}
function getOrders(user){
  if(user.role==='agent')fail(403,'Use assigned jobs.');
  return q(user.role==='admin'?'SELECT o.*,u.email,u.name AS customer_name,COALESCE(u.contact_phone,u.mobile) AS customer_mobile,a.name AS agent_name FROM orders o JOIN users u ON u.id=o.user_id LEFT JOIN users a ON a.id=o.agent_id ORDER BY o.created DESC':'SELECT * FROM orders WHERE user_id=? ORDER BY created DESC',...(user.role==='admin'?[]:[user.id])).map(o=>({...o,items:q('SELECT * FROM items WHERE order_id=?',o.id).map(i=>{const pr=one('SELECT category FROM products WHERE id=?',i.product_id),last=one('SELECT completed FROM maintenance_records WHERE order_id=? AND product_id=? ORDER BY completed DESC LIMIT 1',o.id,i.product_id)?.completed||o.activated_at;const days=pr?.category==='AC'?getSettings().ac_service_days:pr?.category==='Water purifiers'?getSettings().water_service_days:0;return {...i,next_service:o.status==='Active'&&last&&days?new Date(Date.parse(last)+days*86400000).toISOString().slice(0,10):null};})}));
}
function ownsOrder(id,u){let o=one('SELECT * FROM orders WHERE id=?',id);if(!o||u.role!=='admin'&&o.user_id!==u.id)fail(404,'Order not found.');return o;}
function auditStock(pid,actor,event,before,reference=''){const after=one('SELECT stock FROM products WHERE id=?',pid).stock;run('INSERT INTO inventory_audit VALUES(?,?,?,?,?,?,?,?)',randomBytes(12).toString('hex'),pid,actor||null,event,before,after,reference,new Date().toISOString());}
function trackedAvailable(pid){return one("SELECT count(*) AS n FROM assets WHERE product_id=? AND status='Available'",pid).n;}
function release(id,actor){run("UPDATE orders SET payment_status='COD cancelled' WHERE id=? AND payment_status='COD pending'",id);run("UPDATE payment_attempts SET status='Cancelled' WHERE order_id=? AND status='COD pending'",id);run("UPDATE assets SET status='Available',order_id=NULL WHERE order_id=?",id);for(const i of q('SELECT * FROM items WHERE order_id=?',id)){const before=one('SELECT stock FROM products WHERE id=?',i.product_id).stock;run('UPDATE products SET stock=stock+? WHERE id=?',i.qty,i.product_id);auditStock(i.product_id,actor,'Consumer stock released',before,id);}}
const authLimits=new Map();
function limit(req){const k=req.socket.remoteAddress;const now=Date.now();let a=authLimits.get(k);if(!a||now-a.start>60000)a={start:now,n:0};if(++a.n>30)fail(429,'Try again in a minute.');authLimits.set(k,a);}
const paymentProvider=(process.env.PAYMENT_PROVIDER||'mock').toLowerCase();
if(!['mock','razorpay'].includes(paymentProvider))throw Error('PAYMENT_PROVIDER must be mock or razorpay.');
const razorpayEnabled=paymentProvider==='razorpay';
if(razorpayEnabled&&(!/^rzp_test_[A-Za-z0-9]+$/.test(process.env.RAZORPAY_KEY_ID||'')||!process.env.RAZORPAY_KEY_SECRET))throw Error('V11 supports Razorpay TEST keys only. Configure both keys or select mock.');
const parsePins=value=>String(value||'').split(/[\s,]+/).map(x=>x.trim()).filter(x=>/^600\d{3}$/.test(x));
const serviceable=p=>typeof p==='string'&&parsePins(getSettings().service_pins).includes(p);
const liveStatusOrder=['Confirmed','Dispatched','Active','Return requested','Closed'];
function getSettings(){return one('SELECT * FROM settings WHERE id=1')||{maintenance:0,banner:'',updated:''};}
function publicSettings(){const s=getSettings();return {maintenance:Boolean(s.maintenance),banner:s.banner||'',contact:{phone:s.support_phone||'',email:s.support_email||'',address:s.office_address||''},updated:s.updated,business:{tariff_home:s.tariff_home,tariff_business:s.tariff_business,bundle_percent:s.bundle_percent,slot_capacity:s.slot_capacity,ac_service_days:s.ac_service_days,water_service_days:s.water_service_days},otpDemo:!publicDemo||hostedTestEmail,hostedTestEmail,smsTestEnabled,autoTestEmail:automaticEmailEnabled(),publicDemo,geoEnabled:!!process.env.GEOAPIFY_API_KEY&&!publicDemo,payment:{provider:razorpayEnabled?'razorpay':'mock',razorpayEnabled}};}
function validateImage(value){
  if(!value) return '';
  if(typeof value!=='string' || value.length>1500000) fail(400,'Product image is too large.');
  const trimmed=value.trim();
  if(trimmed.startsWith('data:image/')) return trimmed;
  if(trimmed.startsWith('/images/')) return trimmed;
  try{ const u=new URL(trimmed); if(!['https:'].includes(u.protocol)) throw Error(); return trimmed; }catch{ fail(400,'Use a data image, /images path or HTTPS image URL.'); }
}
function maintenanceBlocked(req,pathname){
  const s=getSettings();
  if(!s.maintenance) return false;
  if(['/api/health','/api/settings','/api/me','/api/login','/api/logout','/api/payment-config','/api/payments/verify'].includes(pathname)) return false;
  const u=session(req);
  return !(u && (u.role==='admin'||u.role==='agent'&&pathname.startsWith('/api/agent/')));
}

function checkCouponUse(code,uid){if(!code||!uid)return;const c=one("SELECT * FROM coupons WHERE code=? AND active=1",code);if(!c)fail(409,'Coupon is no longer active.');if(c.customer_limit&&one("SELECT count(*) AS n FROM orders WHERE user_id=? AND coupon=? AND status<>'Cancelled'",uid,code).n>=c.customer_limit)fail(409,'You have reached the usage limit for this coupon.');}
function priceCart(b,uid){
  if(!Array.isArray(b.items)||!b.items.length||b.items.length>20)fail(400,'Cart is empty or too large.');
  const totals=new Map(),lines=[];let monthly=0,installation=0,ac=0,water=0;
  for(const x of b.items){if(!x||!tenures.includes(x.months))fail(400,'Invalid rental plan.');const qty=integer(x.qty,1,5),id=text(x.id,50),p=one('SELECT * FROM products WHERE id=? AND active=1 AND paused=0',id);totals.set(id,(totals.get(id)||0)+qty);if(!p||p.stock<totals.get(id))fail(409,'Product unavailable or insufficient stock.');const r=rate(p.base,x.months);const install=x.install||'none';if(!['none','assisted','own'].includes(install))fail(400,'Invalid installation option.');const fee=install==='assisted'?p.install_assisted:install==='own'?p.install_own:0;lines.push({id,name:p.name,months:x.months,qty,rate:r,install,fee});monthly+=qty*r;installation+=qty*fee;if(p.category==='AC')ac+=qty*r;if(p.category==='Water purifiers')water+=qty*r;}
  const coupon=String(b.coupon||'').trim().toUpperCase();let discount=0;
  if(coupon){const c=one('SELECT * FROM coupons WHERE code=? AND active=1',coupon);if(!c)fail(400,'Enter a valid promo code. This code is invalid or may no longer be active.');checkCouponUse(coupon,uid);discount=Math.min(c.cap,Math.floor(monthly*c.percent/100));}
  const bundleDiscount=ac&&water?Math.floor((ac+water)*getSettings().bundle_percent/100):0;
  discount=Math.min(monthly,discount+bundleDiscount);
  return {monthly,installation,discount,bundleDiscount,coupon,lines,due:monthly*2+installation-discount};
}
function deliveryLocation(b){const l=b.location;if(!l||!Number.isFinite(l.lat)||!Number.isFinite(l.lon)||l.lat<12.8||l.lat>13.3||l.lon<79.9||l.lon>80.4)fail(400,'Confirm a delivery map point within Chennai.');return {lat:l.lat,lon:l.lon};}
const slotTimes=['09:00–12:00','12:00–15:00','15:00–18:00'];
const chennaiDate=(offset=0)=>new Date(Date.now()+19800000+offset*86400000).toISOString().slice(0,10);
function slotAvailable(date,time){return one("SELECT count(*) AS n FROM orders WHERE slot_date=? AND slot_time=? AND status NOT IN ('Cancelled','Closed')",date,time).n<getSettings().slot_capacity;}
const realDate=date=>typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date;
function checkSlot(date,time){if(!realDate(date)||!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||date<chennaiDate(1)||date>chennaiDate(30)||!slotTimes.includes(time)||!slotAvailable(date,time))fail(409,'Installation slot unavailable. Choose another date and time.');}
function makeQuote(b,uid){
  if(!serviceable(b.pin))fail(400,'This PIN is outside the configured Chennai service area.');
  const address=text(b.address,250,8);
  if(b.demoKyc!==true||b.demoPayment!==true)fail(400,'Confirm demo verification and test payment.');
  if(publicDemo||b.slotDate||b.slotTime)checkSlot(b.slotDate,b.slotTime);return {...priceCart(b,uid),address,pin:b.pin,location:deliveryLocation(b),slotDate:b.slotDate||'',slotTime:b.slotTime||''};
}
async function gatewayRequest(endpoint,data){
  const creds=Buffer.from(process.env.RAZORPAY_KEY_ID+':'+process.env.RAZORPAY_KEY_SECRET).toString('base64');
  let r;try{r=await fetch('https://api.razorpay.com/v1'+endpoint,{method:data?'POST':'GET',headers:{Authorization:'Basic '+creds,'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{}),signal:AbortSignal.timeout(15000)});}catch{fail(502,'Could not reach Razorpay test gateway.');}
  if(!r.ok)fail(502,'Razorpay test gateway rejected the request. Check test dashboard.');return r.json();
}
function paymentResult(a){const o=one('SELECT * FROM orders WHERE id=?',a.order_id);return {status:'Succeeded',paymentStatus:o.payment_status,slotDate:o.slot_date,slotTime:o.slot_time,bundleDiscount:o.bundle_discount,id:o.id,orderNumber:o.order_number,monthly:o.monthly,deposit:o.deposit,due:o.monthly*2+o.installation-o.discount,installation:o.installation,discount:o.discount,coupon:o.coupon,paymentRef:a.payment_ref,paymentMethod:a.method};}
function finalizePayment(id,u,ref){
  const a=one('SELECT * FROM payment_attempts WHERE id=? AND user_id=?',id,u.id);
  if(a.order_id&&['Succeeded','COD pending','COD received'].includes(a.status))return paymentResult(a);
  if(a.status!=='Pending')fail(409,'Attempt is not pending.');
  const quote=JSON.parse(a.quote);
  checkCouponUse(quote.coupon,u.id);if(!serviceable(quote.pin))fail(409,'Coverage changed. Contact admin before retrying.');
  if(quote.slotDate)checkSlot(quote.slotDate,quote.slotTime);
  if(['mock','cod'].includes(a.provider)&&Date.now()-a.created>30*60*1000)fail(409,'Mock checkout expired. Start again.');
  if(one('SELECT id FROM payment_attempts WHERE payment_ref=?',ref))fail(409,'Payment reference already used.');
  const {id:orderId,number:orderNumber}=nextOrderIdentity(db);
  for(const x of quote.lines){const before=one('SELECT stock FROM products WHERE id=?',x.id).stock;if(!run('UPDATE products SET stock=stock-? WHERE id=? AND active=1 AND paused=0 AND stock>=?',x.qty,x.id,x.qty).changes)fail(409,'Stock changed. No rental confirmed; check payment attempts before retrying.');auditStock(x.id,u.id,'Consumer allocation',before,orderId);}
  run('INSERT INTO orders(id,order_number,user_id,address,pin,status,monthly,deposit,created,payment_method,payment_status,payment_ref) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',orderId,orderNumber,u.id,quote.address,quote.pin,'Confirmed',quote.monthly,quote.monthly,new Date().toISOString(),a.method,a.provider==='cod'?'COD pending':a.provider==='mock'?'Mock paid':'Razorpay test captured',ref);
  const terms=getSettings();run('UPDATE orders SET installation=?,discount=?,coupon=?,agreement_version=?,agreement_terms=? WHERE id=?',quote.installation||0,quote.discount||0,quote.coupon||'',terms.agreement_version,terms.agreement_terms,orderId);
  run('UPDATE orders SET slot_date=?,slot_time=?,bundle_discount=? WHERE id=?',quote.slotDate||'',quote.slotTime||'',quote.bundleDiscount||0,orderId);
  if(a.provider==='cod')run('UPDATE orders SET bills=0 WHERE id=?',orderId);
  if(quote.location)run('UPDATE orders SET location_lat=?,location_lon=?,location_label=?,location_updated=? WHERE id=?',quote.location.lat,quote.location.lon,quote.address,new Date().toISOString(),orderId);
  for(const x of quote.lines)run('INSERT INTO items(order_id,product_id,name,months,qty,rate,install_type,install_fee) VALUES(?,?,?,?,?,?,?,?)',orderId,x.id,x.name,x.months,x.qty,x.rate,x.install||'none',x.fee||0);
  for(const x of quote.lines){for(const asset of q("SELECT id FROM assets WHERE product_id=? AND status='Available' ORDER BY id LIMIT ?",x.id,x.qty))run("UPDATE assets SET status='Allocated',order_id=? WHERE id=?",orderId,asset.id);}
  const summary=['Rent Eazyy demo order '+orderId,...quote.lines.map(x=>`${x.name} x ${x.qty} / ${x.months} months / Rs ${x.rate} monthly per unit / installation: ${x.install||'none'}`),`Monthly rent: Rs ${quote.monthly}`,`Deposit: Rs ${quote.monthly}`,`Installation: Rs ${quote.installation||0}`,`Discount: Rs ${quote.discount||0}`,`Test total: Rs ${quote.due??quote.monthly*2}`,a.provider==='cod'?'Cash on delivery pending (demo)':'Test payment recorded',quote.slotDate?'Requested installation: '+quote.slotDate+' '+quote.slotTime:'Installation scheduling pending','No real money charged.'].join('\n');
  run('INSERT INTO email_outbox(order_id,recipient,subject,message,created) VALUES(?,?,?,?,?)',orderId,u.email,'Rent Eazyy demo order '+orderId,summary,new Date().toISOString());
  run('UPDATE payment_attempts SET status=?,payment_ref=?,order_id=? WHERE id=?',a.provider==='cod'?'COD pending':'Succeeded',ref,orderId,id);
  return paymentResult(one('SELECT * FROM payment_attempts WHERE id=?',id));
}

function automaticEmailEnabled(){return process.env.ENABLE_AUTO_TEST_EMAIL==='1'&&(!publicDemo||hostedTestEmail)&&!!(process.env.RESEND_API_KEY&&process.env.EMAIL_TEST_TO&&process.env.EMAIL_FROM);}
function testSendQuota(recipient,max,cooldown=0){tx(()=>{const now=Date.now();if((cooldown&&one('SELECT count(*) AS n FROM otp_send_log WHERE recipient=? AND created>?',recipient,now-cooldown).n)||one('SELECT count(*) AS n FROM otp_send_log WHERE recipient=? AND created>?',recipient,now-86400000).n>=max)fail(429,'Test delivery limit reached. Try again later.');run('DELETE FROM otp_send_log WHERE created<?',now-86400000);run('INSERT INTO otp_send_log VALUES(?,?,?)',randomBytes(12).toString('hex'),recipient,now);});}
async function sendOrderTestEmail(orderId){
 if(!automaticEmailEnabled())return;
 const e=one('SELECT * FROM email_outbox WHERE order_id=?',orderId);
 if(!e||e.status!=='Preview')return;
 const approvedInbox=process.env.EMAIL_TEST_TO.trim().toLowerCase();
 if(e.recipient.trim().toLowerCase()!==approvedInbox)return; // never forward another customer's agreement to the test inbox
 const claimed=run("UPDATE email_outbox SET status='Sending to test inbox' WHERE id=? AND status='Preview'",e.id).changes;if(!claimed)return;
 try{
  testSendQuota('order-test:'+e.recipient.toLowerCase(),10);
  const o=one('SELECT * FROM orders WHERE id=?',orderId),customer=one('SELECT name,email FROM users WHERE id=?',o.user_id),items=q('SELECT * FROM items WHERE order_id=?',orderId);
  const pdf=agreementPdf(o,customer,items);
  const message='Original order recipient: '+e.recipient+'\n\n'+e.message;
  const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'rent-eazyy-auto-'+orderId},body:JSON.stringify({from:process.env.EMAIL_FROM,to:[approvedInbox],subject:'[TEST] '+e.subject,text:message,attachments:[{filename:'Rent-Eazyy-'+orderId+'-agreement.pdf',content:pdf.toString('base64')}]}),signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('Provider rejected email');
  run("UPDATE email_outbox SET status='Sent to test inbox' WHERE id=?",e.id);
 }catch(e2){run("UPDATE email_outbox SET status='Test email failed' WHERE id=?",e.id);console.warn('Automatic demo email not accepted for order '+orderId);}
}
async function twilioVerify(endpoint,fields){
 const creds=Buffer.from(process.env.TWILIO_ACCOUNT_SID+':'+process.env.TWILIO_AUTH_TOKEN).toString('base64');
 let r;try{r=await fetch('https://verify.twilio.com/v2/Services/'+process.env.TWILIO_VERIFY_SERVICE_SID+'/'+endpoint,{method:'POST',headers:{Authorization:'Basic '+creds,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(fields).toString(),signal:AbortSignal.timeout(15000)});}catch{fail(502,'Could not reach SMS verification provider.');}
 if(!r.ok){if(endpoint==='VerificationCheck'&&[400,404].includes(r.status))fail(400,'Incorrect or expired SMS code.');fail(502,'SMS provider rejected the request. Check trial permissions and credentials.');}return r.json();
}

let geoLast=0;
async function api(req,res,url){
  const p=url.pathname,m=req.method;
  if(m!=='GET'){
    const origin=req.headers.origin;
    if(origin){let o;try{o=new URL(origin);}catch{fail(403,'Invalid origin.');}
      if(o.host!==req.headers.host&&origin!==process.env.PUBLIC_ORIGIN)fail(403,'Cross-origin request blocked.');}
    if(!String(req.headers['content-type']||'').startsWith('application/json'))fail(415,'Use application/json.');
  }
  if(session(req)?.role==='agent'&&!p.startsWith('/api/agent/')&&!['/api/me','/api/logout','/api/login','/api/settings','/api/health','/api/payment-config'].includes(p))fail(403,'Field agent access is limited to assigned jobs.');
  if(maintenanceBlocked(req,p)) return json(res,{error:'Store is under maintenance. Please try again shortly.',maintenance:true},503);

  if(m==='GET'&&p==='/api/slots'){const date=url.searchParams.get('date');if(!realDate(date)||date<chennaiDate(1)||date>chennaiDate(30)||!/^\d{4}-\d{2}-\d{2}$/.test(date))fail(400,'Choose a date in the next 30 days.');return json(res,slotTimes.map(time=>({time,available:slotAvailable(date,time)})));}
  if(m==='GET'&&p==='/api/admin/business-config'){auth(req,'admin');return json(res,publicSettings().business);}
  if(m==='POST'&&p==='/api/admin/business-config'){auth(req,'admin');const b=await body(req),old=getSettings();run('UPDATE settings SET tariff_home=?,tariff_business=?,bundle_percent=?,slot_capacity=?,ac_service_days=?,water_service_days=?,updated=? WHERE id=1',integer(b.tariff_home??old.tariff_home,1,100),integer(b.tariff_business??old.tariff_business,1,100),integer(b.bundle_percent??old.bundle_percent,0,50),integer(b.slot_capacity??old.slot_capacity,1,100),integer(b.ac_service_days??old.ac_service_days,1,730),integer(b.water_service_days??old.water_service_days,1,730),new Date().toISOString());return json(res,{ok:true});}
  if(m==='GET'&&p==='/api/admin/assets'){auth(req,'admin');return json(res,q('SELECT a.*,p.name AS product_name FROM assets a JOIN products p ON a.product_id=p.id ORDER BY a.id'));}
  if(m==='GET'&&p==='/api/admin/inventory-audit'){auth(req,'admin');return json(res,q('SELECT a.*,p.name AS product_name,u.name AS actor_name FROM inventory_audit a JOIN products p ON p.id=a.product_id LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created DESC,a.id DESC LIMIT 500'));}
  if(m==='POST'&&p==='/api/admin/assets'){const u=auth(req,'admin'),b=await body(req),id=text(b.id,60),serial=text(b.serial,100),pid=text(b.productId,50),cost=integer(b.cost,0,10000000);return json(res,tx(()=>{const pr=one('SELECT * FROM products WHERE id=?',pid);if(!pr)fail(404,'Product not found.');if(one('SELECT id FROM assets WHERE id=? OR serial=?',id,serial))fail(409,'Asset ID or serial already exists.');const mode=b.mode||'existing',ready=b.ready!==false;if(!['existing','new'].includes(mode))fail(400,'Choose existing or new asset.');if(mode==='existing'&&trackedAvailable(pid)>=pr.stock)fail(409,'No unregistered available units remain. Select new asset for a new purchase.');const delta=mode==='new'?(ready?1:0):(ready?0:-1);if(delta)run('UPDATE products SET stock=stock+? WHERE id=?',delta,pid);run('INSERT INTO assets(id,product_id,serial,cost,status) VALUES(?,?,?,?,?)',id,pid,serial,cost,ready?'Available':'Registered');auditStock(pid,u.id,'Asset registered ('+mode+', '+(ready?'ready':'not ready')+')',pr.stock,id);return {ok:true};}),201);}
  if(m==='POST'&&p==='/api/admin/assets/status'){const u=auth(req,'admin'),b=await body(req),id=text(b.id,60);return json(res,tx(()=>{const a=one('SELECT * FROM assets WHERE id=?',id);if(!a||a.order_id||a.business_quote_id)fail(409,'Only unassigned assets can change availability.');const before=one('SELECT stock FROM products WHERE id=?',a.product_id).stock;const allowed={Registered:['Available','Maintenance'],Available:['Maintenance'],Maintenance:['Available']}[a.status]||[];if(!allowed.includes(b.status))fail(400,'Invalid asset transition.');if(a.status==='Available')run('UPDATE products SET stock=stock-1 WHERE id=?',a.product_id);else if(b.status==='Available')run('UPDATE products SET stock=stock+1 WHERE id=?',a.product_id);run('UPDATE assets SET status=? WHERE id=?',b.status,id);auditStock(a.product_id,u.id,'Asset '+a.status+' → '+b.status,before,id);return {ok:true};}));}
  if(m==='POST'&&/^\/api\/(admin|agent)\/cod\/[A-Z0-9-]+$/.test(p)){const u=auth(req,p.split('/')[2]),b=await body(req),id=p.split('/').pop(),amount=integer(b.amount,1,10000000),photo=b.photo||'';if(photo&&(typeof photo!=='string'||photo.length>350000||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(photo)))fail(400,'Use a JPEG, PNG or WebP evidence photo under 250 KB.');return json(res,tx(()=>{const o=one('SELECT * FROM orders WHERE id=?',id);if(!o||u.role==='agent'&&o.agent_id!==u.id)fail(404,'Assigned order not found.');if(o.payment_status!=='COD pending'||o.status!=='Dispatched')fail(409,'COD can be recorded once after dispatch.');if(amount!==o.monthly+o.deposit+o.installation-o.discount)fail(400,'Enter the exact amount due.');run('INSERT INTO cod_receipts VALUES(?,?,?,?,?)',id,u.id,amount,photo,new Date().toISOString());run("UPDATE orders SET payment_status='COD received (demo)',bills=1,cod_received=? WHERE id=?",amount,id);run("UPDATE payment_attempts SET status='COD received' WHERE order_id=?",id);return {ok:true};}));}
  if(m==='GET'&&/^\/api\/admin\/cod\/[A-Z0-9-]+$/.test(p)){auth(req,'admin');return json(res,one('SELECT * FROM cod_receipts WHERE order_id=?',p.split('/').pop())||null);}
  if(m==='POST'&&p==='/api/admin/maintenance-complete'){const u=auth(req,'admin'),b=await body(req),o=ownsOrder(text(b.orderId,60),u),pid=text(b.productId,50);if(o.status!=='Active'||!one('SELECT product_id FROM items WHERE order_id=? AND product_id=?',o.id,pid))fail(409,'Active rental product required.');run('INSERT INTO maintenance_records VALUES(?,?,?,?,?)',randomBytes(12).toString('hex'),o.id,pid,new Date().toISOString(),u.id);return json(res,{ok:true});}
  if(m==='GET'&&p==='/api/admin/customers'){auth(req,'admin');return json(res,q("SELECT u.id,u.name,u.email,u.first_name,u.last_name,u.contact_phone,u.mobile,u.blocked,(SELECT count(*) FROM orders o WHERE o.user_id=u.id) AS order_count FROM users u WHERE u.role='customer' ORDER BY u.id DESC"));}
  if(m==='POST'&&/^\/api\/admin\/customers\/\d+\/access$/.test(p)){auth(req,'admin');const id=Number(p.split('/')[4]),b=await body(req);if(typeof b.blocked!=='boolean')fail(400,'Choose blocked or enabled.');if(!one("SELECT id FROM users WHERE id=? AND role='customer'",id))fail(404,'Customer not found.');tx(()=>{run('UPDATE users SET blocked=? WHERE id=?',Number(b.blocked),id);if(b.blocked)run('DELETE FROM sessions WHERE user_id=?',id);});return json(res,{ok:true});}
  if(m==='POST'&&['/api/admin/geocode','/api/delivery/geocode'].includes(p)){if(p==='/api/admin/geocode')auth(req,'admin');else {const u=session(req);if(u&&u.role!=='customer')fail(403,'Customer access only.');limit(req);}if(publicDemo||!process.env.GEOAPIFY_API_KEY)fail(503,'Address lookup is not configured. Open the address in Maps or select a map point.');const b=await body(req),place=text(b.place,250,3);if(b.consent!==true)fail(400,'Confirm address lookup first.');if(Date.now()-geoLast<1500)fail(429,'Please retry in a moment.');geoLast=Date.now();let result;try{const params=new URLSearchParams({text:place+', '+(typeof b.pin==='string'&&/^600\d{3}$/.test(b.pin)?b.pin+', ':'')+'Chennai, India',format:'json',limit:'5',filter:'rect:79.9,12.8,80.4,13.3',apiKey:process.env.GEOAPIFY_API_KEY});const response=await fetch('https://api.geoapify.com/v1/geocode/search?'+params,{signal:AbortSignal.timeout(8000)});if(!response.ok)throw Error();const payload=await response.json();result=(payload.results||[]).filter(x=>Number.isFinite(x.lat)&&Number.isFinite(x.lon)&&x.lat>=12.8&&x.lat<=13.3&&x.lon>=79.9&&x.lon<=80.4).map(x=>({label:x.formatted,lat:x.lat,lon:x.lon,precision:x.result_type==='building'?'Building-level candidate':'Approximate '+(x.result_type||'address')+' match'}));}catch{fail(502,'Address lookup unavailable. Choose a map point or open Maps.');}return json(res,result);}
  if(m==='GET'&&p==='/api/agent/jobs'){
    const u=auth(req,'agent');return json(res,q("SELECT id,address,pin,status,location_lat,location_lon,location_label,payment_method,payment_status,cod_received,monthly,deposit,installation,discount,slot_date,slot_time FROM orders WHERE agent_id=? AND status IN ('Confirmed','Dispatched','Active') ORDER BY created DESC",u.id).map(o=>({...Object.fromEntries(Object.entries(o).filter(([k])=>o.payment_method==='Cash on delivery'||!['monthly','deposit','installation','discount','cod_received','payment_method','payment_status'].includes(k))),items:q('SELECT name,qty,install_type FROM items WHERE order_id=?',o.id)})));
  }
  if(m==='POST'&&/^\/api\/agent\/jobs\/[A-Z0-9-]+$/.test(p)){
    const u=auth(req,'agent'),b=await body(req),id=p.split('/').pop();return json(res,tx(()=>{const o=one('SELECT id,status FROM orders WHERE id=? AND agent_id=?',id,u.id);if(!o)fail(404,'Assigned job not found.');if(!({Confirmed:'Dispatched',Dispatched:'Active'}[o.status]===b.status))fail(409,'Invalid job transition.');if(b.status==='Active'){const full=one('SELECT * FROM orders WHERE id=?',id);if(full.payment_status==='COD pending')fail(409,'Record COD receipt before completing installation.');run('UPDATE orders SET activated_at=? WHERE id=?',new Date().toISOString(),id);run("UPDATE assets SET status='Rented' WHERE order_id=?",id);}run('UPDATE orders SET status=? WHERE id=?',b.status,id);run('INSERT INTO operation_events(order_id,actor_id,status,created) VALUES(?,?,?,?)',id,u.id,b.status,new Date().toISOString());return {ok:true};}));
  }
  if(m==='GET'&&p==='/api/admin/agents'){auth(req,'admin');return json(res,q("SELECT id,name,email FROM users WHERE role='agent' ORDER BY name"));}
  if(m==='POST'&&p==='/api/admin/agents'){auth(req,'admin');const b=await body(req),email=text(b.email,120).toLowerCase(),name=text(b.name,70),password=text(b.password,128,14);if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail(400,'Invalid email.');if(one('SELECT id FROM users WHERE email=?',email))fail(409,'An account already exists with these details. Please sign in.');seedUser(email,name,password,'agent');return json(res,{ok:true},201);}
  if(m==='POST'&&/^\/api\/admin\/orders\/[A-Z0-9-]+\/assign$/.test(p)){auth(req,'admin');const b=await body(req),id=p.split('/')[4];const o=one('SELECT * FROM orders WHERE id=?',id);if(!o)fail(404,'Order not found.');if(!['Confirmed','Dispatched'].includes(o.status))fail(409,'Only open dispatch or installation jobs can be assigned.');if(!one("SELECT id FROM users WHERE id=? AND role='agent'",integer(b.agentId,1,100000000)))fail(400,'Unknown agent.');run('UPDATE orders SET agent_id=? WHERE id=?',b.agentId,id);return json(res,{ok:true});}
  if(m==='GET'&&p==='/api/admin/operations'){auth(req,'admin');return json(res,q('SELECT order_id,status,created FROM operation_events ORDER BY id DESC LIMIT 100'));}
  // Guest enquiries are not orders. Only confirmed allocations change stock.
  if(m==='POST'&&p==='/api/business-enquiries'){
    limit(req);const u=session(req),b=await body(req);if(u&&u.role!=='customer')fail(403,'Use the public business enquiry form.');
    if(!serviceable(b.pin))fail(400,'Service is not available in this area.');
    if(!['Office / startup','PG / hostel','Property manager','Other'].includes(b.kind))fail(400,'Choose a business type.');
    const name=text(b.name,70),company=text(b.company,100),email=text(b.email,120).toLowerCase(),phone=text(b.phone,25),address=text(b.address,250,8),message=typeof b.message==='string'?b.message.trim().slice(0,1000):'';
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!/^\+?[0-9 ()-]{7,25}$/.test(phone)||phone.replace(/\D/g,'').length<7)fail(400,'Enter valid contact details.');
    if(!Array.isArray(b.lines)||!b.lines.length||b.lines.length>20)fail(400,'Choose at least one catalogue product.');
    const seen=new Set();const lines=b.lines.map(x=>{if(!x||!tenures.includes(x.months))fail(400,'Choose a valid rental duration.');const id=text(x.id,50),qty=integer(x.qty,1,1000);if(seen.has(id))fail(400,'Combine quantities for the same model.');seen.add(id);const product=one('SELECT * FROM products WHERE id=? AND active=1',id);if(!product)fail(400,'Choose a listed catalogue product.');return {id,name:product.name,qty,months:x.months,rate:rate(product.base,x.months)};});
    const id='BIZ-'+randomBytes(8).toString('hex').toUpperCase(),now=new Date().toISOString();
    run('INSERT INTO business_quotes(id,user_id,name,company,kind,email,phone,pin,address,message,lines,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',id,u?.id??null,name,company,b.kind,email,phone,b.pin,address,message,JSON.stringify(lines),now,now);
    return json(res,{id,status:'New'},201);
  }
  if(m==='GET'&&p==='/api/admin/business-quotes'){auth(req,'admin');return json(res,q('SELECT * FROM business_quotes ORDER BY created DESC').map(r=>({...r,lines:JSON.parse(r.lines)})));}
  if(m==='GET'&&/^\/api\/business-quotes\/BIZ-[A-F0-9]+\/download$/.test(p)){
    const u=auth(req),id=p.split('/')[3],r=one('SELECT * FROM business_quotes WHERE id=?',id);
    if(!r||(u.role!=='admin'&&r.user_id!==u.id))fail(404,'Quotation not found.');
    if(!['Quoted','Confirmed','Returned'].includes(r.status))fail(409,'Quotation has not been issued.');
    const content=['RENT EAZYY — DEMO CORPORATE QUOTATION',r.id+' · '+r.status,'Company: '+r.company,'Contact: '+r.name+' / '+r.email,'Delivery: '+r.address+' · '+r.pin,...JSON.parse(r.lines).map(x=>`${x.name} | ${x.qty} units | ${x.months} months | INR ${x.rate} per unit/month`),'Corporate discount: '+r.discount+'%','Quoted initial combined monthly rent: INR '+r.monthly,'Quotation terms: '+r.response,'Demo only. Not an invoice or payment request. Confirm availability, installation, taxes and final contract separately.'].join('\n');
    res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Content-Disposition':`attachment; filename="Rent-Eazyy-${id}-quote.txt"`,'Cache-Control':'no-store'});return res.end(content);
  }
  if(m==='GET'&&p==='/api/my-business-quotes'){const u=auth(req,'customer');return json(res,q('SELECT * FROM business_quotes WHERE user_id=? ORDER BY created DESC',u.id).map(r=>({...r,lines:JSON.parse(r.lines)})));}
  if(m==='POST'&&/^\/api\/admin\/business-quotes\/BIZ-[A-F0-9]+$/.test(p)){
    const u=auth(req,'admin');const b=await body(req),id=p.split('/').pop();
    return json(res,tx(()=>{
      const r=one('SELECT * FROM business_quotes WHERE id=?',id);if(!r)fail(404,'Enquiry not found.');const lines=JSON.parse(r.lines),next=b.status;
      const allowed={New:['In review','Quoted','Cancelled'],'In review':['In review','Quoted','Cancelled'],Quoted:['Quoted','Confirmed','Cancelled'],Confirmed:['Returned','Cancelled'],Returned:[],Cancelled:[]};
      if(!allowed[r.status]?.includes(next))fail(409,'Invalid or already completed business status transition.');
      let discount=r.discount,monthly=r.monthly,response=r.response;
      if(next==='Quoted'){
        discount=integer(b.discount,0,100);response=text(b.response,1000,3);
        for(const x of lines){const p=one('SELECT * FROM products WHERE id=? AND active=1',x.id);if(!p)fail(409,'A requested model is no longer listed.');x.rate=rate(p.base,x.months);}
        monthly=Math.round(lines.reduce((a,x)=>a+x.rate*x.qty,0)*(100-discount)/100);
      }else if(next==='Confirmed'){
        if(b.accepted!==true)fail(400,'Confirm that the business accepted the quotation.');if(!serviceable(r.pin))fail(409,'Service coverage changed.');
        for(const x of lines){const before=one('SELECT stock FROM products WHERE id=?',x.id).stock;if(!run('UPDATE products SET stock=stock-? WHERE id=? AND active=1 AND paused=0 AND stock>=?',x.qty,x.id,x.qty).changes)fail(409,'Insufficient stock for '+x.name+'. No stock was allocated.');for(const asset of q("SELECT id FROM assets WHERE product_id=? AND status='Available' ORDER BY id LIMIT ?",x.id,x.qty))run("UPDATE assets SET status='Business allocated',business_quote_id=? WHERE id=?",r.id,asset.id);auditStock(x.id,u.id,'Business allocation',before,r.id);}
      }else if(r.status==='Confirmed'&&['Returned','Cancelled'].includes(next)){
        if(b.accepted!==true)fail(400,'Confirm the units have been physically returned or were not dispatched.');
        run("UPDATE assets SET status='Available',business_quote_id=NULL WHERE business_quote_id=?",r.id);for(const x of lines){const before=one('SELECT stock FROM products WHERE id=?',x.id).stock;run('UPDATE products SET stock=stock+? WHERE id=?',x.qty,x.id);auditStock(x.id,u.id,'Business stock released',before,r.id);}
      }
      run('UPDATE business_quotes SET status=?,discount=?,monthly=?,response=?,lines=?,updated=? WHERE id=?',next,discount,monthly,response,JSON.stringify(lines),new Date().toISOString(),id);
      return {ok:true,status:next,monthly};
    }));
  }
  if(m==='GET'&&p==='/api/business'){const u=auth(req,'customer');return json(res,q('SELECT * FROM business_requests WHERE user_id=? ORDER BY id DESC',u.id));}
  if(m==='POST'&&p==='/api/business'){const u=auth(req,'customer'),b=await body(req);if(!serviceable(b.pin))fail(400,'Service is not available in this area.');if(!['Office / startup','PG / hostel','Property manager','Other'].includes(b.kind))fail(400,'Choose a business type.');run('INSERT INTO business_requests(user_id,company,kind,contact,units,pin,message,created) VALUES(?,?,?,?,?,?,?,?)',u.id,text(b.company,100),b.kind,text(b.contact,120),integer(b.units,1,1000),b.pin,text(b.message,1000),new Date().toISOString());return json(res,{ok:true},201);}
  if(m==='GET'&&p==='/api/admin/business'){auth(req,'admin');return json(res,q('SELECT b.*,u.email FROM business_requests b JOIN users u ON b.user_id=u.id ORDER BY b.id DESC'));}
  if(m==='POST'&&/^\/api\/admin\/business\/\d+$/.test(p)){auth(req,'admin');const b=await body(req);if(!['New','In review','Quoted','Closed'].includes(b.status))fail(400,'Invalid request status.');if(!run('UPDATE business_requests SET status=?,response=? WHERE id=?',b.status,text(b.response||'Awaiting follow-up',500),Number(p.split('/').pop())).changes)fail(404,'Request not found.');return json(res,{ok:true});}
  if(m==='GET'&&p==='/api/health')return json(res,{ok:true,demo:true,version:'22.2.0',database:databaseUrl?'postgresql':'sqlite',frontend:offline?'offline':'react-production'});
  if(m==='GET'&&p==='/api/settings')return json(res,publicSettings());
  if(m==='POST'&&p==='/api/admin/agreement'){auth(req,'admin');const b=await body(req),version=text(b.version,60),terms=text(b.terms,8000,10);run('UPDATE settings SET agreement_version=?,agreement_terms=? WHERE id=1',version,terms);return json(res,{ok:true});}
  if(m==='GET'&&/^\/api\/orders\/RE-[A-F0-9]+\/agreement$/.test(p)){
    const u=auth(req),o=ownsOrder(p.split('/')[3],u);if(!o.agreement_version)fail(404,'No agreement snapshot for this earlier order.');
    const customer=one('SELECT name,email FROM users WHERE id=?',o.user_id),items=q('SELECT * FROM items WHERE order_id=?',o.id);
    const pdf=agreementPdf(o,customer,items);
    res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="Rent-Eazyy-${o.id}-agreement.pdf"`,'Content-Length':pdf.length,'Cache-Control':'no-store'});return res.end(pdf);
  }
  if(m==='GET'&&p==='/api/admin/settings'){auth(req,'admin');return json(res,getSettings());}
  if(m==='POST'&&p==='/api/admin/settings'){
    auth(req,'admin');
    const b=await body(req);
    const maintenance=b.maintenance===true?1:0;
    const banner=typeof b.banner==='string'?b.banner.trim().slice(0,160):'';
    const raw=b.servicePins===undefined?getSettings().service_pins:Array.isArray(b.servicePins)?b.servicePins.join(','):b.servicePins;
    if(typeof raw!=='string'||raw.length>8000||raw.split(/[\s,]+/).filter(Boolean).some(x=>!/^600\d{3}$/.test(x)))fail(400,'Use six-digit Chennai 600xxx PINs only.');
    const pins=[...new Set(parsePins(raw))];
    if(!pins.length) fail(400,'Add at least one Chennai PIN code.');
    const existing=getSettings();
    const phone=b.support_phone===undefined?existing.support_phone:text(b.support_phone,32,0);
    const email=b.support_email===undefined?existing.support_email:text(b.support_email,120,0);
    const address=b.office_address===undefined?existing.office_address:text(b.office_address,350,0);
    if(phone&&(!/^\+?[0-9][0-9 ()-]*$/.test(phone)||phone.replace(/\D/g,'').length<7||phone.replace(/\D/g,'').length>15))fail(400,'Enter a valid public business phone number.');
    if(email&&!/^[^\s@:?&#/]+@[^\s@:?&#/]+\.[^\s@:?&#/]+$/.test(email))fail(400,'Enter a valid public support email.');
    run('UPDATE settings SET maintenance=?,banner=?,updated=?,service_pins=?,support_phone=?,support_email=?,office_address=? WHERE id=1',maintenance,banner,new Date().toISOString(),pins.join(','),phone,email,address);
    return json(res,{ok:true});
  }

  if(m==='POST'&&p==='/api/quote'){const u=auth(req,'customer');return json(res,priceCart(await body(req),u.id));}
  if(m==='GET'&&p==='/api/admin/coupons'){auth(req,'admin');return json(res,q('SELECT * FROM coupons ORDER BY code'));}
  if(m==='POST'&&p==='/api/admin/coupons'){auth(req,'admin');const b=await body(req),code=text(b.code,24).toUpperCase();if(!/^[A-Z0-9-]+$/.test(code))fail(400,'Invalid coupon code.');tx(()=>{const active=b.active===false?0:1,limit=getSettings().coupon_limit;if(active&&limit&&one('SELECT count(*) AS n FROM coupons WHERE active=1 AND code<>?',code).n>=limit)fail(409,'Active coupon limit reached. Disable another coupon first.');run('INSERT INTO coupons(code,percent,cap,active,customer_limit) VALUES(?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET percent=excluded.percent,cap=excluded.cap,active=excluded.active,customer_limit=excluded.customer_limit',code,integer(b.percent,1,100),integer(b.cap,0,100000),active,integer(b.customer_limit??0,0,1000));});return json(res,{ok:true});}
  if(m==='POST'&&p==='/api/admin/coupon-selection'){auth(req,'admin');const b=await body(req),limit=integer(b.limit,0,1000);if(!Array.isArray(b.activeCodes)||b.activeCodes.length>1000||b.activeCodes.some(x=>typeof x!=='string'))fail(400,'Select valid coupon codes.');const codes=[...new Set(b.activeCodes)];if(limit&&codes.length>limit)fail(400,'Selected coupons exceed the active coupon limit.');tx(()=>{for(const code of codes)if(!one('SELECT code FROM coupons WHERE code=?',code))fail(400,'Unknown coupon code.');run('UPDATE coupons SET active=0');for(const code of codes)run('UPDATE coupons SET active=1 WHERE code=?',code);run('UPDATE settings SET coupon_limit=? WHERE id=1',limit);});return json(res,{ok:true});}
  if(m==='GET'&&p==='/api/emails'){const u=auth(req);return json(res,u.role==='admin'?q('SELECT * FROM email_outbox ORDER BY id DESC LIMIT 100'):q('SELECT e.* FROM email_outbox e JOIN orders o ON o.id=e.order_id WHERE o.user_id=? ORDER BY e.id DESC LIMIT 100',u.id));}
  if(m==='POST'&&p==='/api/admin/test-email'){auth(req,'admin');const b=await body(req),id=integer(b.id,1,Number.MAX_SAFE_INTEGER),e=one('SELECT * FROM email_outbox WHERE id=?',id);if(!e)fail(404,'Email not found.');if(publicDemo&&!hostedTestEmail||!process.env.RESEND_API_KEY||!process.env.EMAIL_TEST_TO||!process.env.EMAIL_FROM)fail(409,'Local test email requires configured Resend credentials and your own test inbox.');if(e.status==='Sent to test inbox')return json(res,{ok:true});if(e.status==='Sending to test inbox')fail(409,'Check provider logs for this pending send.');if(automaticEmailEnabled()){if(e.status==='Sending to test inbox')fail(409,'Send in progress or uncertain. Check Resend logs before retrying.');run("UPDATE email_outbox SET status='Preview' WHERE id=? AND status='Test email failed'",id);await sendOrderTestEmail(e.order_id);if(one('SELECT status FROM email_outbox WHERE id=?',id).status!=='Sent to test inbox')fail(502,'Test email was not accepted. Check provider and test quota.');return json(res,{ok:true});}const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'rent-edunga-'+e.order_id},body:JSON.stringify({from:process.env.EMAIL_FROM,to:[process.env.EMAIL_TEST_TO],subject:'[TEST] '+e.subject,text:e.message}),signal:AbortSignal.timeout(15000)});if(!response.ok)fail(502,'Test email rejected by provider. Check configuration.');run("UPDATE email_outbox SET status='Sent to test inbox' WHERE id=?",id);return json(res,{ok:true});}
  if(m==='GET'&&p==='/api/products')return json(res,q('SELECT * FROM products WHERE active=1 ORDER BY rowid').map(x=>({...x,plans:tenures.map(months=>({months,rate:rate(x.base,months)}))})));
  if(m==='GET'&&p==='/api/reviews')return json(res,q("SELECT r.id,r.product_id,r.rating,r.message,r.created,p.name AS product_name FROM reviews r JOIN products p ON p.id=r.product_id WHERE r.status='Published' AND p.active=1 ORDER BY r.id DESC LIMIT 100"));
  if(m==='GET'&&p==='/api/my-reviews'){const u=auth(req,'customer');return json(res,q('SELECT id,order_id,product_id,rating,message,status,created FROM reviews WHERE user_id=? ORDER BY id DESC',u.id));}
  if(m==='POST'&&p==='/api/reviews'){
    const u=auth(req,'customer'),b=await body(req),o=ownsOrder(text(b.orderId,60),u),id=text(b.productId,50);
    if(!['Confirmed','Dispatched','Active','Return requested','Closed'].includes(o.status))fail(409,'Review available after a confirmed rental order.');
    if(!one('SELECT 1 FROM items WHERE order_id=? AND product_id=?',o.id,id))fail(400,'Product is not in this rental.');
    const rating=integer(b.rating,1,5),message=text(b.message,500,5);
    if(one('SELECT id FROM reviews WHERE order_id=? AND product_id=?',o.id,id))fail(409,'Review already submitted.');
    run('INSERT INTO reviews(user_id,order_id,product_id,rating,message,created) VALUES(?,?,?,?,?,?)',u.id,o.id,id,rating,message,new Date().toISOString());
    return json(res,{ok:true},201);
  }
  if(m==='POST'&&p==='/api/feedback'){
    const u=auth(req,'customer'),b=await body(req);
    if(!['Website','Product selection','Checkout','Delivery / service','Other'].includes(b.kind))fail(400,'Invalid feedback type.');
    if(one('SELECT id FROM feedback WHERE user_id=? AND created>?',u.id,new Date(Date.now()-60000).toISOString()))fail(429,'Please wait a minute before sending another suggestion.');
    run('INSERT INTO feedback(user_id,kind,rating,message,created) VALUES(?,?,?,?,?)',u.id,b.kind,integer(b.rating,1,5),text(b.message,1000,5),new Date().toISOString());
    return json(res,{ok:true},201);
  }
  if(m==='GET'&&p==='/api/admin/reviews'){auth(req,'admin');return json(res,q('SELECT r.*,p.name AS product_name FROM reviews r JOIN products p ON p.id=r.product_id ORDER BY r.id DESC'));}
  if(m==='GET'&&p==='/api/admin/feedback'){auth(req,'admin');return json(res,q('SELECT * FROM feedback ORDER BY id DESC'));}
  if(m==='POST'&&/^\/api\/admin\/(reviews|feedback)\/\d+$/.test(p)){
    auth(req,'admin');
    const b=await body(req),[, , ,table,id]=p.split('/');
    const allowed=table==='reviews'?['Published','Hidden','Pending']:['New','Read'];
    if(!allowed.includes(b.status))fail(400,'Invalid status.');
    if(!run(`UPDATE ${table} SET status=? WHERE id=?`,b.status,Number(id)).changes)fail(404,'Entry not found.');
    return json(res,{ok:true});
  }
  if(m==='GET'&&p==='/api/me')return json(res,{user:session(req)});
  if(m==='POST'&&['/api/cart/validate','/api/delivery/preview'].includes(p)){const u=session(req);if(u&&u.role!=='customer')fail(403,'Use a customer account to rent.');const b=await body(req);if(!serviceable(b.pin))fail(400,'Sorry, service is not available for this PIN. Enter a serviceable Chennai PIN.');const quote=priceCart({...b,coupon:''});return json(res,{...quote,pin:b.pin,...(p==='/api/delivery/preview'?{address:text(b.address,250,8),location:deliveryLocation(b)}:{})});}
  if(m==='POST'&&p==='/api/checkout/validate'){const u=auth(req,'customer');const b=await body(req);if(!serviceable(b.pin))fail(400,'Delivery is not available for this PIN.');return json(res,{...priceCart(b,u.id),address:text(b.address,250,8),pin:b.pin,location:deliveryLocation(b)});}
  if(m==='GET'&&p==='/api/serviceability'){const pin=url.searchParams.get('pin');return json(res,{serviceable:serviceable(pin),city:'Chennai',note:'Configured Chennai coverage list for this demo.'});}
  if(m==='GET'&&p==='/api/payment-config')return json(res,{provider:razorpayEnabled?'razorpay':'mock',razorpayEnabled,keyId:razorpayEnabled?process.env.RAZORPAY_KEY_ID:'',currency:'INR'});
  if(m==='GET'&&p==='/api/admin/payments'){auth(req,'admin');return json(res,q('SELECT id,provider,method,amount,status,created,gateway_order,payment_ref,order_id FROM payment_attempts ORDER BY created DESC LIMIT 200'));}
  if(m==='POST'&&p==='/api/payments/create-order'){
    const u=auth(req,'customer'),b=await body(req),quote=makeQuote(b,u.id);
    const id='PAY-'+randomBytes(12).toString('hex');
    const cod=b.method==='Cash on delivery';
    const method=cod?'Cash on delivery':razorpayEnabled?'Razorpay Test':(['Test UPI','Test Card','Test NetBanking'].includes(b.method)?b.method:'Test UPI');
    const provider=cod?'cod':razorpayEnabled?'razorpay':'mock',amount=quote.due*100;
    let gateway=null;
    if(provider==='razorpay'){const r=await gatewayRequest('/orders',{amount,currency:'INR',receipt:id});if(!r.id||r.amount!==amount||r.currency!=='INR')fail(502,'Unexpected gateway order.');gateway=r.id;}
    run('INSERT INTO payment_attempts(id,user_id,provider,method,amount,quote,status,created,gateway_order) VALUES(?,?,?,?,?,?,?,?,?)',id,u.id,provider,method,amount,JSON.stringify(quote),'Pending',Date.now(),gateway);
    return json(res,{attemptId:id,provider,method,amount:amount/100,currency:'INR',keyId:razorpayEnabled?process.env.RAZORPAY_KEY_ID:'',orderId:gateway,monthly:quote.monthly,installation:quote.installation,discount:quote.discount},201);
  }
  if(m==='POST'&&p==='/api/payments/verify'){
    const u=auth(req,'customer'),b=await body(req),id=text(b.attemptId,80);
    let a=one('SELECT * FROM payment_attempts WHERE id=? AND user_id=?',id,u.id);
    if(!a)fail(404,'Payment attempt not found.');
    if(a.order_id&&['Succeeded','COD pending','COD received'].includes(a.status)){await sendOrderTestEmail(a.order_id).catch(()=>console.warn('Order confirmed; email status requires review.'));return json(res,paymentResult(a));}
    if(a.status!=='Pending')fail(409,'This attempt is no longer pending.');
    let ref;
    if(a.provider==='cod'){if(getSettings().maintenance)fail(503,'Store is under maintenance.');ref='COD-'+randomBytes(12).toString('hex');}
    else if(a.provider==='mock'){
      if(!['success','failure','cancel'].includes(b.outcome))fail(400,'Choose a mock outcome.');
      if(b.outcome!=='success'){run("UPDATE payment_attempts SET status=? WHERE id=? AND status='Pending'",b.outcome==='failure'?'Failed':'Cancelled',id);return json(res,{status:b.outcome==='failure'?'Failed':'Cancelled'});}
      if(getSettings().maintenance)fail(503,'Store is under maintenance.');
      ref='TESTPAY-'+randomBytes(12).toString('hex');
    }else{
      if(!razorpayEnabled)fail(409,'Razorpay test mode is not enabled.');
      const paymentId=text(b.razorpay_payment_id,80),signature=text(b.razorpay_signature,200);
      if(b.razorpay_order_id!==a.gateway_order||!/^pay_[A-Za-z0-9]+$/.test(paymentId)||! /^[a-f0-9]{64}$/i.test(signature))fail(400,'Invalid gateway response.');
      const expected=createHmac('sha256',process.env.RAZORPAY_KEY_SECRET).update(a.gateway_order+'|'+paymentId).digest();
      if(!timingSafeEqual(expected,Buffer.from(signature,'hex')))fail(400,'Payment signature verification failed.');
      const r=await gatewayRequest('/payments/'+paymentId);
      if(r.id!==paymentId||r.order_id!==a.gateway_order||r.amount!==a.amount||r.currency!=='INR'||r.status!=='captured'||r.captured!==true)fail(409,'Payment is not captured or does not match the order. Check the test dashboard before retrying.');
      ref=paymentId;
    }
    try{const result=tx(()=>finalizePayment(id,u,ref));await sendOrderTestEmail(result.id).catch(()=>console.warn('Order confirmed; email status requires review.'));return json(res,result,201);}catch(e){
      if(e.status===409&&a.provider==='razorpay')run("UPDATE payment_attempts SET status='Needs review',payment_ref=? WHERE id=? AND status='Pending'",ref,id);
      throw e;
    }
  }
  if(m==='GET'&&p==='/api/my-payments'){const u=auth(req,'customer');return json(res,q('SELECT id,provider,method,amount,status,created,order_id,payment_ref FROM payment_attempts WHERE user_id=? ORDER BY created DESC LIMIT 50',u.id));}
  if(m==='POST'&&p==='/api/sms/request'){
    if(!smsTestEnabled)fail(403,'SMS trial is not configured.');limit(req);const b=await body(req),phone=text(b.mobile,13,13);
    if(phone!==smsTestPhone)fail(403,'SMS trial is restricted to the approved test number.');
    const u=one("SELECT id,mobile FROM users WHERE email=? AND role='customer' AND blocked=0",smsTestEmail);
    if(!u||u.mobile&&u.mobile!==phone||one('SELECT id FROM users WHERE mobile=? AND id<>?',phone,u?.id||0))fail(409,'Register the configured test customer first, using a fresh test email.');
    const key='sms:'+phone+':'+u.id,id=randomBytes(18).toString('hex');testSendQuota('sms-trial:'+phone,5,60000);
    const v=await twilioVerify('Verifications',{To:phone,Channel:'sms'});if(v.status!=='pending'||v.to!==phone||!/^VE[a-f0-9]{32}$/i.test(v.sid||''))fail(502,'Unexpected SMS provider response.');
    tx(()=>{run('DELETE FROM otp_challenges WHERE expires<? OR mobile=?',Date.now(),key);run('INSERT INTO otp_challenges(id,mobile,code_hash,expires) VALUES(?,?,?,?)',id,key,v.sid,Date.now()+300000);});
    return json(res,{challengeId:id,delivery:'test-sms',expiresIn:300});
  }
  if(m==='POST'&&p==='/api/sms/verify'){
    if(!smsTestEnabled)fail(403,'SMS trial is not configured.');limit(req);const b=await body(req),id=text(b.challengeId,60),code=text(b.code,6,6);if(!/^\d{6}$/.test(code))fail(400,'Enter a six-digit code.');
    const u=one("SELECT * FROM users WHERE email=? AND role='customer' AND blocked=0",smsTestEmail);if(!u||u.mobile&&u.mobile!==smsTestPhone)fail(400,'Test account unavailable.');
    const key='sms:'+smsTestPhone+':'+u.id;
    const c=tx(()=>{const row=one('SELECT * FROM otp_challenges WHERE id=? AND mobile=?',id,key);if(!row||row.expires<Date.now()||row.attempts>=5||!/^VE[a-f0-9]{32}$/i.test(row.code_hash))fail(400,'SMS code expired or too many attempts.');run('UPDATE otp_challenges SET attempts=attempts+1 WHERE id=?',id);return row;});
    const v=await twilioVerify('VerificationCheck',{VerificationSid:c.code_hash,Code:code});if(v.status!=='approved'||v.to!==smsTestPhone)fail(400,'Incorrect or expired SMS code.');
    tx(()=>{if(!run('DELETE FROM otp_challenges WHERE id=? AND mobile=? AND expires>?',id,key,Date.now()).changes)fail(400,'SMS code expired or already used.');const fresh=one("SELECT * FROM users WHERE id=? AND email=? AND role='customer' AND blocked=0",u.id,smsTestEmail);if(!fresh||fresh.mobile&&fresh.mobile!==smsTestPhone)fail(403,'Test account unavailable.');run('UPDATE users SET mobile=? WHERE id=?',smsTestPhone,u.id);});cookie(res,u.id);
    return json(res,{user:{id:u.id,name:u.name,email:u.email,role:u.role,mobile:smsTestPhone,first_name:u.first_name,last_name:u.last_name,contact_phone:u.contact_phone}});
  }
  if(m==='POST'&&p==='/api/otp/request'){
    if(publicDemo&&!hostedTestEmail)fail(403,'Local demo OTP only. No SMS provider is configured.');
    limit(req);const b=await body(req),mobile=b.email?'email:'+text(b.email,120).toLowerCase():text(b.mobile,10,10);
    if(!/^000000\d{4}$/.test(mobile)&&!/^email:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mobile))fail(400,'Use a fictional mobile or demo email.');
    if(publicDemo){if(!mobile.startsWith('email:')||mobile.slice(6)!==process.env.EMAIL_TEST_TO.toLowerCase())fail(403,'Hosted OTP is limited to the approved test inbox.');if(!one("SELECT id FROM users WHERE email=? AND role='customer' AND blocked=0",mobile.slice(6)))fail(400,'Register the approved test email first.');const now=Date.now();if(one('SELECT count(*) AS n FROM otp_send_log WHERE recipient=? AND created>?',mobile,now-60000).n||one('SELECT count(*) AS n FROM otp_send_log WHERE recipient=? AND created>?',mobile,now-86400000).n>=10)fail(429,'Test OTP rate limit reached.');run('DELETE FROM otp_send_log WHERE created<?',now-86400000);run('INSERT INTO otp_send_log VALUES(?,?,?)',randomBytes(12).toString('hex'),mobile,now);}
    const code=String(randomInt(100000,1000000)),id=randomBytes(18).toString('hex');
    run('DELETE FROM otp_challenges WHERE expires<? OR mobile=?',Date.now(),mobile);
    run('INSERT INTO otp_challenges(id,mobile,code_hash,expires) VALUES(?,?,?,?)',id,mobile,hashPassword(code),Date.now()+300000);
    if(mobile.startsWith('email:')&&process.env.EMAIL_TEST_TO&&mobile.slice(6)===process.env.EMAIL_TEST_TO.toLowerCase()&&process.env.RESEND_API_KEY&&process.env.EMAIL_FROM){
      try{const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:process.env.EMAIL_FROM,to:[process.env.EMAIL_TEST_TO],subject:'[TEST] Rent Eazyy sign-in code',text:'Your Rent Eazyy test login code is '+code+'. It expires in five minutes. Do not share it.'}),signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('Email rejected');}catch{run('DELETE FROM otp_challenges WHERE id=?',id);fail(502,'Test OTP email could not be sent. Check provider settings.');}
      return json(res,{challengeId:id,delivery:'test-email',expiresIn:300});
    }
    return json(res,{challengeId:id,demoCode:code,expiresIn:300});
  }
  if(m==='POST'&&p==='/api/otp/verify'){
    if(publicDemo&&!hostedTestEmail)fail(403,'Local demo OTP only.');
    limit(req);const b=await body(req),id=text(b.challengeId,60),code=text(b.code,6,6);
    const c=one('SELECT * FROM otp_challenges WHERE id=?',id);
    if(!c||publicDemo&&c.mobile!=='email:'+process.env.EMAIL_TEST_TO.toLowerCase()||c.expires<Date.now()||c.attempts>=5)fail(400,'OTP expired or too many attempts. Request a new code.');
    run('UPDATE otp_challenges SET attempts=attempts+1 WHERE id=?',id);
    if(!verify(code,c.code_hash))fail(400,'Incorrect demo OTP.');
    const u=c.mobile.startsWith('email:')?one('SELECT * FROM users WHERE email=?',c.mobile.slice(6)):one('SELECT * FROM users WHERE mobile=?',c.mobile);
    if(!u||u.role!=='customer'||u.blocked)fail(401,'Create a demo customer account with this mobile first.');
    run('DELETE FROM otp_challenges WHERE id=?',id);cookie(res,u.id);
    return json(res,{user:{id:u.id,name:u.name,email:u.email,role:u.role,mobile:u.mobile,first_name:u.first_name,last_name:u.last_name,contact_phone:u.contact_phone}});
  }
  if(m==='POST'&&['/api/register','/api/login'].includes(p)){
    limit(req);const b=await body(req),password=text(b.password,128,8);
    const mobile=b.mobile?text(b.mobile,10,10):null;
    if(publicDemo&&mobile)fail(400,'Use email sign-in on the hosted demo.');
    if(mobile&&!/^000000\d{4}$/.test(mobile))fail(400,'Use a fictional mobile beginning 000000 (demo only).');
    let email=b.email?text(b.email,120).toLowerCase():null;if(p.endsWith('login')&&['admin@renteazyy.demo','customer@renteazyy.demo'].includes(email))email=email.replace('@renteazyy.demo','@rentedunga.demo');
    if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail(400,'Enter a valid demo email.');
    if(!email&&!mobile)fail(400,'Enter email or demo mobile.');
    let u=email?one('SELECT * FROM users WHERE email=?',email):one('SELECT * FROM users WHERE mobile=?',mobile);
    if(p.endsWith('register')){
      if(['admin@renteazyy.demo','customer@renteazyy.demo','agent@renteazyy.demo','admin@rentedunga.demo','customer@rentedunga.demo'].includes(email))fail(409,'This email is reserved for a demo or staff account. Please use your own email to register.');
      if(getSettings().maintenance)fail(503,'Store is under maintenance.');
      if(u||mobile&&one('SELECT id FROM users WHERE mobile=?',mobile))fail(409,'An account already exists with these details. Please sign in.');
      // Contact numbers are not OTP identities. Keep the local fictional mobile flow separate.
      const first=email?text(b.firstName,35):null,last=email?text(b.lastName,35):null;
      const contact=email?text(b.contactPhone,24).replace(/[\s()-]/g,''):null;
      if(contact&&!/^(?:\+91)?[6-9]\d{9}$/.test(contact))fail(400,'Enter a valid 10-digit Indian mobile number.');
      const phone=contact?(contact.startsWith('+91')?contact:'+91'+contact):null;
      const name=email?first+' '+last:text(b.name,70),storedEmail=email||mobile+'@mobile.rentedunga.invalid';
      let r;try{r=run('INSERT INTO users(email,name,password,mobile,first_name,last_name,contact_phone) VALUES(?,?,?,?,?,?,?)',storedEmail,name,hashPassword(password),mobile,first,last,phone);}catch(e){if(e.status===409||String(e.message).includes('UNIQUE constraint failed'))fail(409,'An account already exists with these details. Please sign in.');throw e;}
      u=one('SELECT * FROM users WHERE id=?',r.lastInsertRowid);
    }else if(!u||!verify(password,u.password))fail(401,'Incorrect credentials.');
    if(u.blocked)fail(403,'Account access is disabled. Contact support.');
    if(p.endsWith('login')&&b.staffOnly===true&&!['admin','agent'].includes(u.role))fail(403,'Staff access requires an authorized staff account.');
    cookie(res,u.id);return json(res,{user:{id:u.id,name:u.name,email:u.email,role:u.role,mobile:u.mobile,first_name:u.first_name,last_name:u.last_name,contact_phone:u.contact_phone}});
  }
  if(m==='POST'&&p==='/api/logout'){
    const raw=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('re_session='))?.slice(11);
    if(raw)run('DELETE FROM sessions WHERE token=?',tokenHash(raw));
    res.setHeader('Set-Cookie','re_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax'+(publicDemo?'; Secure':''));
    return json(res,{ok:true});
  }
  if(m==='GET'&&p==='/api/orders')return json(res,getOrders(auth(req)));
  if(m==='POST'&&['/api/orders','/api/payments/mock'].includes(p))fail(409,'Use the payment create and verify workflow.');
  if(m==='POST'&&/^\/api\/admin\/orders\/[A-Z0-9-]+\/location$/.test(p)){
    const u=auth(req,'admin'),b=await body(req),id=p.split('/')[4],o=ownsOrder(id,u);
    if(['Closed','Cancelled'].includes(o.status))fail(409,'Order is closed or cancelled.');
    const lat=b.lat,lon=b.lon;
    if(typeof lat!=='number'||typeof lon!=='number'||!Number.isFinite(lat)||!Number.isFinite(lon)||lat<12.8||lat>13.3||lon<79.9||lon>80.4)fail(400,'Enter demo coordinates within the Chennai region.');
    run('UPDATE orders SET location_lat=?,location_lon=?,location_label=?,location_updated=? WHERE id=?',lat,lon,text(b.label,250),new Date().toISOString(),id);
    return json(res,{ok:true});
  }
  const match=p.match(/^\/api\/orders\/([A-Z0-9-]+)\/(cancel|pay|status)$/);
  if(m==='POST'&&match){
    const u=auth(req),b=await body(req);
    const [,id,action]=match;
    return json(res,tx(()=>{
      const o=ownsOrder(id,u);
      if(action==='cancel'){
        if(u.role!=='customer'||o.status!=='Confirmed')fail(409,'Only confirmed, undispatched orders can be cancelled.');
        release(id,u.id); run('UPDATE orders SET status=? WHERE id=?','Cancelled',id);
      }else if(action==='pay'){
        if(u.role!=='customer'||o.status!=='Active'||b.demoPayment!==true)fail(409,'Active order and demo confirmation required.');
        const max=one('SELECT MIN(months) n FROM items WHERE order_id=?',id).n;
        if(o.bills>=max)fail(409,'Demo billing limit reached for shortest plan.');
        run('UPDATE orders SET bills=bills+1 WHERE id=?',id);
      }else{
        if(u.role!=='admin')fail(403,'Admin only.');
        const next={Confirmed:['Dispatched','Cancelled'],Dispatched:['Active'],Active:['Return requested'], 'Return requested':['Closed']}[o.status]||[];
        if(!next.includes(b.status))fail(409,'Invalid status transition.');
        if(['Closed','Cancelled'].includes(b.status))release(id,u.id);
        if(b.status==='Active'){if(o.payment_status==='COD pending')fail(409,'Record COD receipt before completing installation.');run('UPDATE orders SET activated_at=? WHERE id=?',new Date().toISOString(),id);run("UPDATE assets SET status='Rented' WHERE order_id=?",id);}run('UPDATE orders SET status=? WHERE id=?',b.status,id);run('INSERT INTO operation_events(order_id,actor_id,status,created) VALUES(?,?,?,?)',id,u.id,b.status,new Date().toISOString());
      }
      return {ok:true};
    }));
  }
  if(m==='GET'&&p==='/api/tickets'){
    const u=auth(req);
    return json(res,u.role==='admin'?q('SELECT * FROM tickets ORDER BY id DESC'):q('SELECT * FROM tickets WHERE user_id=? ORDER BY id DESC',u.id));
  }
  if(m==='POST'&&p==='/api/tickets'){
    const u=auth(req,'customer'),b=await body(req),o=ownsOrder(text(b.orderId,60),u);
    if(o.status!=='Active')fail(409,'Support requests require an active rental.');
    if(!['Maintenance','Return','Relocation','Upgrade'].includes(b.kind))fail(400,'Invalid request type.');
    tx(()=>{
      run('INSERT INTO tickets(user_id,order_id,kind,message,created) VALUES(?,?,?,?,?)',u.id,o.id,b.kind,text(b.message,500),new Date().toISOString());
      if(b.kind==='Return')run('UPDATE orders SET status=? WHERE id=?','Return requested',o.id);
    });
    return json(res,{ok:true},201);
  }
  if(m==='POST'&&/^\/api\/admin\/tickets\/\d+$/.test(p)){
    auth(req,'admin'); const b=await body(req);
    if(!['Open','Resolved'].includes(b.status))fail(400,'Invalid status.');
    if(!run('UPDATE tickets SET status=? WHERE id=?',b.status,Number(p.split('/').pop())).changes)fail(404,'Ticket not found.');
    return json(res,{ok:true});
  }
  if(m==='GET'&&p==='/api/admin/products'){auth(req,'admin');return json(res,q('SELECT * FROM products ORDER BY rowid'));}
  if(m==='POST'&&p==='/api/admin/inventory-status'){const u=auth(req,'admin'),b=await body(req),id=text(b.id,40);if(typeof b.paused!=='boolean')fail(400,'Select a booking status.');return json(res,tx(()=>{const pr=one('SELECT * FROM products WHERE id=?',id);if(!pr)fail(404,'Product not found.');run('UPDATE products SET paused=? WHERE id=?',b.paused?1:0,id);auditStock(id,u.id,b.paused?'Bookings paused':'Bookings reopened',pr.stock);return {ok:true};}));}
  if(m==='POST'&&p==='/api/admin/products'){
    const u=auth(req,'admin');
    const b=await body(req);
    const id=text(b.id,40);
    if(!/^[a-z0-9-]+$/.test(id))fail(400,'Use a lowercase product slug.');
    const name=text(b.name,90),rawCat=text(b.category,40),cat=one('SELECT category FROM products WHERE lower(category)=lower(?) LIMIT 1',rawCat)?.category||rawCat,base=integer(b.base,1,100000),stock=integer(b.stock,0,10000),desc=text(b.description,500),room=text(b.room,60);
    if(!/^[\p{L}\p{N}][\p{L}\p{N} &-]{0,39}$/u.test(cat)||cat.toLowerCase()==='all')fail(400,'Enter a valid category name.');
    const brand=text(b.brand,60),option=text(b.option,40),model=text(b.model,90),spec=text(b.spec,150);
    if((cat==='AC'&&!['1 ton','1.5 ton','2 ton'].includes(option))||(cat==='Water purifiers'&&!['RO + UV','UV / UV + UF'].includes(option)))fail(400,'Invalid capacity or purification type.');
    let source=''; if(b.source){source=text(b.source,500); try{const u=new URL(source); if(u.protocol!=='https:') throw Error();}catch{fail(400,'Use an HTTPS manufacturer URL.');}}
    const image=validateImage(b.image||'');
    tx(()=>{const previous=one('SELECT * FROM products WHERE id=?',id);if(stock>(previous?.stock||0))fail(400,'Register new physical assets and mark them ready to increase inventory.');if(previous&&stock<previous.stock&&(!b.reason||typeof b.reason!=='string'||b.reason.trim().length<3))fail(400,'Enter a reason for the legacy stock correction.');if(stock<trackedAvailable(id))fail(409,'Available stock cannot be below registered available assets.');run('INSERT INTO products(id,name,category,base,stock,description,room,active) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,category=excluded.category,base=excluded.base,stock=excluded.stock,description=excluded.description,room=excluded.room,active=excluded.active',id,name,cat,base,stock,desc,room,b.active===false?0:1);
    run('UPDATE products SET brand=?,option=?,model=?,spec=?,source=?,image=? WHERE id=?',brand,option,model,spec,source,image,id);
    const old=one('SELECT * FROM products WHERE id=?',id);const featured=b.featured===undefined?old.featured:b.featured;if(!['','Recommended','Popular'].includes(featured))fail(400,'Invalid badge.');
    run('UPDATE products SET paused=?,featured=?,install_assisted=?,install_own=? WHERE id=?',b.paused===undefined?old.paused:b.paused===true?1:0,featured,integer(b.install_assisted??old.install_assisted,0,100000),integer(b.install_own??old.install_own,0,100000),id);if(!previous||stock!==previous.stock||previous?.paused!==(b.paused===undefined?old.paused:b.paused?1:0))auditStock(id,u.id,'Inventory edit',previous?.stock||0,String(b.reason||'Catalogue update').slice(0,200));});
    return json(res,{ok:true});
  }
  fail(404,'API endpoint not found.');
}

const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.json':'application/json','.ico':'image/x-icon'};
function serve(req,res,url){
  if(req.method!=='GET'&&req.method!=='HEAD')fail(405,'Method not allowed.');
  let pathname=decodeURIComponent(url.pathname);
  let base=offline?root:path.join(root,'dist'),relative=pathname.replace(/^\/+/, '');
  if(/^images\/[a-z0-9-]+\.(svg|png|jpg|jpeg|webp)$/.test(relative)){base=path.join(root,'public');const f=path.join(base,relative);if(existsSync(f)){res.writeHead(200,{'Content-Type':mime[path.extname(f)],'Cache-Control':'no-cache'});return res.end(req.method==='HEAD'?undefined:readFileSync(f));}base=offline?root:path.join(root,'dist');}
  const spa=/^(?:staff|products(?:\/[a-z0-9-]+)?|bag|checkout(?:\/(?:delivery|payment|confirmation))?|account|compare|business)\/?$/.test(relative);
  if(offline){
    if(!relative||spa)relative='offline/index.html';
    else if(relative.startsWith('images/'))relative='public/'+relative;
    else if(!['src/app.js','src/style.css','offline/main.js','offline/react.min.js','offline/react-dom.min.js'].includes(relative))fail(404,'Not found.');
  }else if(!relative||spa) relative='index.html';
  let f=path.resolve(base,relative);
  if(!f.startsWith(base+path.sep)||!existsSync(f)||!statSync(f).isFile())fail(404,'Not found.');
  if(offline&&relative.startsWith('public/images/')&&!/^public\/images\/[a-z0-9-]+\.(svg|png|jpg|jpeg|webp)$/.test(relative))fail(404,'Not found.');
  res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream','Cache-Control':'no-cache'});
  res.end(req.method==='HEAD'?undefined:readFileSync(f));
}

const server=http.createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options','DENY');
  if(publicDemo)res.setHeader('Strict-Transport-Security','max-age=31536000');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' https://checkout.razorpay.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' https://*.razorpay.com; frame-src https://api.razorpay.com https://checkout.razorpay.com https://www.openstreetmap.org; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try{
    const url=new URL(req.url,'http://localhost');
    if(url.pathname.startsWith('/api/')) await api(req,res,url); else serve(req,res,url);
  }catch(e){
    if(!e.status)console.error(e);
    if(!res.headersSent)json(res,{error:e.status?e.message:'Unexpected server error.'},e.status||500); else res.end();
  }
});
server.listen(port,host,()=>console.log(`Rent Eazyy running: http://${host}:${server.address().port} (${offline?'offline local preview':'React production build'})`));
