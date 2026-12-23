-- Money and queue logic lives in the database so each step is one atomic transaction.
-- Everything here is callable by service_role only (see the revoke at the end).

create function public.app_setting(p_key text, p_default jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select value from public.platform_settings where key = p_key), p_default)
$$;

-- ───────────────────────── sign-up ─────────────────────────
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_credits integer;
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''), left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120));
  select monthly_credits into v_credits from public.plans where id = 'free';
  insert into public.subscriptions (user_id, plan_id) values (new.id, 'free');
  insert into public.credit_accounts (user_id, balance) values (new.id, coalesce(v_credits, 0));
  if coalesce(v_credits, 0) > 0 then
    insert into public.credit_transactions (user_id, type, amount, balance_after, description, idempotency_key)
    values (new.id, 'grant', v_credits, v_credits, 'Welcome credits', 'welcome:' || new.id);
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.handle_user_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end $$;
create trigger on_auth_user_email after update of email on auth.users
  for each row when (old.email is distinct from new.email) execute function public.handle_user_email();

-- ───────────────────────── credits ─────────────────────────
-- Applies one ledger entry. Returns false when the idempotency key was already used.
create function public.apply_credits(
  p_user uuid, p_type public.credit_tx_type, p_amount integer, p_description text, p_key text,
  p_job uuid default null, p_payment uuid default null, p_actor uuid default null
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_balance integer; v_held integer;
begin
  select balance, held into v_balance, v_held from public.credit_accounts where user_id = p_user for update;
  if not found then raise exception 'ACCOUNT_NOT_FOUND'; end if;
  if exists (select 1 from public.credit_transactions where idempotency_key = p_key) then return false; end if;
  if v_balance + p_amount < v_held then raise exception 'INSUFFICIENT_CREDITS'; end if;
  update public.credit_accounts set balance = balance + p_amount where user_id = p_user;
  insert into public.credit_transactions
    (user_id, type, amount, balance_after, description, job_id, payment_id, actor_id, idempotency_key)
  values (p_user, p_type, p_amount, v_balance + p_amount, p_description, p_job, p_payment, p_actor, p_key);
  return true;
end $$;

-- Monthly refill for free and manually assigned plans. Stripe plans refill on invoice.paid.
create function public.refill_due_subscriptions(p_user uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare s record; v_balance integer; v_amount integer; v_start timestamptz; n integer := 0;
begin
  for s in
    select sub.*, p.monthly_credits, p.name as plan_name
    from public.subscriptions sub join public.plans p on p.id = sub.plan_id
    where sub.source <> 'stripe' and sub.status = 'active' and sub.current_period_end <= now()
      and (p_user is null or sub.user_id = p_user)
    limit 500 for update of sub skip locked
  loop
    v_start := s.current_period_end;
    while v_start + interval '1 month' <= now() loop v_start := v_start + interval '1 month'; end loop;
    select balance into v_balance from public.credit_accounts where user_id = s.user_id;
    -- Free credits top up to the allowance and do not pile up; manual paid plans add in full.
    v_amount := case when s.source = 'free' then greatest(s.monthly_credits - v_balance, 0) else s.monthly_credits end;
    if v_amount > 0 then
      perform public.apply_credits(s.user_id, 'grant', v_amount, s.plan_name || ' plan monthly credits',
        'refill:' || s.id || ':' || extract(epoch from v_start)::bigint);
    end if;
    update public.subscriptions
      set current_period_start = v_start, current_period_end = v_start + interval '1 month' where id = s.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ───────────────────────── jobs ─────────────────────────
-- Creates p_count jobs, holding credits for all of them or none of them.
create function public.create_generation_jobs(
  p_user uuid, p_count integer, p_cost_each integer, p_duration integer, p_resolution integer,
  p_workflow text, p_mode public.generation_mode, p_model text, p_prompt text, p_params jsonb,
  p_idempotency_key text, p_project uuid default null, p_scene uuid default null,
  p_input_asset uuid default null, p_reference_asset uuid default null
) returns setof public.generation_jobs
language plpgsql security definer set search_path = '' as $$
declare
  v_plan public.plans; v_model public.ai_models; v_account public.credit_accounts;
  v_batch uuid := gen_random_uuid(); v_active integer; v_today integer;
begin
  -- The account row is the per-user lock: two simultaneous requests cannot both pass the checks.
  select * into v_account from public.credit_accounts where user_id = p_user for update;
  if not found then raise exception 'ACCOUNT_NOT_FOUND'; end if;

  if exists (select 1 from public.generation_jobs where user_id = p_user and idempotency_key = p_idempotency_key || ':1') then
    return query select * from public.generation_jobs
      where user_id = p_user and batch_id = (select batch_id from public.generation_jobs
        where user_id = p_user and idempotency_key = p_idempotency_key || ':1') order by idempotency_key;
    return;
  end if;

  if (select suspended from public.profiles where id = p_user) then raise exception 'ACCOUNT_SUSPENDED'; end if;
  if (public.app_setting('generation_enabled', 'true'))::text <> 'true' then raise exception 'GENERATION_PAUSED'; end if;

  select p.* into v_plan from public.subscriptions s
    join public.plans p on p.id = case when s.status in ('active', 'trialing', 'past_due') then s.plan_id else 'free' end
    where s.user_id = p_user;
  select * into v_model from public.ai_models where id = p_model and enabled;
  if not found then raise exception 'MODEL_UNAVAILABLE'; end if;
  if not exists (select 1 from public.ai_providers where id = v_model.provider_id and enabled) then raise exception 'MODEL_UNAVAILABLE'; end if;
  if not (p_mode = any (v_model.modes)) then raise exception 'MODE_UNSUPPORTED'; end if;
  if v_plan.model_ids is not null and not (p_model = any (v_plan.model_ids)) then raise exception 'PLAN_MODEL'; end if;
  if p_resolution > v_plan.max_resolution then raise exception 'PLAN_RESOLUTION'; end if;
  if p_duration > v_plan.max_duration then raise exception 'PLAN_DURATION'; end if;
  if p_count < 1 or p_count > 4 or p_cost_each < 0 then raise exception 'INVALID_REQUEST'; end if;

  select count(*) into v_active from public.generation_jobs
    where user_id = p_user and status in ('queued', 'submitting', 'processing', 'finalizing');
  if v_active + p_count > v_plan.max_concurrent_jobs then raise exception 'PLAN_CONCURRENCY'; end if;
  select count(*) into v_today from public.generation_jobs
    where user_id = p_user and created_at > now() - interval '24 hours';
  if v_today + p_count > v_plan.daily_generations then raise exception 'PLAN_DAILY_LIMIT'; end if;
  if v_account.balance - v_account.held < p_cost_each * p_count then raise exception 'INSUFFICIENT_CREDITS'; end if;

  update public.credit_accounts set held = held + p_cost_each * p_count where user_id = p_user;
  return query
    insert into public.generation_jobs
      (user_id, project_id, scene_id, batch_id, workflow, mode, provider_id, model_id, prompt, params,
       input_asset_id, reference_asset_id, credits_cost, idempotency_key)
    select p_user, p_project, p_scene, v_batch, p_workflow, p_mode, v_model.provider_id, p_model, p_prompt,
           -- Extra outputs need their own seed, otherwise every copy would be identical.
           case when p_params #> '{settings,seed}' is not null and i > 1
                then jsonb_set(p_params, '{settings,seed}', to_jsonb((p_params #>> '{settings,seed}')::bigint + i - 1)) else p_params end,
           p_input_asset, p_reference_asset, p_cost_each, p_idempotency_key || ':' || i
    from generate_series(1, p_count) i
    returning *;
end $$;

-- Hands due jobs to one worker. A crashed worker's jobs return after the lock expires.
create function public.claim_generation_jobs(p_limit integer default 10, p_job uuid default null, p_lock_seconds integer default 280)
returns setof public.generation_jobs
language sql security definer set search_path = '' as $$
  with due as (
    select id from public.generation_jobs
    where status in ('queued', 'submitting', 'processing', 'finalizing')
      and next_run_at <= now() and (locked_until is null or locked_until < now())
      and (p_job is null or id = p_job)
    order by next_run_at limit p_limit for update skip locked
  )
  update public.generation_jobs j
    set locked_until = now() + make_interval(secs => p_lock_seconds), lock_token = gen_random_uuid()
    from due where j.id = due.id returning j.*
$$;

create function public.lock_job(p_job uuid, p_token uuid) returns public.generation_jobs
language plpgsql security definer set search_path = '' as $$
declare v public.generation_jobs;
begin
  -- Account first, then job: the same order as create_generation_jobs, so they cannot deadlock.
  perform 1 from public.credit_accounts a join public.generation_jobs j on j.user_id = a.user_id where j.id = p_job for update of a;
  select * into v from public.generation_jobs where id = p_job for update;
  if not found or v.lock_token is distinct from p_token
     or v.status not in ('queued', 'submitting', 'processing', 'finalizing') then
    raise exception 'JOB_LOCK_LOST';
  end if;
  return v;
end $$;

create function public.job_submitting(p_job uuid, p_token uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_job(p_job, p_token);
  update public.generation_jobs set status = 'submitting', attempts = attempts + 1 where id = p_job;
end $$;

-- The provider accepted the request, so the hold becomes a real charge.
create function public.job_accepted(p_job uuid, p_token uuid, p_request_id text, p_state jsonb, p_delay integer) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.generation_jobs;
begin
  v := public.lock_job(p_job, p_token);
  if v.credit_state = 'held' then
    update public.credit_accounts set held = held - v.credits_cost where user_id = v.user_id;
    if v.credits_cost > 0 then
      perform public.apply_credits(v.user_id, 'charge', -v.credits_cost, 'Video generation', 'charge:' || v.id, v.id);
    end if;
  end if;
  update public.generation_jobs set status = 'processing', credit_state = 'charged', provider_request_id = p_request_id,
    provider_state = p_state, accepted_at = now(), attempts = 0, error_code = null, error_message = null,
    next_run_at = now() + make_interval(secs => p_delay), locked_until = null, lock_token = null where id = p_job;
end $$;

-- Give the job back to the queue: a retry after a transient error, or the next poll.
create function public.job_reschedule(p_job uuid, p_token uuid, p_status public.job_status, p_delay integer,
  p_progress numeric default null, p_state jsonb default null, p_count_attempt boolean default false,
  p_code text default null, p_message text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_job(p_job, p_token);
  update public.generation_jobs set status = p_status, progress = coalesce(p_progress, progress),
    provider_state = coalesce(p_state, provider_state),
    attempts = case when p_count_attempt then attempts + 1 else attempts end,
    error_code = p_code, error_message = p_message,
    next_run_at = now() + make_interval(secs => p_delay), locked_until = null, lock_token = null where id = p_job;
end $$;

-- Terminal failure or cancel: drop the hold, or refund the charge when it is eligible.
create function public.job_ended(p_job uuid, p_token uuid, p_status public.job_status, p_code text, p_message text, p_refund boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.generation_jobs; v_state public.credit_state;
begin
  if p_status not in ('failed', 'canceled') then raise exception 'INVALID_REQUEST'; end if;
  v := public.lock_job(p_job, p_token);
  v_state := v.credit_state;
  if v.credit_state = 'held' then
    update public.credit_accounts set held = held - v.credits_cost where user_id = v.user_id;
    v_state := 'released';
  elsif v.credit_state = 'charged' and p_refund then
    if v.credits_cost > 0 then
      perform public.apply_credits(v.user_id, 'refund', v.credits_cost, 'Refund: generation did not complete', 'refund:' || v.id, v.id);
    end if;
    v_state := 'refunded';
  end if;
  update public.generation_jobs set status = p_status, credit_state = v_state, error_code = p_code, error_message = p_message,
    finished_at = now(), locked_until = null, lock_token = null where id = p_job;
end $$;

create function public.job_succeeded(p_job uuid, p_token uuid, p_path text, p_mime text, p_size bigint,
  p_width integer, p_height integer, p_duration numeric) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v public.generation_jobs; v_video uuid;
begin
  v := public.lock_job(p_job, p_token);
  insert into public.videos (user_id, job_id, project_id, title, path, mime, size_bytes, width, height, duration_seconds)
  values (v.user_id, v.id, v.project_id, coalesce(nullif(left(regexp_replace(coalesce(v.params ->> 'user_prompt', v.prompt), '\s+', ' ', 'g'), 80), ''), 'Untitled'),
          p_path, p_mime, p_size, p_width, p_height, p_duration)
  returning id into v_video;
  update public.generation_jobs set status = 'succeeded', progress = 1, finished_at = now(), error_code = null,
    error_message = null, locked_until = null, lock_token = null where id = p_job;
  return v_video;
end $$;

-- Lets a user's cancel request take the job from the queue, unless a worker holds it right now.
create function public.claim_job_for_cancel(p_job uuid, p_user uuid) returns setof public.generation_jobs
language sql security definer set search_path = '' as $$
  update public.generation_jobs set locked_until = now() + interval '60 seconds', lock_token = gen_random_uuid()
  where id = p_job and user_id = p_user and status in ('queued', 'processing')
    and (locked_until is null or locked_until < now())
  returning *
$$;

-- ───────────────────────── billing ─────────────────────────
-- Records a verified payment once and grants its credits once.
create function public.record_payment(p_user uuid, p_kind text, p_amount integer, p_currency text, p_credits integer,
  p_plan text, p_payment_id text, p_description text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.payments (user_id, kind, status, amount_cents, currency, credits, plan_id, provider_payment_id)
  values (p_user, p_kind, 'paid', p_amount, p_currency, p_credits, p_plan, p_payment_id)
  on conflict (provider, provider_payment_id) do nothing returning id into v_id;
  if v_id is null then return false; end if;
  if p_credits > 0 then
    perform public.apply_credits(p_user, case when p_kind = 'credits' then 'purchase' else 'grant' end::public.credit_tx_type,
      p_credits, p_description, 'payment:' || p_payment_id, null, v_id);
  end if;
  return true;
end $$;

-- ───────────────────────── rate limits, usage ─────────────────────────
create function public.hit_rate_limit(p_key text, p_limit integer, p_window integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window) * p_window); v_hits integer;
begin
  insert into public.rate_limits (key, window_start) values (p_key, v_start)
  on conflict (key, window_start) do update set hits = public.rate_limits.hits + 1 returning hits into v_hits;
  return v_hits <= p_limit;
end $$;

create function public.cleanup_operational_data() returns void
language sql security definer set search_path = '' as $$
  delete from public.rate_limits where window_start < now() - interval '2 days';
  delete from public.webhook_events where received_at < now() - interval '60 days';
  delete from public.api_errors where created_at < now() - interval '90 days';
$$;

create function public.admin_overview(p_days integer default 14) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'new_users', (select count(*) from public.profiles where created_at > now() - make_interval(days => p_days)),
    'paying', (select count(*) from public.subscriptions where source = 'stripe' and status = 'active'),
    'jobs', (select count(*) from public.generation_jobs where created_at > now() - make_interval(days => p_days)),
    'succeeded', (select count(*) from public.generation_jobs where status = 'succeeded' and created_at > now() - make_interval(days => p_days)),
    'failed', (select count(*) from public.generation_jobs where status = 'failed' and created_at > now() - make_interval(days => p_days)),
    'active', (select count(*) from public.generation_jobs where status in ('queued','submitting','processing','finalizing')),
    'credits_used', (select coalesce(-sum(amount), 0) from public.credit_transactions where type in ('charge','refund') and created_at > now() - make_interval(days => p_days)),
    'revenue', (select coalesce(jsonb_object_agg(currency, cents), '{}') from (select currency, sum(amount_cents) cents from public.payments
                where status = 'paid' and created_at > now() - make_interval(days => p_days) group by currency) r),
    'open_tickets', (select count(*) from public.support_tickets where status = 'open'),
    'daily', (select jsonb_agg(jsonb_build_object('day', d::date, 'succeeded', s, 'failed', f) order by d) from (
        select d, count(j.id) filter (where j.status = 'succeeded') s, count(j.id) filter (where j.status = 'failed') f
        from generate_series(date_trunc('day', now()) - make_interval(days => p_days - 1), date_trunc('day', now()), interval '1 day') d
        left join public.generation_jobs j on j.created_at >= d and j.created_at < d + interval '1 day' group by d) x),
    'by_model', (select coalesce(jsonb_agg(m), '[]') from (select model_id, count(*) jobs, count(*) filter (where status = 'failed') failed
        from public.generation_jobs where created_at > now() - make_interval(days => p_days) group by model_id order by 2 desc limit 10) m)
  )
$$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
