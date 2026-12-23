-- Aividify core schema.
-- Rule of thumb: the browser may read a user's own rows (RLS) and nothing else.
-- Every write to money, jobs, plans or providers goes through the server.

create extension if not exists pgcrypto with schema extensions;

-- ───────────────────────── enums ─────────────────────────
create type public.app_role        as enum ('user', 'admin');
create type public.generation_mode as enum ('text_to_video', 'image_to_video', 'video_to_video', 'character');
create type public.job_status      as enum ('queued', 'submitting', 'processing', 'finalizing', 'succeeded', 'failed', 'canceled');
create type public.credit_state    as enum ('held', 'charged', 'released', 'refunded');
create type public.asset_kind      as enum ('image', 'video', 'audio');
create type public.asset_status    as enum ('pending', 'ready');
create type public.project_kind    as enum ('editor', 'story', 'ad');
create type public.credit_tx_type  as enum ('grant', 'purchase', 'charge', 'refund', 'adjustment');
create type public.payment_status  as enum ('pending', 'paid', 'failed', 'refunded');
create type public.ticket_status   as enum ('open', 'answered', 'closed');

create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ───────────────────────── users ─────────────────────────
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  full_name   text not null default '' check (char_length(full_name) <= 120),
  company     text not null default '' check (char_length(company) <= 120),
  role        public.app_role not null default 'user',
  suspended   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index profiles_created_idx on public.profiles (created_at desc);
create index profiles_email_idx   on public.profiles (lower(email));

-- ───────────────────────── plans and billing ─────────────────────────
create table public.plans (
  id                   text primary key check (id ~ '^[a-z0-9_-]{2,40}$'),
  name                 text not null,
  tagline              text not null default '',
  price_cents          integer not null default 0 check (price_cents >= 0),
  currency             text not null default 'usd',
  monthly_credits      integer not null default 0 check (monthly_credits >= 0),
  daily_generations    integer not null default 5 check (daily_generations > 0),
  max_concurrent_jobs  integer not null default 1 check (max_concurrent_jobs > 0),
  max_resolution       integer not null default 720 check (max_resolution in (480, 720, 1080, 2160)),
  max_duration         integer not null default 5 check (max_duration > 0),
  model_ids            text[],              -- null means every enabled model
  features             text[] not null default '{}',
  stripe_price_id      text unique,
  contact_sales        boolean not null default false,
  is_active            boolean not null default true,
  sort                 integer not null default 0,
  updated_at           timestamptz not null default now()
);

