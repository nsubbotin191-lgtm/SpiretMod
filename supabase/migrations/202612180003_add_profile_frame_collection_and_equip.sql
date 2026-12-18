create table if not exists public.spire_profile_frames (
  user_id uuid not null references auth.users(id) on delete cascade,
  frame_id text not null,
  acquired_at timestamptz not null default now(),
  primary key (user_id, frame_id),
  constraint spire_profile_frames_frame_id_check check (frame_id in ('new_year_2027'))
);
alter table public.spire_profile_frames enable row level security;
drop policy if exists "Users can view own profile frames" on public.spire_profile_frames;
create policy "Users can view own profile frames" on public.spire_profile_frames for select to authenticated using (auth.uid() = user_id);
insert into public.spire_profile_frames(user_id, frame_id)
select id, 'new_year_2027' from public.profiles
where seasonal_profile_frame = 'new_year_2027'
on conflict do nothing;
create or replace function public.spire_equip_profile_frame(p_frame_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user_id uuid := auth.uid();
begin
 if v_user_id is null then raise exception 'Not authenticated' using errcode='42501'; end if;
 if p_frame_id is null or p_frame_id not in ('none','new_year_2027') then
   raise exception 'Unknown profile frame' using errcode='22023';
 end if;
 if p_frame_id <> 'none' and not exists (
   select 1 from public.spire_profile_frames
   where user_id=v_user_id and frame_id=p_frame_id
 ) then raise exception 'Frame is not in your collection' using errcode='42501'; end if;
 update public.profiles set seasonal_profile_frame = case when p_frame_id='none' then 'none' else p_frame_id end where id=v_user_id;
 return pg_catalog.jsonb_build_object('ok',true,'equipped',p_frame_id);
end; $$;
revoke all on function public.spire_equip_profile_frame(text) from public, anon;
grant execute on function public.spire_equip_profile_frame(text) to authenticated;
