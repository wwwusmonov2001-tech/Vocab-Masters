create or replace function private.normalize_vocab_answer(p_text text)
returns text language sql immutable parallel safe set search_path='' as $function$
 select lower(trim(regexp_replace(
  regexp_replace(
   regexp_replace(
    regexp_replace(coalesce(p_text,''),'\([^)]*\)|\[[^]]*\]|\{[^}]*\}',' ','g'),
    '\m(sth|sb|smb|someone|something|somebody)\M',' ','gi'),
   '[^a-z0-9[:space:]''-]',' ','g'),
  '\s+',' ','g')))
$function$;
revoke all on function private.normalize_vocab_answer(text) from public,anon,authenticated;
create or replace function public.save_revision_test_result(
 p_attempt_id uuid,p_deck_id uuid,p_answers jsonb,p_duration_seconds integer
) returns jsonb language plpgsql security definer set search_path='' as $function$
declare
 v_student_id uuid:=auth.uid(); v_answer jsonb; v_item_id uuid; v_typed text; v_expected text;
 v_set_id uuid; v_set_ids uuid[]:='{}'; v_saved_answers jsonb:='[]'::jsonb;
 v_correct integer:=0; v_total integer:=0; v_is_correct boolean; v_question_duration integer;
 v_result public.revision_test_results%rowtype;
begin
 if v_student_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not exists(select 1 from public.profiles p where p.id=v_student_id and p.role='student') then raise exception 'Only student accounts can submit revision tests' using errcode='42501'; end if;
 if p_attempt_id is null or jsonb_typeof(p_answers)<>'array' or jsonb_array_length(p_answers)=0 or jsonb_array_length(p_answers)>500 or coalesce(p_duration_seconds,0)<0 then raise exception 'Invalid revision test submission' using errcode='22023'; end if;
 if exists(select 1 from jsonb_array_elements(p_answers) x group by x.value->>'item_id' having count(*)>1) then raise exception 'A test cannot contain duplicate questions' using errcode='22023'; end if;
 select * into v_result from public.revision_test_results r where r.attempt_id=p_attempt_id and r.student_id=v_student_id;
 if found then return jsonb_build_object('id',v_result.id,'correct_answers',v_result.correct_answers,'total_questions',v_result.total_questions,'score_percent',v_result.score_percent,'answers',v_result.answers); end if;
 for v_answer in select value from jsonb_array_elements(p_answers) loop
  v_item_id:=nullif(v_answer->>'item_id','')::uuid; v_typed:=coalesce(v_answer->>'answer','');
  if length(v_typed)>1000 then raise exception 'Answer is too long' using errcode='22023'; end if;
  v_question_duration:=greatest(0,coalesce((v_answer->>'duration_seconds')::integer,0));
  select i.word,i.set_id into v_expected,v_set_id from public.vocabulary_items i join public.vocabulary_sets s on s.id=i.set_id
  where i.id=v_item_id and s.is_published and (
   exists(select 1 from public.vocabulary_assignments a where a.set_id=s.id and a.student_id=v_student_id)
   or exists(select 1 from public.deck_groups dg join public.group_members gm on gm.group_id=dg.group_id where dg.deck_id=s.deck_id and gm.student_id=v_student_id)
  );
  if not found then raise exception 'A test item is not assigned to this student' using errcode='42501'; end if;
  if p_deck_id is not null and not exists(select 1 from public.vocabulary_sets s where s.id=v_set_id and s.deck_id=p_deck_id) then raise exception 'Test item does not belong to the selected deck' using errcode='22023'; end if;
  v_is_correct:=private.normalize_vocab_answer(v_typed)=private.normalize_vocab_answer(v_expected);
  v_total:=v_total+1; if v_is_correct then v_correct:=v_correct+1; end if;
  if not(v_set_id=any(v_set_ids)) then v_set_ids:=array_append(v_set_ids,v_set_id); end if;
  v_saved_answers:=v_saved_answers||jsonb_build_array(jsonb_build_object('item_id',v_item_id,'answer',v_typed,'expected',v_expected,'correct',v_is_correct,'duration_seconds',v_question_duration));
  insert into public.review_events(student_id,item_id,is_correct,mode,duration_seconds) values(v_student_id,v_item_id,v_is_correct,'typing',v_question_duration);
 end loop;
 insert into public.revision_test_results(attempt_id,student_id,set_id,set_ids,deck_id,correct_answers,total_questions,score_percent,duration_seconds,answers)
 values(p_attempt_id,v_student_id,v_set_ids[1],v_set_ids,p_deck_id,v_correct,v_total,round(v_correct::numeric*100/v_total,2),greatest(0,p_duration_seconds),v_saved_answers)
 on conflict(attempt_id) do nothing returning * into v_result;
 if not found then select * into v_result from public.revision_test_results r where r.attempt_id=p_attempt_id and r.student_id=v_student_id; end if;
 return jsonb_build_object('id',v_result.id,'correct_answers',v_result.correct_answers,'total_questions',v_result.total_questions,'score_percent',v_result.score_percent,'answers',v_result.answers);
end;$function$;
