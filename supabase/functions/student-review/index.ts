import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { defineScheduler, dateChrono, Rating } from "https://esm.sh/ts-fsrs@6.0.1?bundle";
import { FSRS6Model, FSRS6_DEFAULT_WEIGHTS } from "https://esm.sh/ts-fsrs@6.0.1/models/fsrs-6?bundle";
import {
  schedulerDesiredRetentionMiddleware,
  schedulerLearningStepsMiddleware,
  schedulerMaximumIntervalMiddleware,
  schedulerFuzzingMiddleware
} from "https://esm.sh/ts-fsrs@6.0.1/middlewares?bundle";
const allowedOrigins = new Set(["https://vocabmasters.vercel.app","https://vocabmasterss.vercel.app"]);
function isAllowedOrigin(origin: string) {
  return allowedOrigins.has(origin)
    || /^https:\/\/vocabmasters-[a-z0-9-]+-teaching-masters\.vercel\.app$/.test(origin)
    || /^https:\/\/vocabmasterss-[a-z0-9-]+-teaching-masters\.vercel\.app$/.test(origin);
}
function json(body: unknown,status=200,origin="") {
  return new Response(JSON.stringify(body),{status,headers:{
    "Content-Type":"application/json","Access-Control-Allow-Origin":isAllowedOrigin(origin)?origin:"null",
    "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"
  }});
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("Origin")||"";
 if(!isAllowedOrigin(origin))return json({error:"Origin not allowed."},403,origin);
 if(req.method==="OPTIONS")return new Response("ok",{headers:{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"}});
 if(req.method!=="POST")return json({error:"Method not allowed."},405,origin);
 try{
  const url=Deno.env.get("SUPABASE_URL"),serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!serviceKey)return json({error:"Server configuration is incomplete."},500,origin);
  const token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"").trim();
  if(!token)return json({error:"Authentication required."},401,origin);
  const admin=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user:caller},error:authError}=await admin.auth.getUser(token);
  if(authError||!caller)return json({error:"Session is invalid or expired."},401,origin);
  const {data:profile,error:profileError}=await admin.from("profiles").select("role").eq("id",caller.id).maybeSingle();
  if(profileError)return json({error:"Could not verify student permissions."},500,origin);
  if(profile?.role!=="student")return json({error:"Student access required."},403,origin);
  const body=await req.json().catch(()=>({}));
  const itemId=body.item_id,rating=body.rating,duration=Number(body.duration_seconds??0),reviewId=body.client_review_id;
  if(typeof itemId!=="string"||!uuid.test(itemId)||!["again","hard","good"].includes(rating)||!Number.isInteger(duration)||duration<0||duration>3600||typeof reviewId!=="string"||!uuid.test(reviewId))return json({error:"Invalid review request."},400,origin);
  const {data:item,error:itemError}=await admin.from("vocabulary_items").select("id,set_id").eq("id",itemId).maybeSingle();
  if(itemError)return json({error:"Could not load vocabulary item."},500,origin);
  if(!item)return json({error:"Vocabulary item not found."},404,origin);
  const {data:set,error:setError}=await admin.from("vocabulary_sets").select("id,is_published,deck_id").eq("id",item.set_id).maybeSingle();
  if(setError)return json({error:"Could not load vocabulary set."},500,origin);
  if(!set?.is_published)return json({error:"This vocabulary set is not available."},403,origin);
  let assigned=false;
  const {data:individual,error:assignmentError}=await admin.from("vocabulary_assignments").select("id").eq("student_id",caller.id).eq("set_id",set.id).limit(1);
  if(assignmentError)return json({error:"Could not verify vocabulary assignment."},500,origin);
  assigned=(individual||[]).length>0;
  if(!assigned&&set.deck_id){
   const {data:memberships,error:membershipError}=await admin.from("group_members").select("group_id").eq("student_id",caller.id);
   if(membershipError)return json({error:"Could not verify class membership."},500,origin);
   const groupIds=(memberships||[]).map((x:{group_id:string})=>x.group_id);
   if(groupIds.length){
    const {data:links,error:groupError}=await admin.from("deck_groups").select("group_id").eq("deck_id",set.deck_id).in("group_id",groupIds).limit(1);
    if(groupError)return json({error:"Could not verify group assignment."},500,origin);
    assigned=(links||[]).length>0;
   }
  }
  if(!assigned)return json({error:"This vocabulary item is not assigned to you."},403,origin);
  const {data:settings,error:settingsError}=await admin.from("fsrs_settings").select("desired_retention,weights,learning_steps,relearning_steps,maximum_interval").eq("id",true).single();
  if(settingsError)return json({error:"Could not load the shared FSRS preset."},500,origin);
  const definition=defineScheduler({model:FSRS6Model,chrono:dateChrono}).use(schedulerDesiredRetentionMiddleware,schedulerLearningStepsMiddleware,schedulerMaximumIntervalMiddleware,schedulerFuzzingMiddleware);
  const desiredRetention=Number(settings.desired_retention??0.9);
  const weights=Array.isArray(settings.weights)&&settings.weights.length===21?settings.weights.map(Number):FSRS6_DEFAULT_WEIGHTS;
  const learningSteps=settings.learning_steps||["1m","10m"],relearningSteps=settings.relearning_steps||["10m"];
  const scheduler=definition.create({config:{weights,enableShortTerm:true,numRelearningSteps:relearningSteps.length,desiredRetention,learningSteps,relearningSteps,graduatingInterval:1,allowModelOverride:false,maximumInterval:Number(settings.maximum_interval||36500),enableFuzz:true}});
  const {data:progress,error:progressError}=await admin.from("student_card_progress").select("due_at,interval_days,fsrs_card,fsrs_model_version,updated_at").eq("student_id",caller.id).eq("item_id",itemId).maybeSingle();
  if(progressError)return json({error:"Could not load card progress."},500,origin);
  const history:Array<{rating:string|null;reviewed_at:string}>=[];
  for(let offset=0;;offset+=1000){
   const {data,error}=await admin.from("review_events").select("rating,reviewed_at").eq("student_id",caller.id).eq("item_id",itemId).eq("mode","flashcard").order("reviewed_at",{ascending:true}).range(offset,offset+999);
   if(error)return json({error:"Could not load card review history."},500,origin);
   history.push(...(data||[]));if(!data||data.length<1000)break;
  }
  const cardId=caller.id+":"+itemId;
  const revive=(saved:Record<string,unknown>)=>({...saved,dueAt:new Date(String(saved.dueAt)),lastReviewAt:saved.lastReviewAt?new Date(String(saved.lastReviewAt)):null});
  let card;
  if(progress?.fsrs_card&&progress.fsrs_model_version==="FSRS-6"&&progress.fsrs_card.cardId===cardId)card=revive(progress.fsrs_card as Record<string,unknown>);
  else{
   card=scheduler.newCard({cardId,now:history.length?new Date(history[0].reviewed_at):new Date()});
   const gradeFor:Record<string,number>={again:Rating.Again,hard:Rating.Hard,good:Rating.Good,easy:Rating.Easy};
   for(const event of history){const grade=event.rating?gradeFor[event.rating.toLowerCase()]:undefined;if(grade===undefined)continue;card=scheduler.review({card,grade,now:new Date(event.reviewed_at)}).card;}
   if(progress?.due_at)card={...card,dueAt:new Date(progress.due_at)};
  }
  const now=new Date();
  if(card.dueAt instanceof Date&&card.dueAt.getTime()>now.getTime())return json({error:"This card is not due yet."},409,origin);
  const gradeFor:Record<string,number>={again:Rating.Again,hard:Rating.Hard,good:Rating.Good};
  const result=scheduler.review({card,grade:gradeFor[rating],now});
  const {error:saveError}=await admin.rpc("record_student_fsrs_review_internal",{p_student_id:caller.id,p_item_id:itemId,p_rating:rating,p_duration_seconds:duration,p_fsrs_card:result.card,p_fsrs_revlog:result.revlog,p_desired_retention:desiredRetention,p_client_review_id:reviewId,p_expected_updated_at:progress?.updated_at??null});
  if(saveError)return json({error:saveError.message||"Could not save review."},400,origin);
  return json({success:true,card:result.card,revlog:result.revlog},200,origin);
 }catch(error){return json({error:error instanceof Error?error.message:"Unexpected server error."},500,origin);}
});
