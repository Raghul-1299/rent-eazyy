import {DatabaseSync} from 'node:sqlite';
import {Worker,MessageChannel,receiveMessageOnPort} from 'node:worker_threads';
import {translate} from './postgres-dialect.js';
export function openDatabase(file,url){
 if(!url)return new DatabaseSync(file);
 let parsed;try{parsed=new URL(url);}catch{throw Error('DATABASE_URL is invalid. Check the connection string without printing its credentials.');}if(!['postgres:','postgresql:'].includes(parsed.protocol))throw Error('DATABASE_URL must be a PostgreSQL connection string');
 // Neon uses public CA certificates. Never turn off TLS verification.
 if(!['localhost','127.0.0.1','::1','[::1]'].includes(parsed.hostname))parsed.searchParams.set('sslmode','verify-full');
 const {port1,port2}=new MessageChannel(),signal=new SharedArrayBuffer(4),state=new Int32Array(signal);
 const worker=new Worker(new URL('./postgres-worker.js',import.meta.url),{workerData:{port:port2,signal,url:parsed.toString()},transferList:[port2]});
 worker.unref();port1.unref();
 function send(sql,args=[],mode='query'){
  Atomics.store(state,0,0);port1.postMessage({sql,args,mode});
  if(Atomics.wait(state,0,0,45000)==='timed-out'){console.error('PostgreSQL worker timed out. Stopping to avoid uncertain writes.');process.exit(1);}
  const result=receiveMessageOnPort(port1)?.message;
  if(!result?.ok){const err=new Error('PostgreSQL request failed'+(result?.code?' ('+result.code+')':''));if(result?.code==='23505')err.status=409;throw err;}
  return result;
 }
 function query(s,a=[]){const t=translate(s);return send(t.sql,t.args||a);}
 return {exec(s){if(s==='BEGIN IMMEDIATE')return send('',[],'begin');if(s==='COMMIT')return send('',[],'commit');if(s==='ROLLBACK')return send('',[],'rollback');return query(s);},prepare(s){return {all(...a){return query(s,a).rows;},get(...a){return query(s,a).rows[0];},run(...a){return query(s,a);}};}};
}
