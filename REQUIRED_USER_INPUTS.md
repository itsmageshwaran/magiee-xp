# Magesh XP — Required User Inputs & Confirmations (Release Candidate)

Updated: `2026-12-22` · Branch: `personalize/mageshwaran-t`  
Everything below represents real remaining information, credentials, or decisions that **were not fabricated**.

---

## 1. Missing Project Information (`TrustID`)

Searched `Desktop`, `Documents`, `Downloads`, `D:\`, `OneDrive`, `scratch`, `kalvium/Projects`, and all 41 public GitHub repositories for `itsmageshwaran` — no local or public `TrustID` repository was found. It remains an honest placeholder in `site/data/site.json`. Supply (directly in `/admin` or `site/data/site.json`):

- Description (1–2 sentences), Year, Architecture overview, Tech stack, Key features (2–5 bullets)
- Verified metrics (only real measured numbers)
- Cover image (`site/data/covers/trustid.jpg`, recommended `1280×720` or `4:3`) and optional screenshots
- GitHub repository URL and live demo URL (if available)

---

## 2. Project & Profile Confirmations (Sourced from Local Repos & GitHub API)

| Project | Verified Source / Status | Action Needed |
|---|---|---|
| **RouteIQ** | Private repo confirmed via local `.git/config` (`github.com/itsmageshwaran/RouteIQ.git`). Public link **hidden** to prevent HTTP `404`. | Confirm if you want to make the repo public or add a live demo URL. |
| **GhostGrid / ATLAS** | No GitHub URL or demo in archive. *(Found a separate local repo `Desktop\kalvium\Projects\ThreatLensAI` — AI-Powered Cyber Threat Intelligence Platform with Next.js + FastAPI + WebSockets + MongoDB/Redis.)* | Confirm whether `ThreatLensAI` is related to/supersedes `GhostGrid / ATLAS`, and supply repo/demo/stack. |
| **DSA AI Coach** | Demo `https://dsa-ai-coach.vercel.app` (**HTTP 200**), public repo `https://github.com/itsmageshwaran/DSA-AI-COACH` (**HTTP 200**). *(Note: lowercase `dsacoach` also exists publicly.)* | Ready! |
| **Healthcare-RAG** | Demo `https://healthcarerag.vercel.app` (**HTTP 200**). Private repo confirmed locally (`github.com/itsmageshwaran/Healthcare-RAG.git`); public link **hidden**. | Ready! Confirm if repo stays private. |
| **FunnelScope** | Private repo confirmed locally (`github.com/itsmageshwaran/FunnelScope.git`); public link **hidden**. Backend API Space verified **HTTP 200** at `huggingface.co/spaces/Magiee/funnelscope-api`. | Optionally confirm if a separate Streamlit frontend demo exists. |
| **PolicyPilot** | **Upgraded** from verified local repo `Desktop\kalvium\Projects\PolicyPilot\README.md` (Next.js 16, React 19, FastAPI, PostgreSQL JSONB, SQLAlchemy 2.0, XGBoost, SHAP, SPD/DIR fairness, 1,000-decision Simulation Lab, immutable audit ledger). No Git remote yet. | Provide GitHub URL / live demo once pushed/deployed. |
| **ContextMatch** | Private repo confirmed locally (`github.com/itsmageshwaran/ContextMatch.git`); public link **hidden**. Backend API Space verified **HTTP 200** at `huggingface.co/spaces/magiee/contextmatch-backend`. | Optionally confirm if a frontend demo exists. |
| **Antarctic Navigation** | Public repo `https://github.com/itsmageshwaran/SIH_2026` (**HTTP 200**). | Provide live demo URL if deployed. |
| **TrustID** | Not found locally or publicly. | Fill Section 1 above. |

Also confirm profile details (note minor difference observed: your GitHub profile README lists `CGPA: 9.5`, while your `magesh-os` resume PDF/archive lists **`CGPA: 9.55 / 10`** — please verify the exact current official CGPA before publishing!):

- Name / Branding: `Mageshwaran T` (`"Magesh"`), `Magesh XP`, `www.magesh.xp`
- Contact Email: `mageshwaranthulasiraman7@gmail.com`
- LinkedIn / GitHub / LeetCode: `linkedin.com/in/itsmageshwaran`, `github.com/itsmageshwaran`, `leetcode.com/u/magesh_14/`
- Previous portfolio: `https://itsmageshwaran.vercel.app` (**HTTP 200**)
- Avatar (`site/data/avatar.jpg`) & Resume PDF (`site/data/Mageshwaran_T_Resume.pdf`)

---

## 3. Music Playlist & External Credentials

- **Spotify**: Currently in **neutral standby** (zero dependency on the original owner's playlist). Paste your own **public Spotify playlist URL** in `/admin` → **Settings → Music** (and click **Save**), or set `DEFAULT_SPOTIFY_PLAYLIST` in Vercel Env Vars.
- **Required Vercel Env Vars** (template committed in `site/.env.example`):
  - `ADMIN_PASSWORD` (**≥ 12 chars required; dev passwords `magesh-dev`, `kayzee-dev`, `changeme`, `password`, `admin` are now hard-rejected in production!**)
  - `SESSION_SECRET` (32+ byte random hex)
  - `BLOB_READ_WRITE_TOKEN` (from your own **private** Vercel Blob store, `BLOB_ACCESS=private`, `BLOB_PREFIX=magesh-xp`)
  - Optional: `BLOB_PATH_SECRET`, `RESEND_API_KEY` + `CONTACT_TO` + `CONTACT_FROM` + `SITE_NAME=Magesh XP` (falls back to `mailto:`), `SPOTIFY_CLIENT_ID` + `SPOTIFY_CLIENT_SECRET`, `DEFAULT_SPOTIFY_PLAYLIST`.

---

## 4. Minor Decisions / Optional Next Phase

- **Optional Blender 5.3 rebuild**: The pre-rendered room (`projA.jpg`, `projA_off.jpg`, `projB.jpg`, `push-in.mp4`, `push-out.mp4`, `room/art/*`) remains untouched with attribution to Kshitiz "Kayzee" Mittal (`lefotugrapher`). Baked physical props (wall posters, `DkIT SU` lanyard text, and frames inside `push-in.mp4`) can only be replaced via an approved future Blender 5.3 rebuild + `ffmpeg` encode. *(Note: the static `site/room/desktop.jpg` CRT preview IS now spotless, AdGuard-free **Magesh XP**!)*
- **Cross-browser note**: Verified live on **Google Chrome** and **Microsoft Edge**; **Mozilla Firefox** is not installed on this Windows host.
