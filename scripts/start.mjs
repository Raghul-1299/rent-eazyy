import {existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
if(process.argv.includes('--local-test')){
  // Never load live .env or use a live database for the one-click local test.
  Object.assign(process.env,{
    PORT:process.env.RENT_EAZYY_LOCAL_PORT||'3027',HOST:'127.0.0.1',PUBLIC_DEMO:'0',
    PAYMENT_PROVIDER:'mock',DATABASE_URL:'',DB_PATH:path.join(root,'data','v222-local.sqlite'),
    ADMIN_PASSWORD:'AdminDemo123!',ENABLE_TEST_SMS:'0',ENABLE_AUTO_TEST_EMAIL:'0',ENABLE_HOSTED_TEST_EMAIL:'0',
    RESEND_API_KEY:'',EMAIL_TEST_TO:'',EMAIL_FROM:'',GEOAPIFY_API_KEY:'',TWILIO_AUTH_TOKEN:''
  });
}else{
  const env=path.join(root,'.env');
  if(existsSync(env))process.loadEnvFile(env);
}
await import('../server/index.js');
