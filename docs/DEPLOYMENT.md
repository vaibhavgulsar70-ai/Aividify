# Go live

## 1. Supabase

1. Create a project, then load the database:
   ```bash
   npx supabase login
   npx supabase link --project-ref YOUR_REF
   npx supabase db push
   ```
2. **Authentication > URL configuration**: set the site URL to your domain and add `https://YOUR_DOMAIN/**` as a redirect URL.
3. **Authentication > Sign in**: keep email confirmation on and set the minimum password length to 8.
4. **Authentication > SMTP**: add your own mail service. The built-in one sends only a few emails an hour.
5. **Storage > Settings**: raise the upload limit to 500 MB. The free plan caps files at 50 MB, which blocks longer videos.

The migrations create the private `assets` and `videos` buckets and the public `showcase` bucket.

## 2. The app

Host it anywhere that runs Next.js on Node 22. Set every value from `.env.example`:

- `APP_URL` is your public https address. Provider webhooks go there.
- `npm run secrets` creates `ENCRYPTION_KEY` and `CRON_SECRET`. **Back up `ENCRYPTION_KEY`.** Without it, saved provider keys can't be opened and must be entered again.
- `SUPABASE_SECRET_KEY`, `STRIPE_SECRET_KEY` and `ANTHROPIC_API_KEY` are server secrets.

## 3. The background worker

Open pages and webhooks move jobs along, but only the worker guarantees that jobs finish, time out and get refunded when nobody is watching. Choose one:

- **Vercel Pro**: add `vercel.json`. The free plan allows only daily jobs and refuses this file.
  ```json
  { "crons": [{ "path": "/api/cron/worker", "schedule": "* * * * *" }] }
  ```
- **Supabase**: turn on `pg_cron` and `pg_net`, then run:
  ```sql
  select cron.schedule('aividify-worker', '* * * * *', $$
    select net.http_get('https://YOUR_DOMAIN/api/cron/worker',
      headers := '{"Authorization":"Bearer YOUR_CRON_SECRET"}'::jsonb)
  $$);
  ```
- **Your own server**: keep `npm run worker` running.

## 4. AI providers

1. Register in your live app, then run `npm run admin:grant -- you@example.com` with the live Supabase values.
2. In **Admin > Providers**, paste a key. It is tested, encrypted and never shown again.
3. In **Admin > Models**, compare the credit prices with your provider's prices, and turn off models you don't want.
4. Set a spending limit in each provider's own dashboard.

## 5. Stripe

1. Create a monthly recurring price for each paid plan, and paste its `price_…` id in **Admin > Plans**. Make the amounts match.
2. Add a webhook to `https://YOUR_DOMAIN/api/webhooks/stripe` with these events:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`
3. Set `STRIPE_WEBHOOK_SECRET` to that webhook's signing secret.
4. Turn on the customer portal in Stripe and allow plan changes and cancellation.
5. Buy a plan and a credit pack in Stripe's test mode first.

## Before you announce it

- [ ] One real generation per enabled model, including one that fails, with its refund in Credits
- [ ] A test purchase, an upgrade and a cancellation
- [ ] A password reset to a real inbox
- [ ] Terms of service and a privacy policy
- [ ] Database backups on
