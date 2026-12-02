alter table public.review_events add column if not exists client_review_id uuid;
create unique index if not exists review_events_client_review_id_uidx on public.review_events(client_review_id) where client_review_id is not null;
alter table public.revision_test_results
  add column if not exists deck_id uuid references public.decks(id) on delete set null,
  add column if not exists set_ids uuid[] not null default '{}';
create index if not exists student_card_progress_item_id_idx on public.student_card_progress(item_id);
create index if not exists deck_groups_assigned_by_idx on public.deck_groups(assigned_by);
create index if not exists review_events_student_item_reviewed_idx on public.review_events(student_id,item_id,reviewed_at desc);

create or replace function public.record_student_fsrs_review(
 p_item_id uuid,p_rating text,p_duration_seconds integer,p_previous_interval_days numeric,
 p_fsrs_card jsonb,p_fsrs_revlog jsonb,p_desired_retention numeric,p_client_review_id uuid
) returns void language plpgsql security definer set search_path='' as $function$
declare
 v_student_id uuid:=auth.uid(); v_due_at timestamptz; v_last_review_at timestamptz;
 v_interval_days numeric; v_repetitions integer;
begin
 if v_student_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not exists(select 1 from public.profiles p where p.id=v_student_id and p.role='student') then
  raise exception 'Only student accounts can record reviews' using errcode='42501';
 end if;
 if p_rating is null or p_rating not in ('again','hard','good') then raise exception 'Unsupported FSRS rating' using errcode='22023'; end if;
 if p_item_id is null or p_client_review_id is null or p_fsrs_card is null or p_fsrs_revlog is null or p_fsrs_card->>'dueAt' is null then
  raise exception 'Missing review data' using errcode='22023';
 end if;
 if p_fsrs_card->>'cardId' is distinct from (v_student_id::text||':'||p_item_id::text) then
  raise exception 'FSRS card does not belong to this student and vocabulary item' using errcode='42501';
 end if;
 if coalesce(p_duration_seconds,0)<0 then raise exception 'Review duration cannot be negative' using errcode='22023'; end if;
 if p_desired_retention is null or p_desired_retention<=0 or p_desired_retention>=1 then
  raise exception 'Desired retention must be between 0 and 1' using errcode='22023';
 end if;
 if exists(select 1 from public.review_events e where e.client_review_id=p_client_review_id and e.student_id=v_student_id) then return; end if;
 if not exists(
  select 1 from public.vocabulary_items i join public.vocabulary_sets s on s.id=i.set_id
  where i.id=p_item_id and s.is_published and (
   exists(select 1 from public.vocabulary_assignments a where a.set_id=s.id and a.student_id=v_student_id)
   or exists(select 1 from public.deck_groups dg join public.group_members gm on gm.group_id=dg.group_id
             where dg.deck_id=s.deck_id and gm.student_id=v_student_id)
  )
 ) then raise exception 'This vocabulary item is not assigned to this student' using errcode='42501'; end if;
 v_due_at:=(p_fsrs_card->>'dueAt')::timestamptz;
 v_last_review_at:=coalesce(nullif(p_fsrs_card->>'lastReviewAt','')::timestamptz,now());
 v_interval_days:=greatest(0,extract(epoch from (v_due_at-now()))/86400);
 v_repetitions:=greatest(0,coalesce((p_fsrs_card->>'reps')::integer,0));
 insert into public.student_card_progress(student_id,item_id,due_at,interval_days,ease_factor,repetitions,last_reviewed_at,updated_at,fsrs_card,fsrs_model_version,fsrs_desired_retention)
 values(v_student_id,p_item_id,v_due_at,v_interval_days,2.5,v_repetitions,v_last_review_at,now(),p_fsrs_card,'FSRS-6',p_desired_retention)
 on conflict(student_id,item_id) do update set
 due_at=excluded.due_at,interval_days=excluded.interval_days,ease_factor=excluded.ease_factor,
 repetitions=excluded.repetitions,last_reviewed_at=excluded.last_reviewed_at,updated_at=now(),
 fsrs_card=excluded.fsrs_card,fsrs_model_version=excluded.fsrs_model_version,fsrs_desired_retention=excluded.fsrs_desired_retention;
 insert into public.review_events(student_id,item_id,is_correct,mode,rating,interval_days,duration_seconds,fsrs_revlog,client_review_id)
 values(v_student_id,p_item_id,p_rating<>'again','flashcard',p_rating,greatest(0,coalesce(p_previous_interval_days,0)),greatest(0,coalesce(p_duration_seconds,0)),p_fsrs_revlog,p_client_review_id);
