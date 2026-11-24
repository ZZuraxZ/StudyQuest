import { createSupabaseClient } from "@/lib/supabase/server";
import { getAppMode } from "@/lib/supabase/config";

export async function GET(_request: Request, context: {params: Promise<{courseId:string}>}) {
  const unavailable = () => new Response("Конспект недоступен",{status:404,headers:{"Cache-Control":"private, no-store"}});
  if(getAppMode()!=="supabase")return unavailable();
  const {courseId}=await context.params;
  if(!/^[a-z][a-z0-9-]{0,199}$/.test(courseId))return unavailable();
  const client=await createSupabaseClient();
  const {data:auth,error:authError}=await client.auth.getUser();
  if(authError||!auth.user)return new Response("Войдите в StudyQuest",{status:401,headers:{"Cache-Control":"private, no-store"}});
  const {data:course,error:courseError}=await client.from("courses").select("id").eq("id",courseId).eq("status","published").maybeSingle();
  if(courseError||!course)return unavailable();
  const {data:document,error:documentError}=await client.from("documents").select("storage_path").eq("course_id",course.id).single();
  if(documentError||!document)return unavailable();
  const {data:signed,error}=await client.storage.from("studyquest-notes").createSignedUrl(document.storage_path,300);
  if(error||!signed)return unavailable();
  return new Response(null,{status:303,headers:{Location:signed.signedUrl,"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
}
