create or replace function public.spire_track_profile_frame_collection()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
 if new.seasonal_profile_frame is not null and new.seasonal_profile_frame <> 'none' then
   insert into public.spire_profile_frames(user_id,frame_id)
   values (new.id,new.seasonal_profile_frame)
   on conflict (user_id,frame_id) do nothing;
 end if;
 return new;
end; $$;
drop trigger if exists spire_track_profile_frame_collection on public.profiles;
create trigger spire_track_profile_frame_collection
after insert or update of seasonal_profile_frame on public.profiles
for each row execute function public.spire_track_profile_frame_collection();