end;$function$;
revoke all on function public.record_student_fsrs_review(uuid,text,integer,numeric,jsonb,jsonb,numeric,uuid) from public,anon;
grant execute on function public.record_student_fsrs_review(uuid,text,integer,numeric,jsonb,jsonb,numeric,uuid) to authenticated;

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
 if not exists(select 1 from public.profiles p where p.id=v_student_id and p.role='student') then
  raise exception 'Only student accounts can submit revision tests' using errcode='42501';
 end if;
 if p_attempt_id is null or jsonb_typeof(p_answers)<>'array' or jsonb_array_length(p_answers)=0 or jsonb_array_length(p_answers)>500 or coalesce(p_duration_seconds,0)<0 then
  raise exception 'Invalid revision test submission' using errcode='22023';
 end if;
 if exists(select 1 from jsonb_array_elements(p_answers) x group by x.value->>'item_id' having count(*)>1) then
  raise exception 'A test cannot contain duplicate questions' using errcode='22023';
 end if;
 select * into v_result from public.revision_test_results r where r.attempt_id=p_attempt_id and r.student_id=v_student_id;
 if found then return jsonb_build_object('id',v_result.id,'correct_answers',v_result.correct_answers,'total_questions',v_result.total_questions,'score_percent',v_result.score_percent,'answers',v_result.answers); end if;
 for v_answer in select value from jsonb_array_elements(p_answers) loop
  v_item_id:=nullif(v_answer->>'item_id','')::uuid; v_typed:=coalesce(v_answer->>'answer','');
  if length(v_typed)>1000 then raise exception 'Answer is too long' using errcode='22023'; end if;
  v_question_duration:=greatest(0,coalesce((v_answer->>'duration_seconds')::integer,0));
  select i.word,i.set_id into v_expected,v_set_id from public.vocabulary_items i
   join public.vocabulary_sets s on s.id=i.set_id where i.id=v_item_id and s.is_published
   and (exists(select 1 from public.vocabulary_assignments a where a.set_id=s.id and a.student_id=v_student_id)
    or exists(select 1 from public.deck_groups dg join public.group_members gm on gm.group_id=dg.group_id where dg.deck_id=s.deck_id and gm.student_id=v_student_id));
  if not found then raise exception 'A test item is not assigned to this student' using errcode='42501'; end if;
  if p_deck_id is not null and not exists(select 1 from public.vocabulary_sets s where s.id=v_set_id and s.deck_id=p_deck_id) then
   raise exception 'Test item does not belong to the selected deck' using errcode='22023';
  end if;
  v_is_correct:=lower(trim(regexp_replace(regexp_replace(v_typed,'\([^)]*\)|\[[^]]*\]|\{[^}]*\}',' ','g'),'[^a-z0-9[:space:]''-]',' ','g')))
   =lower(trim(regexp_replace(regexp_replace(v_expected,'\([^)]*\)|\[[^]]*\]|\{[^}]*\}',' ','g'),'[^a-z0-9[:space:]''-]',' ','g')));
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
revoke all on function public.save_revision_test_result(uuid,uuid,jsonb,integer) from public,anon;
grant execute on function public.save_revision_test_result(uuid,uuid,jsonb,integer) to authenticated;

drop policy if exists "Assigned items or teacher can read" on public.vocabulary_items;
create policy "Assigned items or teacher can read" on public.vocabulary_items for select to authenticated using(
 (select private.is_teacher()) or exists(
  select 1 from public.vocabulary_sets s where s.id=vocabulary_items.set_id and s.is_published and (
   exists(select 1 from public.vocabulary_assignments a where a.set_id=s.id and a.student_id=(select auth.uid()))
   or exists(select 1 from public.deck_groups dg join public.group_members gm on gm.group_id=dg.group_id where dg.deck_id=s.deck_id and gm.student_id=(select auth.uid()))
  )
 )
);
