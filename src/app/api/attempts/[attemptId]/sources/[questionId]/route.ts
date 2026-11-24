import { createSupabaseClient } from "@/lib/supabase/server";
import { getAppMode } from "@/lib/supabase/config";
import { isUuid } from "@/lib/learning/lesson-state";

export async function GET(_request: Request, context: { params: Promise<{attemptId:string;questionId:string}> }) {
  const unavailable = () => new Response("Конспект недоступен", {status:404,headers:{"Cache-Control":"private, no-store"}});
  if(getAppMode()!=="supabase") return unavailable();
  const {attemptId,questionId}=await context.params;
  if(!isUuid(attemptId)||!questionId||questionId.length>200)return unavailable();
  const client=await createSupabaseClient();
  const {data:auth,error:authError}=await client.auth.getUser();
  if(authError||!auth.user)return new Response("Войдите в StudyQuest",{status:401,headers:{"Cache-Control":"private, no-store"}});
  const {data:attempt,error:attemptError}=await client.from("lesson_attempts").select("course_id").eq("id",attemptId).eq("user_id",auth.user.id).maybeSingle();
  if(attemptError||!attempt)return unavailable();
  const {data:answer,error:answerError}=await client.from("attempt_answers").select("feedback").eq("attempt_id",attemptId).eq("question_id",questionId).maybeSingle();
  const feedback=answer?.feedback;
  if(answerError||!feedback||typeof feedback!=="object"||Array.isArray(feedback)||!("source" in feedback))return unavailable();
  const source=feedback.source;
  if(!source||typeof source!=="object"||Array.isArray(source)||!("pageStart" in source)||typeof source.pageStart!=="number"||!Number.isSafeInteger(source.pageStart)||source.pageStart<1)return unavailable();
  const {data:course}=await client.from("courses").select("id").eq("id",attempt.course_id).eq("status","published").maybeSingle();
  if(!course)return unavailable();
  // Fail closed if a course has several originals: versions need explicit document binding first.
  const {data:document,error:documentError}=await client.from("documents").select("storage_path").eq("course_id",course.id).single();
  if(documentError||!document)return unavailable();
  const {data:signed,error}=await client.storage.from("studyquest-notes").createSignedUrl(document.storage_path,300);
  if(error||!signed)return unavailable();
  const url=new URL(signed.signedUrl);url.hash=`page=${source.pageStart}`;
  return new Response(null,{status:303,headers:{Location:url.href,"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
}
