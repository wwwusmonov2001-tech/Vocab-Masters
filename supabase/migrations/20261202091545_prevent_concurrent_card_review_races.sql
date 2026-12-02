create or replace function public.record_student_fsrs_review_internal(
 p_student_id uuid,p_item_id uuid,p_rating text,p_duration_seconds integer,
 p_fsrs_card jsonb,p_fsrs_revlog jsonb,p_desired_retention numeric,
 p_client_review_id uuid,p_expected_updated_at timestamptz
) returns void language plpgsql security definer set search_path='' as $function$
declare v_due_at timestamptz; v_last_review_at timestamptz; v_interval_days numeric;
 v_repetitions integer; v_current_updated_at timestamptz; v_has_progress boolean;
begin
 if coalesce(auth.jwt()->>'role','')<>'service_role' then raise exception 'Server-side review endpoint required' using errcode='42501'; end if;
 if p_student_id is null or not exists(select 1 from public.profiles p where p.id=p_student_id and p.role='student') then raise exception 'Student account not found' using errcode='42501'; end if;
 if p_rating is null or p_rating not in ('again','hard','good') then raise exception 'Unsupported FSRS rating' using errcode='22023'; end if;
 if p_item_id is null or p_client_review_id is null or p_fsrs_card is null or p_fsrs_revlog is null or p_fsrs_card->>'dueAt' is null then raise exception 'Missing review data' using errcode='22023'; end if;
 if p_fsrs_card->>'cardId' is distinct from (p_student_id::text||':'||p_item_id::text) then raise exception 'FSRS card does not belong to this student and vocabulary item' using errcode='42501'; end if;
 if coalesce(p_duration_seconds,0)<0 or p_duration_seconds>3600 then raise exception 'Review duration is outside the allowed range' using errcode='22023'; end if;
 if p_desired_retention is null or p_desired_retention<0.7 or p_desired_retention>0.99 then raise exception 'Desired retention must be between 0.70 and 0.99' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_student_id::text||':'||p_item_id::text,0));
 if exists(select 1 from public.review_events e where e.client_review_id=p_client_review_id and e.student_id=p_student_id) then return; end if;
 select sp.updated_at into v_current_updated_at from public.student_card_progress sp where sp.student_id=p_student_id and sp.item_id=p_item_id for update;
 v_has_progress:=found;
 if v_has_progress and (p_expected_updated_at is null or v_current_updated_at is distinct from p_expected_updated_at) then
  raise exception 'This card was reviewed in another session. Reload the deck before trying again.' using errcode='40001';
 elsif not v_has_progress and p_expected_updated_at is not null then
  raise exception 'This card changed in another session. Reload the deck before trying again.' using errcode='40001';
 end if;
 if not exists(select 1 from public.vocabulary_items i join public.vocabulary_sets s on s.id=i.set_id where i.id=p_item_id and s.is_published and (
  exists(select 1 from public.vocabulary_assignments a where a.set_id=s.id and a.student_id=p_student_id)
  or exists(select 1 from public.deck_groups dg join public.group_members gm on gm.group_id=dg.group_id where dg.deck_id=s.deck_id and gm.student_id=p_student_id)
 )) then raise exception 'This vocabulary item is not assigned to this student' using errcode='42501'; end if;
 v_due_at:=(p_fsrs_card->>'dueAt')::timestamptz; v_last_review_at:=coalesce(nullif(p_fsrs_card->>'lastReviewAt','')::timestamptz,now());
 v_interval_days:=greatest(0,extract(epoch from(v_due_at-now()))/86400); v_repetitions:=greatest(0,coalesce((p_fsrs_card->>'reps')::integer,0));
 insert into public.student_card_progress(student_id,item_id,due_at,interval_days,ease_factor,repetitions,last_reviewed_at,updated_at,fsrs_card,fsrs_model_version,fsrs_desired_retention)
 values(p_student_id,p_item_id,v_due_at,v_interval_days,2.5,v_repetitions,v_last_review_at,now(),p_fsrs_card,'FSRS-6',p_desired_retention)
 on conflict(student_id,item_id) do update set due_at=excluded.due_at,interval_days=excluded.interval_days,ease_factor=excluded.ease_factor,repetitions=excluded.repetitions,last_reviewed_at=excluded.last_reviewed_at,updated_at=now(),fsrs_card=excluded.fsrs_card,fsrs_model_version=excluded.fsrs_model_version,fsrs_desired_retention=excluded.fsrs_desired_retention;
 insert into public.review_events(student_id,item_id,is_correct,mode,rating,interval_days,duration_seconds,fsrs_revlog,client_review_id)
 values(p_student_id,p_item_id,p_rating<>'again','flashcard',p_rating,v_interval_days,greatest(0,coalesce(p_duration_seconds,0)),p_fsrs_revlog,p_client_review_id);
end;$function$;
revoke all on function public.record_student_fsrs_review_internal(uuid,uuid,text,integer,jsonb,jsonb,numeric,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.record_student_fsrs_review_internal(uuid,uuid,text,integer,jsonb,jsonb,numeric,uuid,timestamptz) to service_role;
drop function if exists public.record_student_fsrs_review_internal(uuid,uuid,text,integer,jsonb,jsonb,numeric,uuid);