create table public.subscriptions (
  id                     uuid primary key default gen_random_uuid(),
  user_id                uuid not null unique references public.profiles (id) on delete cascade,
  plan_id                text not null references public.plans (id),
  status                 text not null default 'active'
                         check (status in ('active', 'trialing', 'past_due', 'canceled', 'incomplete', 'unpaid', 'paused')),
  source                 text not null default 'free' check (source in ('free', 'stripe', 'manual')),
  stripe_customer_id     text unique,
  stripe_subscription_id text unique,
  current_period_start   timestamptz not null default now(),
  current_period_end     timestamptz not null default now() + interval '1 month',
  cancel_at_period_end   boolean not null default false,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create index subscriptions_plan_idx   on public.subscriptions (plan_id);
create index subscriptions_period_idx on public.subscriptions (current_period_end) where source <> 'stripe';

create table public.credit_accounts (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  balance    integer not null default 0 check (balance >= 0),
  held       integer not null default 0 check (held >= 0),
  updated_at timestamptz not null default now(),
  check (held <= balance)
);

create table public.payments (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.profiles (id) on delete cascade,
  kind                text not null check (kind in ('subscription', 'credits')),
  status              public.payment_status not null default 'pending',
  amount_cents        integer not null check (amount_cents >= 0),
  currency            text not null,
  credits             integer not null default 0,
  plan_id             text references public.plans (id),
  provider            text not null default 'stripe',
  provider_payment_id text not null,
  created_at          timestamptz not null default now(),
  unique (provider, provider_payment_id)
);
create index payments_user_idx on public.payments (user_id, created_at desc);

-- ───────────────────────── providers and models ─────────────────────────
create table public.ai_providers (
  id               text primary key,
  name             text not null,
  enabled          boolean not null default true,
  website          text not null default '',
  key_ciphertext   text,        -- AES-256-GCM, only the server can open it
  key_last4        text,
  key_updated_at   timestamptz,
  last_check_at    timestamptz,
  last_check_ok    boolean,
  last_check_error text,
  updated_at       timestamptz not null default now()
);

create table public.ai_models (
  id                 text primary key check (id ~ '^[a-z0-9._-]{2,60}$'),
  provider_id        text not null references public.ai_providers (id),
  name               text not null,
  description        text not null default '',
  modes              public.generation_mode[] not null check (cardinality(modes) > 0),
  capabilities       jsonb not null,   -- what the UI may offer
  request_map        jsonb not null,   -- how the server speaks to the provider
  credits_per_second jsonb not null,   -- {"720": 10, "1080": 16}
  enabled            boolean not null default true,
  sort               integer not null default 0,
  updated_at         timestamptz not null default now()
);
create index ai_models_provider_idx on public.ai_models (provider_id);

-- ───────────────────────── user content ─────────────────────────
create table public.assets (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles (id) on delete cascade,
  kind             public.asset_kind not null,
  status           public.asset_status not null default 'pending',
  name             text not null check (char_length(name) <= 200),
  path             text not null unique,
  mime             text not null,
  size_bytes       bigint not null check (size_bytes > 0),
  width            integer,
  height           integer,
  duration_seconds numeric(10, 3),
  created_at       timestamptz not null default now()
);
create index assets_user_idx    on public.assets (user_id, created_at desc);
create index assets_pending_idx on public.assets (created_at) where status = 'pending';

create table public.projects (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       public.project_kind not null default 'editor',
  name       text not null default 'Untitled project' check (char_length(name) between 1 and 160),
  data       jsonb not null default '{}' check (pg_column_size(data) < 1000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index projects_user_idx on public.projects (user_id, updated_at desc);

create table public.generation_jobs (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.profiles (id) on delete cascade,
  project_id          uuid references public.projects (id) on delete set null,
  scene_id            uuid,
  batch_id            uuid not null,
  workflow            text not null default 'text',
  mode                public.generation_mode not null,
  provider_id         text not null references public.ai_providers (id),
  model_id            text not null references public.ai_models (id),
  prompt              text not null default '',
  params              jsonb not null default '{}',
  input_asset_id      uuid references public.assets (id) on delete set null,
  reference_asset_id  uuid references public.assets (id) on delete set null,
  status              public.job_status not null default 'queued',
  provider_request_id text,
  provider_state      jsonb not null default '{}',
  progress            numeric(4, 3) check (progress between 0 and 1),
  credits_cost        integer not null check (credits_cost >= 0),
  credit_state        public.credit_state not null default 'held',
  attempts            integer not null default 0,
  next_run_at         timestamptz not null default now(),
  locked_until        timestamptz,
  lock_token          uuid,
  error_code          text,
  error_message       text,
  idempotency_key     text not null,
  created_at          timestamptz not null default now(),
  accepted_at         timestamptz,
  finished_at         timestamptz,
  updated_at          timestamptz not null default now(),
  unique (user_id, idempotency_key)
);
create index jobs_user_idx    on public.generation_jobs (user_id, created_at desc);
create index jobs_queue_idx   on public.generation_jobs (next_run_at) where status in ('queued', 'submitting', 'processing', 'finalizing');
create index jobs_active_idx  on public.generation_jobs (user_id) where status in ('queued', 'submitting', 'processing', 'finalizing');
create index jobs_project_idx on public.generation_jobs (project_id);
create index jobs_created_idx on public.generation_jobs (created_at desc);
create index jobs_model_idx   on public.generation_jobs (model_id);

create table public.videos (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles (id) on delete cascade,
  job_id           uuid unique references public.generation_jobs (id) on delete set null,
  project_id       uuid references public.projects (id) on delete set null,
  source           text not null default 'generated' check (source in ('generated', 'export')),
  title            text not null default 'Untitled' check (char_length(title) between 1 and 160),
  path             text not null unique,
  mime             text not null default 'video/mp4',
  size_bytes       bigint not null default 0,
  width            integer,
  height           integer,
  duration_seconds numeric(10, 3),
  saved            boolean not null default false,
  created_at       timestamptz not null default now()
);
create index videos_user_idx on public.videos (user_id, created_at desc);

create table public.project_scenes (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  position   integer not null,
  title      text not null default '',
  narration  text not null default '',
  prompt     text not null default '',
  duration   integer not null default 5 check (duration between 1 and 60),
  job_id     uuid references public.generation_jobs (id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (project_id, position) deferrable initially deferred
);
alter table public.generation_jobs
  add constraint generation_jobs_scene_fk foreign key (scene_id) references public.project_scenes (id) on delete set null;

create table public.credit_transactions (
  id              bigint generated always as identity primary key,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  type            public.credit_tx_type not null,
  amount          integer not null check (amount <> 0),
  balance_after   integer not null,
  description     text not null default '',
  job_id          uuid references public.generation_jobs (id) on delete set null,
  payment_id      uuid references public.payments (id) on delete set null,
  actor_id        uuid references public.profiles (id) on delete set null,
  idempotency_key text not null unique,
  created_at      timestamptz not null default now()
);
create index credit_tx_user_idx on public.credit_transactions (user_id, created_at desc);

-- ───────────────────────── support, operations ─────────────────────────
create table public.support_tickets (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  subject    text not null check (char_length(subject) between 3 and 160),
  category   text not null default 'general' check (category in ('general', 'billing', 'generation', 'account')),
  status     public.ticket_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tickets_user_idx   on public.support_tickets (user_id, updated_at desc);
create index tickets_status_idx on public.support_tickets (status, updated_at desc);

create table public.support_messages (
  id         bigint generated always as identity primary key,
  ticket_id  uuid not null references public.support_tickets (id) on delete cascade,
  author_id  uuid references public.profiles (id) on delete set null,
  from_staff boolean not null default false,
  body       text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index support_messages_ticket_idx on public.support_messages (ticket_id, id);

create table public.api_errors (
  id          bigint generated always as identity primary key,
  provider_id text,
  model_id    text,
  job_id      uuid references public.generation_jobs (id) on delete set null,
  stage       text not null,
  code        text not null,
  message     text not null,
  http_status integer,
  created_at  timestamptz not null default now()
);
create index api_errors_created_idx on public.api_errors (created_at desc);

create table public.webhook_events (
  source      text not null,
  event_id    text not null,
  received_at timestamptz not null default now(),
  primary key (source, event_id)
);

create table public.platform_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

create table public.audit_log (
  id         bigint generated always as identity primary key,
  actor_id   uuid references public.profiles (id) on delete set null,
  action     text not null,
  target     text not null default '',
  detail     jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_created_idx on public.audit_log (created_at desc);

create table public.rate_limits (
  key          text not null,
  window_start timestamptz not null,
  hits         integer not null default 1,
  primary key (key, window_start)
);

-- Real videos an admin chose to show on the landing page.
create table public.showcase_items (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  prompt     text not null default '',
  model_name text not null default '',
  path       text not null unique,
  created_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['profiles','plans','subscriptions','credit_accounts','ai_providers','ai_models',
                           'projects','generation_jobs','project_scenes','support_tickets','platform_settings'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_touch', t);
  end loop;
end $$;
