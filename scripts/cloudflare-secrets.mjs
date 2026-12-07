import {mkdir,writeFile} from 'node:fs/promises';
import webPush from 'web-push';

const email=process.argv[2];
if(process.argv.length!==3||!/^[-a-zA-Z0-9._+]+@[-a-zA-Z0-9]+(?:\.[-a-zA-Z0-9]+)+$/.test(email??'')){
 console.error('Run npm run cloudflare:secrets -- with the email address you want to use for Web Push.');
 process.exitCode=1;
}else{
 const directory=new URL('../tmp/',import.meta.url);
 const config=new URL('cloudflare-secrets.env',directory);
 await mkdir(directory,{recursive:true,mode:0o700});
 const {publicKey,privateKey}=webPush.generateVAPIDKeys();
 const values={
  PUSH_VAPID_PUBLIC_KEY:publicKey,
  PUSH_VAPID_PRIVATE_KEY:privateKey,
  PUSH_VAPID_SUBJECT:`mailto:${email}`,
 };
 try{
  const data=Object.entries(values).map(([key,value])=>`${key}=${value}`).join('\n');
  await writeFile(config,`${data}\n`,{mode:0o600,flag:'wx'});
  console.log('Saved Web Push settings in tmp/cloudflare-secrets.env.');
 }catch(error){
  if(error.code!=='EEXIST')throw error;
  console.error('tmp/cloudflare-secrets.env already exists. Reuse it to keep current push subscriptions working.');
  process.exitCode=1;
 }
}
