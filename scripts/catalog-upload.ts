import {readFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {parseManifest,planDocument} from './catalog-plan.ts';
import {assertReviewReady} from './catalog-review.ts';
const [manifest,flag]=process.argv.slice(2);
try {
 if(!manifest||flag!=='--apply')throw new Error();
 const courses=parseManifest(JSON.parse(await readFile(manifest,'utf8')));assertReviewReady(courses);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SECRET_KEY;
 if(!url||!key)throw new Error();
 const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {error:bucketError}=await client.storage.updateBucket('studyquest-notes',{public:false,fileSizeLimit:52428800,allowedMimeTypes:['application/pdf']});
 if(bucketError)throw new Error();
 for(const c of courses){
  const bytes=await readFile(resolve(dirname(resolve(manifest)),c.file));const p=planDocument(c,bytes,c.pages);
  const {data:existing}=await client.storage.from('studyquest-notes').download(p.storagePath);
  if(!existing){const {error}=await client.storage.from('studyquest-notes').upload(p.storagePath,bytes,{contentType:'application/pdf',upsert:false});if(error)throw new Error();}
  const {data,error}=await client.storage.from('studyquest-notes').download(p.storagePath);
  if(error||!data||createHash('sha256').update(Buffer.from(await data.arrayBuffer())).digest('hex')!==p.sha256)throw new Error();
  console.log(JSON.stringify({course:c.id,verified:true}));
 }
}catch{console.error('Private upload failed. Check manifest and server-only Supabase credentials. No catalogue publication performed.');process.exitCode=1;}
