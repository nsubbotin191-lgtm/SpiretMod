alter table public.profiles
  add column if not exists seasonal_profile_frame text not null default 'none'
  check (seasonal_profile_frame in ('none','new_year_2027'));

create table if not exists private.spire_event_claims (
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id text not null,
  claimed_at timestamptz not null default now(),
  primary key (user_id, event_id)
);

create or replace function public.spire_claim_new_year_gift()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_inserted integer;
  v_balance bigint;
begin
  if v_user_id is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  insert into public.spire_wallets(user_id)
  values (v_user_id)
  on conflict (user_id) do nothing;

  perform 1 from public.spire_wallets
  where user_id = v_user_id
  for update;

  insert into private.spire_event_claims(user_id, event_id)
  values (v_user_id, 'new_year_2027')
  on conflict (user_id, event_id) do nothing;

  get diagnostics v_inserted = row_count;

  if v_inserted = 0 then
    select balance into v_balance from public.spire_wallets where user_id = v_user_id;
    return pg_catalog.jsonb_build_object(
      'ok', false, 'code', 'already_claimed',
      'balance', v_balance, 'frame', 'new_year_2027'
    );
  end if;

  update public.spire_wallets
  set balance = balance + 227, updated_at = pg_catalog.now()
  where user_id = v_user_id
  returning balance into v_balance;

  update public.profiles
  set seasonal_profile_frame = 'new_year_2027'
  where id = v_user_id;

  insert into public.spire_transactions(
    user_id, amount, kind, description, reference_id, idempotency_key
  ) values (
    v_user_id, 227, 'event_reward',
    'Новогодний подарок 2027: +227 SPR и рамка NEW YEAR',
    'new_year_2027', 'event:new_year_2027'
  )
  on conflict (user_id, idempotency_key) do nothing;

  return pg_catalog.jsonb_build_object(
    'ok', true, 'balance', v_balance,
    'amount', 227, 'frame', 'new_year_2027'
  );
end;
$$;

revoke all on function public.spire_claim_new_year_gift() from public, anon;
grant execute on function public.spire_claim_new_year_gift() to authenticated;
