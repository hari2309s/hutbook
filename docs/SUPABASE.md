# Setting up accounts (D21, D48)

Accounts are optional and stay hidden until these steps are done. The phone only ever talks to our own address, `/sb`, and our server passes requests to Supabase (rule 5).

Email and password sign-up and log-in need steps 1 to 5. Google sign-in (step 6) can come later.

## 1. Create the Supabase project

1. Create a project at supabase.com. An EU region keeps the copies in the EU.
2. In **Project Settings → API**, note the **Project URL** and the **anon public** key. Neither is secret. Never use the `service_role` key anywhere.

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

Without it, signing in works but "Back up now" fails.

## 3. Email sign-in

- **Authentication → URL Configuration:**
  - **Site URL:** `https://hutbook.vercel.app`, with no slash at the end. The email templates build their links from it.
  - **Redirect URLs:** `https://hutbook.vercel.app/**`, and `http://localhost:5199/**` for testing on your computer. The `**` matters: the app adds a value to the address it returns to.
  - Only main is deployed, so no preview addresses are needed.
- **Authentication → Providers → Email:** turn it on. Keep "Confirm email" on: the app never says someone is signed up before they confirm (rule 2).
- **Password rules:** under **Authentication → Providers → Email** (or **Authentication → Policies**, depending on the dashboard version), set the minimum length to 8. Leave the extra character rules off. The app checks the strength itself and refuses easy passwords (`apps/web/src/passwordRules.ts`); a server rule the app doesn't know about would show up as Supabase's own English message. If your plan offers "Prevent use of leaked passwords", turn it on.

## 4. The two emails

Under **Authentication → Emails → Templates**, replace two templates. The HTML is in this repo; paste the whole file into the template's source.

| Template | Subject | File |
| --- | --- | --- |
| Confirm signup | Confirm your email for Hutbook | `docs/emails/confirm-signup.html` |
| Reset password | Choose a new password for Hutbook | `docs/emails/reset-password.html` |

- They use the app's colours (dark where the mail app supports it), its icon, and its fonts, all from `https://hutbook.vercel.app`, never Google.
- Their links go through our own address, `/sb/auth/v1/verify`, not straight to Supabase, so following one never reaches another site (rule 5). Our server passes the link to Supabase, and Supabase sends the person back to the app.
- **Test them once** after pasting: sign up with your own address and follow the link. If the link fails, put Supabase's own link back in both templates. Replace each `{{ .SiteURL }}/sb/auth/v1/verify?…` address, in the button and in the line under it, with `{{ .ConfirmationURL }}`, and tell us, so D48 can be changed.

**Who can get the emails:** Supabase's built-in sender is for testing. It sends only a few emails an hour, and recent projects can only send to members of your Supabase team (the notice under **Authentication → Emails** says which applies). That is enough to test with your own address. For anyone else to sign up, add an email service under **Authentication → Emails → SMTP Settings** (Resend, Postmark, Brevo and others). It's a separate service, maybe paid: decide before release.

## 5. Vercel

In the Vercel project's **Environment Variables**, for **Production**:

| Name | Value |
| --- | --- |
| `SUPABASE_URL` | the Project URL |
| `VITE_SUPABASE_ANON_KEY` | the anon public key |

Redeploy main: the key is built into the app, so it applies from the next build (which counts towards the daily build limit). Settings then shows "Online copy", and the first-run screens offer an account.

## 6. Google (later)

- **Authentication → Providers → Google:** on. In Google Cloud Console, create an OAuth client (Web application) and set its redirect URI to the **Callback URL** Supabase shows (`https://<project>.supabase.co/auth/v1/callback`). Paste the client ID and secret into Supabase.
- Google's own sign-in page is the one place the phone leaves our address (D21).

## What the app does with email links (D48)

- **Confirm signup:** the person comes back signed in. The link must be opened in the browser where they signed up; opened elsewhere, the app says so and suggests logging in.
- **Reset password:** the person comes back to "Choose a new password", typed twice, with the same strength check as signing up. It says "New password saved" only once Supabase has it.
- **An expired or used link:** the app says "That link has expired, or it was used already. Ask for a new one below."

## Local testing

```sh
SUPABASE_URL=https://<project>.supabase.co VITE_SUPABASE_ANON_KEY=<key> pnpm --filter @hutbook/web dev --port 5199
```

With `SUPABASE_URL` set, the dev server passes `/sb` on to Supabase, as our server does. Email links still point at the Site URL, so to follow one locally, change the start of the link to `http://localhost:5199`.
