-- FSRS-6 support for both Vocab Masters student applications.
-- Existing due dates and legacy review history are preserved. Cards without an
-- FSRS snapshot are reconstructed from their review_events when next studied.

alter table public.student_card_progress
  add column if not exists fsrs_card jsonb,
  add column if not exists fsrs_model_version text,
  add column if not exists fsrs_desired_retention numeric;

alter table public.review_events
  add column if not exists fsrs_revlog jsonb;

create or replace function public.record_student_fsrs_review(
  p_item_id uuid,
  p_rating text,
  p_duration_seconds integer,
  p_previous_interval_days numeric,
  p_fsrs_card jsonb,
  p_fsrs_revlog jsonb,
  p_desired_retention numeric
)
returns void
language plpgsql
security invoker
set search_path = public
as $function$
declare
  v_student_id uuid := auth.uid();
  v_due_at timestamptz;
  v_last_review_at timestamptz;
  v_interval_days numeric;
  v_repetitions integer;
begin
  if v_student_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_rating is null or p_rating not in ('again', 'hard', 'good') then
    raise exception 'Unsupported FSRS rating' using errcode = '22023';
  end if;
  if p_fsrs_card is null or p_fsrs_card->>'dueAt' is null then
    raise exception 'A valid FSRS card snapshot is required' using errcode = '22023';
  end if;
  if coalesce(p_duration_seconds, 0) < 0 then
    raise exception 'Review duration cannot be negative' using errcode = '22023';
  end if;
  if p_desired_retention is null or p_desired_retention <= 0 or p_desired_retention >= 1 then
    raise exception 'Desired retention must be between 0 and 1' using errcode = '22023';
  end if;

  v_due_at := (p_fsrs_card->>'dueAt')::timestamptz;
  v_last_review_at := nullif(p_fsrs_card->>'lastReviewAt', '')::timestamptz;
  v_interval_days := greatest(0, extract(epoch from (v_due_at - now())) / 86400);
  v_repetitions := coalesce((p_fsrs_card->>'reps')::integer, 0);

  insert into public.student_card_progress (
    student_id, item_id, due_at, interval_days, ease_factor, repetitions,
    last_reviewed_at, updated_at, fsrs_card, fsrs_model_version,
    fsrs_desired_retention
  )
  values (
    v_student_id, p_item_id, v_due_at, v_interval_days, 2.5, v_repetitions,
    v_last_review_at, now(), p_fsrs_card, 'FSRS-6', p_desired_retention
  )
  on conflict (student_id, item_id) do update set
    due_at = excluded.due_at,
    interval_days = excluded.interval_days,
    ease_factor = excluded.ease_factor,
    repetitions = excluded.repetitions,
    last_reviewed_at = excluded.last_reviewed_at,
    updated_at = now(),
    fsrs_card = excluded.fsrs_card,
    fsrs_model_version = excluded.fsrs_model_version,
    fsrs_desired_retention = excluded.fsrs_desired_retention;

  insert into public.review_events (
    student_id, item_id, is_correct, mode, rating, interval_days,
    duration_seconds, fsrs_revlog
  )
  values (
    v_student_id, p_item_id, p_rating <> 'again', 'flashcard', p_rating,
    greatest(0, coalesce(p_previous_interval_days, 0)),
    greatest(0, coalesce(p_duration_seconds, 0)), p_fsrs_revlog
  );
end;
$function$;

revoke all on function public.record_student_fsrs_review(
  uuid, text, integer, numeric, jsonb, jsonb, numeric
) from public, anon;
grant execute on function public.record_student_fsrs_review(
  uuid, text, integer, numeric, jsonb, jsonb, numeric
) to authenticated;
