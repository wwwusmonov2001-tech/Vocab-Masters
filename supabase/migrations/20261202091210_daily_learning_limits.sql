alter table public.student_card_progress add column if not exists first_reviewed_at timestamptz;
alter table public.fsrs_settings
 add column if not exists new_cards_per_day integer not null default 20 check(new_cards_per_day between 0 and 500),
 add column if not exists max_reviews_per_day integer not null default 200 check(max_reviews_per_day between 1 and 5000);
create or replace function private.set_first_reviewed_at()
returns trigger language plpgsql set search_path='' as $function$
begin
 if tg_op='INSERT' and new.first_reviewed_at is null then new.first_reviewed_at:=now();
 elsif tg_op='UPDATE' then new.first_reviewed_at:=old.first_reviewed_at; end if;
 return new;
end;$function$;
drop trigger if exists student_card_progress_first_reviewed_at on public.student_card_progress;
create trigger student_card_progress_first_reviewed_at before insert or update on public.student_card_progress
for each row execute function private.set_first_reviewed_at();
