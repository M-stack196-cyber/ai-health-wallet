import {connect as tlsConnect} from 'node:tls';
import {connect as netConnect,type Socket} from 'node:net';
import {EmailDeliveryFailure,type ProviderMessage,type SecurityEmailProvider} from './security-email.js';

/**
 * C8: minimal SMTP sender for the security e-mails (verification, reset, guardian invitation, doctor code). OWNER-DECIDED DEMO provider,
 * not an approval of any provider for real patients. Implicit TLS (port 465) with certificate checks is the only way to reach a
 * remote host; plain TCP is accepted for a literal loopback host only, so tests can use a local fake server.
 * The password is used for the login only. It is never put in a message, an error or a log. Failures are reported as categories.
 */
export interface SmtpConfig {host:string;port:number;tls:boolean;user:string;password:string;}
const MAX_REPLY=4096,ADDRESS=/^[^\s<>"\r\n,;:\\]+@[^\s<>"\r\n,;:\\]+$/;
const failure=(category:'transport'|'timeout'|'rejected'|'invalid_receipt',transient:boolean)=>new EmailDeliveryFailure(category,transient);

/** Reads SMTP replies. A reply may have many lines; it ends at the first line whose fourth character is a space. */
function reader(socket:Socket){
 let buffer='';const waiting:{resolve:(r:{code:number;text:string})=>void;reject:(e:Error)=>void}[]=[];let broken:Error|undefined;
 const lines:string[]=[];
 const settle=()=>{
  let end;
  while(waiting.length&&(end=lines.findIndex(l=>/^\d{3} /.test(l)||/^\d{3}$/.test(l)))>=0){
   const reply=lines.splice(0,end+1),next=waiting.shift()!;
   next.resolve({code:Number(reply[reply.length-1].slice(0,3)),text:reply.join('\n')});
  }
  if(broken)while(waiting.length)waiting.shift()!.reject(broken);
 };
 socket.on('data',chunk=>{
  buffer+=chunk.toString('latin1');
  if(buffer.length>MAX_REPLY*4){broken=failure('invalid_receipt',false);socket.destroy();}
  let at;while((at=buffer.indexOf('\r\n'))>=0){lines.push(buffer.slice(0,at));buffer=buffer.slice(at+2);}
  if(lines.join('').length>MAX_REPLY){broken=failure('invalid_receipt',false);socket.destroy();}
  settle();
 });
 socket.on('error',()=>{broken??=failure('transport',true);settle();});
 socket.on('close',()=>{broken??=failure('transport',true);settle();});
 return ()=>new Promise<{code:number;text:string}>((resolve,reject)=>{waiting.push({resolve,reject});settle();});
}
/** 2xx and 3xx are fine. 4xx may work later. 5xx will not, so a wrong password or a refused address is not retried. */
function expect(reply:{code:number},ok:number[]){
 if(ok.includes(reply.code))return;
 throw failure('rejected',reply.code>=400&&reply.code<500);
}
export function smtpMessageText(message:ProviderMessage,messageId:string,now=new Date()){
 for(const value of [message.from,message.to])if(!ADDRESS.test(value)||value.length>254)throw failure('rejected',false);
 if(/[\r\n]/.test(message.subject)||message.subject.length>200||message.text.length>4096||/[^\x00-\x7f]/.test(message.subject))throw failure('rejected',false);
 const body=message.text.replace(/\r?\n/g,'\r\n').split('\r\n').map(line=>line.startsWith('.')?'.'+line:line).join('\r\n');
 return ['From: <'+message.from+'>','To: <'+message.to+'>','Subject: '+message.subject,'Date: '+now.toUTCString().replace('GMT','+0000'),'Message-ID: <'+messageId+'>',
  'MIME-Version: 1.0','Content-Type: text/plain; charset=utf-8','Content-Transfer-Encoding: 8bit','',body,''].join('\r\n');
}
export function smtpSecurityEmailProvider(config:SmtpConfig):SecurityEmailProvider{
 return {async send(message,signal){
  const text=smtpMessageText(message,message.idempotencyKey+'@aihealthwallet.local');   // checked before any connection is made
  const loopback=['127.0.0.1','::1','[::1]'].includes(config.host);
  if(!config.tls&&!loopback)throw failure('rejected',false);
  let socket:Socket|undefined;
  const stop=()=>socket?.destroy();signal.addEventListener('abort',stop,{once:true});
  try{
   socket=await new Promise<Socket>((resolve,reject)=>{
    const s=config.tls?tlsConnect({host:config.host,port:config.port,servername:config.host,minVersion:'TLSv1.2',rejectUnauthorized:true},()=>resolve(s))
     :netConnect({host:config.host,port:config.port},()=>resolve(s));
    s.once('error',()=>reject(failure(signal.aborted?'timeout':'transport',true)));
    if(signal.aborted)s.destroy();
   });
   const next=reader(socket),say=async(line:string,ok:number[])=>{socket!.write(line+'\r\n');expect(await next(),ok);};
   expect(await next(),[220]);
   await say('EHLO aihealthwallet.local',[250]);
   await say('AUTH PLAIN '+Buffer.from('\0'+config.user+'\0'+config.password,'utf8').toString('base64'),[235]);
   await say('MAIL FROM:<'+message.from+'>',[250]);
   await say('RCPT TO:<'+message.to+'>',[250,251]);
   await say('DATA',[354]);
   socket.write(text+'.\r\n');
   const done=await next();expect(done,[250]);
   socket.write('QUIT\r\n');
   return {messageReference:message.idempotencyKey+'@aihealthwallet.local'};
  }catch(error){
   if(signal.aborted)throw failure('timeout',true);
   throw error instanceof EmailDeliveryFailure?error:failure('transport',true);
  }finally{signal.removeEventListener('abort',stop);socket?.destroy();}
 }};
}
