import {workerData} from 'node:worker_threads';
import pg from 'pg';
const {port,signal,url}=workerData;const state=new Int32Array(signal);
pg.types.setTypeParser(20,v=>{const n=Number(v);if(!Number.isSafeInteger(n))throw Error('Integer out of range');return n;});
let client=null, inTx=false, broken=false;
async function connect(){
 if(client&&!broken)return;
 if(inTx)throw Error('Database connection lost during transaction');
 if(client)await client.end().catch(()=>{});
 const next=new pg.Client({connectionString:url,connectionTimeoutMillis:15000,statement_timeout:15000,query_timeout:20000});
 next.on('error',()=>{broken=true;});await next.connect();client=next;broken=false;
}
port.on('message',async ({sql,args,mode})=>{
 try{
  if(mode==='rollback'&&broken){inTx=false;throw Error('Transaction connection lost');}
  await connect();let r;
  if(mode==='begin'){await client.query('BEGIN');inTx=true;await client.query('SELECT pg_advisory_xact_lock(17317017)');r={rows:[],rowCount:0};}
  else if(mode==='commit'||mode==='rollback'){r=await client.query(mode==='commit'?'COMMIT':'ROLLBACK');inTx=false;}
  else r=await client.query(sql,args.length?args:undefined);
  port.postMessage({ok:true,rows:r.rows||[],changes:r.rowCount||0,lastInsertRowid:r.rows?.[0]?.id});
 }catch(e){if(mode==='rollback')inTx=false;port.postMessage({ok:false,code:e.code||'',message:String(e.message||'PostgreSQL request failed').slice(0,200)});}
 finally{Atomics.store(state,0,1);Atomics.notify(state,0);}
});
