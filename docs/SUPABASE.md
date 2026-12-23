# Setting up accounts (D21)

Accounts are optional and stay hidden until these steps are done. The phone only ever talks to our own address, `/sb`, and our server passes requests to Supabase (rule 5).

## 1. Create the Supabase project

1. Create a project at supabase.com. An EU region keeps the copies in the EU.
2. In **Project Settings → API**, note the **Project URL** and the **anon public** key. Neither is secret.

## 2. Storage for the online copies

In **SQL Editor**, run:

```sql
-- One private bucket; each person sees only their own folder.
insert into storage.buckets (id, name, public, file_size_limit)
values ('backups', 'backups', false, 52428800)
on conflict (id) do nothing;

create policy "own copy: read"   on storage.objects for select to authenticated
  using (bucket_id = 'backups' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own copy: add"    on storage.objects for insert to authenticated
  with check (bucket_id = 'backups' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own copy: replace" on storage.objects for update to authenticated
  using (bucket_id = 'backups' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own copy: remove" on storage.objects for delete to authenticated
  using (bucket_id = 'backups' and (storage.foldername(name))[1] = auth.uid()::text);
```

## 3. Sign-in

- **Authentication → URL Configuration:** set **Site URL** to `https://hutbook.vercel.app` and add it, plus `http://localhost:5199`, under **Redirect URLs**.
- **Authentication → Providers → Email:** on. Keep "Confirm email" on, and set the minimum password length to 8.
- **Authentication → Providers → Google:** on. In Google Cloud Console, create an OAuth client (Web application) and set its redirect URI to the **Callback URL** Supabase shows (`https://<project>.supabase.co/auth/v1/callback`). Paste the client ID and secret into Supabase.
- Supabase's built-in email sender is for testing only and sends a few emails an hour. Before release, add an SMTP service under **Authentication → Emails**. That is a paid or separate service: decide before release.

## 4. Vercel

In the Vercel project's **Environment Variables**, for Production and Preview:

| Name | Value |
| --- | --- |
| `SUPABASE_URL` | the Project URL |
| `VITE_SUPABASE_ANON_KEY` | the anon public key |

Redeploy. The Welcome screen and Settings then show the account parts.

## Local testing

```sh
SUPABASE_URL=https://<project>.supabase.co VITE_SUPABASE_ANON_KEY=<key> pnpm --filter @hutbook/web dev --port 5199
```

## 5. Check it works

Once it's deployed, on a phone:

1. Open the app fresh and tap **Sign up with Google or email**.
2. Sign up with an email. A confirmation email arrives; open its link on the same phone.
3. Plan a trip, then **Settings → Online copy → Back up now**. It should say "Copy saved online at …".
4. On a second phone or a private browser window, tap **I have an account. Log in**, then **Bring my trips back to this phone**.
5. Repeat with **Continue with Google**.

## Decide before release

- **Confirmation emails.** Supabase's built-in sender allows only a few emails an hour. Add an email-sending service under **Authentication → Emails** (it may be paid).
- **Privacy of the online copy.** It holds the phone's key and every trip, and our server can read it. Encrypting it on the phone with a passphrase only the person knows would close that. Open in D21.
- **Google's button rules.** Google asks for its logo and colours on sign-in buttons; our look allows neither. Check Google's branding guidelines before release.
- **Large uploads.** Copies with many ticket files go through `api/sb.ts`; the size limit there is untested.
