// Safe read-only smoke load against a local, disposable demo. Not a production capacity test.
import {performance} from 'node:perf_hooks';
const url=new URL(process.argv[2]||'http://127.0.0.1:3009');
if(!['localhost','127.0.0.1'].includes(url.hostname))throw Error('Local host only');
const concurrency=Number(process.argv[3]||25),count=Number(process.argv[4]||250);
if(!Number.isInteger(concurrency)||concurrency<1||concurrency>100||!Number.isInteger(count)||count<concurrency||count>5000)throw Error('Use concurrency 1–100 and up to 5000 requests.');
let cursor=0,failed=0;const times=[];const start=performance.now();
await Promise.all(Array.from({length:concurrency},async()=>{while(cursor++<count){let t=performance.now();try{const r=await fetch(new URL('/api/products',url),{signal:AbortSignal.timeout(10000)});const x=await r.json();if(!r.ok||!Array.isArray(x))failed++;}catch{failed++;}times.push(performance.now()-t);}}));
times.sort((a,b)=>a-b);console.log(JSON.stringify({requests:times.length,concurrency,failed,seconds:+((performance.now()-start)/1000).toFixed(2),p50_ms:+times[Math.floor(times.length*.5)].toFixed(1),p95_ms:+times[Math.min(times.length-1,Math.ceil(times.length*.95)-1)].toFixed(1)},null,2));if(failed)process.exitCode=1;
