# Turning on accounts (free)

Until this is done, the site already works: everyone can follow teams, national teams and games, and the choices are saved on their own phone or computer. These steps add sign-in, so the same choices appear on every device a person uses.

Everything below is free. No credit card is needed.

## 1. Create the Supabase project (5 minutes)

1. Go to <https://supabase.com> and sign up (you can use your GitHub account).
2. Click **New project**. Name it `match-finder`, pick a database password (keep it somewhere safe), choose the region **West EU (Ireland)** or **Central EU (Frankfurt)**, and keep the **Free** plan.
3. Wait about a minute for the project to start.

## 2. Create the table

1. In the project, open **SQL Editor** → **New query**.
2. Paste the whole content of [`supabase/schema.sql`](../supabase/schema.sql) and click **Run**. It should say "Success. No rows returned".

The table has row-level security: each person can only read and change their own row, even though the key in the website is public.

## 3. Set the website address

Open **Authentication** → **URL Configuration**:

- **Site URL**: `https://tiagofdias.github.io/MATCH-FINDER/`
- **Redirect URLs**: add `https://tiagofdias.github.io/MATCH-FINDER/**` and, for testing on your computer, `http://localhost:5173/**`

## 4. Email sign-in

Email and password work immediately. Supabase sends the "confirm your email" and "reset password" messages for you.

Optional, recommended: the free built-in email service sends only a few emails per hour. If many people register, open **Authentication** → **SMTP Settings** and connect a free provider such as Brevo (300 emails a day free).

Optional: in **Authentication** → **Email Templates** you can translate the messages to Portuguese.

## 5. "Continuar com Google" button (10 minutes)

1. Go to <https://console.cloud.google.com/>, create a project named `Match Finder`.
2. **APIs & Services** → **OAuth consent screen**: choose **External**, fill in the app name `Match Finder` and your email, save. Under **Audience**, click **Publish app**.
3. **APIs & Services** → **Credentials** → **Create credentials** → **OAuth client ID** → type **Web application**.
   - **Authorised JavaScript origins**: `https://tiagofdias.github.io`
   - **Authorised redirect URIs**: the callback URL shown in Supabase under **Authentication** → **Sign In / Providers** → **Google** (it looks like `https://<your-project>.supabase.co/auth/v1/callback`).
4. Copy the **Client ID** and **Client secret** into that same Google section in Supabase and switch Google **on**.

## 6. Give the keys to the website

1. In Supabase, open **Project Settings** → **API** (or **Data API**). Copy the **Project URL** and the **anon public** key.
2. On GitHub, open the repository → **Settings** → **Secrets and variables** → **Actions** → **Variables** tab → **New repository variable**, and add:
   - `SUPABASE_URL` = the Project URL
   - `SUPABASE_ANON_KEY` = the anon public key
3. Run the workflow (**Actions** → **Scrape Match Schedules & Deploy** → **Run workflow**) or wait for the next automatic run.

The "Entrar" button then shows Google and email sign-in. The workflow also contacts Supabase on every run, so the free project never pauses for inactivity.

## Testing on your computer

Create `frontend/.env.local` (it is ignored by Git) with:

```
VITE_SUPABASE_URL=https://<your-project>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon public key>
```

then run `npm run dev` and open <http://localhost:5173>.

## Limits of the free plan

- 50,000 monthly active users and 500 MB of database: far more than this site needs.
- Google sign-in inside the Android app wrapper needs extra native setup and is not included; email and password work there.
