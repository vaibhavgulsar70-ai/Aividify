-- Row level security. Start from zero access, then open the few reads the browser needs.

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
grant usage, select on all sequences in schema public to service_role;

-- Own-row reads.
do $$
declare t text;
begin
  foreach t in array array['subscriptions','credit_accounts','credit_transactions','payments','assets',
                           'projects','project_scenes','generation_jobs','videos','support_tickets'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy "own rows" on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
  end loop;
end $$;

grant select on public.profiles to authenticated;
create policy "own profile" on public.profiles for select to authenticated using (id = (select auth.uid()));
-- Column grant: a user can rename themselves but can never touch role or suspended.
grant update (full_name, company) on public.profiles to authenticated;
create policy "edit own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

grant select on public.support_messages to authenticated;
create policy "own ticket messages" on public.support_messages for select to authenticated
  using (exists (select 1 from public.support_tickets t where t.id = ticket_id and t.user_id = (select auth.uid())));

-- Public catalogue.
grant select on public.plans, public.showcase_items to anon, authenticated;
create policy "active plans" on public.plans for select to anon, authenticated using (is_active);
create policy "showcase" on public.showcase_items for select to anon, authenticated using (true);

-- ai_providers, ai_models, api_errors, webhook_events, platform_settings, audit_log
-- and rate_limits have no policies: only the server's secret key reads them.

-- ───────────────────────── storage ─────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('assets', 'assets', false, 209715200,
     array['image/png','image/jpeg','image/webp','video/mp4','video/quicktime','video/webm','audio/mpeg','audio/wav','audio/x-wav','audio/mp4','audio/ogg']),
  ('videos', 'videos', false, 524288000, array['video/mp4','video/webm','video/quicktime']),
  ('showcase', 'showcase', true, 104857600, array['video/mp4','video/webm'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Files live under "<user id>/…". Uploads use server-issued signed URLs, so no insert policy exists.
create policy "read own files" on storage.objects for select to authenticated
  using (bucket_id in ('assets', 'videos') and (storage.foldername(name))[1] = (select auth.uid())::text);
