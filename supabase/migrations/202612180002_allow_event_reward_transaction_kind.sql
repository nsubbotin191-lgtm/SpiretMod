alter table public.spire_transactions drop constraint if exists spire_transactions_kind_check;

alter table public.spire_transactions
  add constraint spire_transactions_kind_check
  check (kind = any (array[
    'daily_bonus'::text,
    'task_reward'::text,
    'shop_purchase'::text,
    'admin_grant'::text,
    'event_reward'::text
  ]));
