// Portable bounded transport candidate. No default credential, no retry, no read or management scope.
// The V3 claim already requires a normalized single mailbox. Avoid rejecting valid local-part punctuation at transport time.
export const validCloudRecipient=v=>typeof v==='string'&&v.length<=254&&v===v.toLowerCase()&&/^[^\s@,;<>\x00-\x1f\x7f]+@[^\s@,;<>\x00-\x1f\x7f]+\.[^\s@,;<>\x00-\x1f\x7f]+$/.test(v);
export function createCloudResend(apiKey,fetchImpl=globalThis.fetch){
  if(typeof apiKey!=='string'||apiKey.length<20||apiKey.length>500||/\s/.test(apiKey))throw Error('cloud_sender_invalid');
  return {async sendEmail(p){
    if(p.from!=='La Agenda Motor · EventoMotor <agenda@news.eventomotor.com>'||p.replyTo!=='info@eventomotor.com'||!Array.isArray(p.to)||p.to.length!==1||
      !validCloudRecipient(p.to[0])||typeof p.subject!=='string'||typeof p.html!=='string'||typeof p.text!=='string'||
      !/^[A-Za-z0-9_./:-]{1,256}$/.test(p.idempotencyKey??'')||Object.hasOwn(p,'cc')||Object.hasOwn(p,'bcc'))return {status:'provider_error',httpStatus:null};
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10_000);let response;
    try{
      response=await fetchImpl('https://api.resend.com/emails',{method:'POST',redirect:'error',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json','Idempotency-Key':p.idempotencyKey},
        body:JSON.stringify({from:p.from,reply_to:p.replyTo,to:p.to,subject:p.subject,html:p.html,text:p.text}),signal:controller.signal});
      if(!response.ok)return {status:'provider_error',httpStatus:response.status};
      const reader=response.body?.getReader();if(!reader)return {status:'invalid_response',httpStatus:response.status};
      const decoder=new TextDecoder('utf-8',{fatal:true});let raw='',size=0;try{for(;;){const c=await reader.read();if(c.done)break;size+=c.value.byteLength;if(size>8192)return {status:'invalid_response',httpStatus:response.status};raw+=decoder.decode(c.value,{stream:true});}raw+=decoder.decode();}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
      const parsed=JSON.parse(raw);if(typeof parsed?.id!=='string'||!/^[A-Za-z0-9_:.\-]{1,200}$/.test(parsed.id))return {status:'invalid_response',httpStatus:response.status};
      return {status:'accepted',providerMessageId:parsed.id};
    }catch{return {status:'timeout'};}finally{clearTimeout(timer);if(response&&!response.bodyUsed)await response.body?.cancel().catch(()=>{});}
  }};
}
