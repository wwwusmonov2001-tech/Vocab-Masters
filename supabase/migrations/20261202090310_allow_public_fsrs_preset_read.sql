grant select on public.fsrs_settings to anon;
drop policy if exists "Public can read FSRS settings" on public.fsrs_settings;
create policy "Public can read FSRS settings" on public.fsrs_settings for select to anon using(true);
