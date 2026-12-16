# PITWALL Web (`app.pitwalloverlay.com`) & `/s/:id` Sharing Setup

`apps/web` works **100% offline/client-side** out of the box on `/analyze` (drag & drop any exported `.json` or `.json.gz` session, or explore the built-in Le Mans Hypercar demo).

To activate **1-click shareable links (`/s/:id`)** from both Desktop and Web, connect a free Supabase project (0 €/month tier) in ~5 minutes.

---

## 1. Create the Supabase project & apply the schema

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New query**, paste the contents of [`supabase/migrations/0001_shared_sessions.sql`](../supabase/migrations/0001_shared_sessions.sql), and run it.
   - Creates `public.shared_sessions` with Row Level Security (immutable insert + public/unlisted read).
   - Creates the `telemetry-sessions` Storage bucket (5 MB per file, `application/gzip` & `application/json`).
3. Go to **Project Settings → API** and copy:
   - **Project URL** → `VITE_SUPABASE_URL`
   - **anon / public key** → `VITE_SUPABASE_ANON_KEY`

---

## 2. Configure local environment

Copy [`.env.example`](../.env.example) to `.env.local` at the repo root:

```dotenv
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-anon-key>
VITE_SHARE_BASE_URL=https://app.pitwalloverlay.com
```

Run the web analyzer locally:

```bash
npx nx serve web
```

Open `http://localhost:4201/analyze`, drop a session JSON, and click **Share Link** to test `/s/:id`.

---

## 3. Deploy `apps/web` to Vercel (`app.pitwalloverlay.com`)

1. In Vercel, import `RaceFrame/pitwall` as a **second project** (alongside the landing page).
2. Under **Build & Development Settings**:
   - **Build Command:** `npx nx build web`
   - **Output Directory:** `dist/apps/web`
   - **Install Command:** `npm ci`
   - **Ignored Build Step:** `npx nx-ignore web`
   - *(Note: `apps/web/vercel.json` already defines the SPA rewrite so `/analyze` and `/s/:id` resolve cleanly.)*
3. Add the environment variables in Vercel (**Settings → Environment Variables**):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_SHARE_BASE_URL=https://app.pitwalloverlay.com`
4. Attach custom domain **`app.pitwalloverlay.com`** in Vercel and add the CNAME record at your DNS registrar.

---

## 4. Enable Share Link in Desktop release builds (optional)

Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as GitHub Actions repository variables/secrets if you want the packaged desktop app to have 1-click **Share Link** enabled out of the box (uploads remain strictly opt-in when the user clicks **Share Link**).
