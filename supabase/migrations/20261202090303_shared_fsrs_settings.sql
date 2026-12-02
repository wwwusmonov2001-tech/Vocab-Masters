create table if not exists public.fsrs_settings (
 id boolean primary key default true check(id=true),
 desired_retention numeric not null default 0.90 check(desired_retention>=0.70 and desired_retention<=0.99),
 weights numeric[] null check(weights is null or (cardinality(weights)=21 and array_position(weights,null) is null)),
 learning_steps text[] not null default array['1m','10m']::text[] check(cardinality(learning_steps) between 1 and 5),
 relearning_steps text[] not null default array['10m']::text[] check(cardinality(relearning_steps) between 1 and 5),
 maximum_interval integer not null default 36500 check(maximum_interval between 1 and 36500),
 updated_by uuid null references public.profiles(id) on delete set null,
 updated_at timestamptz not null default now()
);
insert into public.fsrs_settings(id,desired_retention) values(true,0.90) on conflict(id) do nothing;
alter table public.fsrs_settings enable row level security;
grant select,update on public.fsrs_settings to authenticated;
drop policy if exists "Authenticated users read FSRS settings" on public.fsrs_settings;
create policy "Authenticated users read FSRS settings" on public.fsrs_settings for select to authenticated using(true);
drop policy if exists "Teachers update FSRS settings" on public.fsrs_settings;
create policy "Teachers update FSRS settings" on public.fsrs_settings for update to authenticated using((select private.is_teacher())) with check((select private.is_teacher()) and updated_by=(select auth.uid()));
