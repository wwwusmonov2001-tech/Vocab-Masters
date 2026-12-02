alter table public.student_card_progress
 add column if not exists fsrs_card jsonb,
 add column if not exists fsrs_model_version text,
 add column if not exists fsrs_desired_retention numeric;
alter table public.review_events add column if not exists fsrs_revlog jsonb;
drop function if exists public.record_student_fsrs_review(uuid,text,integer,numeric,jsonb,jsonb,numeric);
