// C8: one real test message, sent by the owner on purpose, to the configured sender address itself (never to anyone else).
// Prints only "delivered" or a failure category. It never prints the address, the password or the server reply.
import '../config/env.js';   // loads backend/.env for the owner's run; values are never printed
import {randomUUID} from 'node:crypto';
import {securityEmailConfig,EmailDeliveryFailure} from './security-email.js';
import {smtpSecurityEmailProvider} from './smtp-provider.js';
try{
 if(process.argv.slice(2).join(' ')!=='--send-test-to-self')throw Error('Explicit --send-test-to-self required.');
 const config=securityEmailConfig(process.env);if(!config?.smtp)throw Error('SMTP mode is not configured.');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),config.timeoutMs);
 try{
  await smtpSecurityEmailProvider(config.smtp).send({idempotencyKey:randomUUID(),from:config.from,to:config.from,subject:'AI Health Wallet e-mail check',
   text:'This is a test message from the AI Health Wallet e-mail check. It contains no patient data.'},controller.signal);
 }finally{clearTimeout(timer);}
 console.log('delivered');
}catch(error){
 console.error(error instanceof EmailDeliveryFailure?'E-mail check failed: '+error.category+(error.transient?' (may work if retried).':'.'):'E-mail check unavailable; configuration is missing or invalid.');
 process.exitCode=1;
}
