# Magiee XP — Required User Inputs & Confirmations

Updated: `2026-12-22` · Branch: `personalize/mageshwaran-t`  
Everything below reflects confirmed values and remaining real items that **were not fabricated**.

---

## 1. Confirmed Profile Details (Applied Across App)

- **Name**: `Mageshwaran T` *(preserved as actual name everywhere)*
- **Portfolio Branding**: **`Magiee XP`**, **`Magiee Explorer`**, **`www.magiee.xp`**
- **Official CGPA**: **`9.55/10`** *(consistent across `site/data/site.json`, `site/index.html`, `site/lib/resume-data.js`, and `site/data/Mageshwaran_T_Resume.pdf`)*
- **Education**: B.Tech Computer Science and Engineering, SRM University AP (`2028`)
- **Spotify Playlist**: **`Best of spiderman`** by `Pixel` — `https://open.spotify.com/playlist/0sW1lFBnd9AfoHczP7II6j` (`23` tracks, `23/23` playable 30-second MP3 previews verified HTTP `200 audio/mpeg`)

> **PDF Flag (not silently modified)**: [`site/data/Mageshwaran_T_Resume.pdf`](site/data/Mageshwaran_T_Resume.pdf) already prints **`CGPA 9.55/10`** (`9.55 / 10`), matching your official CGPA. However, its bottom footnote currently reads: *"Generated dynamically for MageshOS."* Per instructions, the original PDF was **not** modified — regenerate or re-export it whenever you want the footer updated to `Magiee XP` (and optionally update your external GitHub profile README from `9.5` to `9.55` for consistency).

---

## 2. Missing Project Information (`TrustID`)

Searched `Desktop`, `Documents`, `Downloads`, `D:\`, `OneDrive`, `scratch`, `kalvium/Projects`, and all 41 public GitHub repositories for `itsmageshwaran` — no local or public `TrustID` repository was found. It remains an honest placeholder in `site/data/site.json`. Supply (directly in `/admin` or `site/data/site.json`):

- Description (1–2 sentences), Year, Architecture overview, Tech stack, Key features (2–5 bullets)
- Verified metrics (only real measured numbers)
- Cover image (`site/data/covers/trustid.jpg`, recommended `1280×720` or `4:3`) and optional screenshots
- GitHub repository URL and live demo URL (if available)

---

## 3. Project Confirmations (Sourced from Local Repos & GitHub API)

| Project | Verified Source / Status | Action Needed |
|---|---|---|
| **RouteIQ** | Private repo confirmed via local `.git/config` (`github.com/itsmageshwaran/RouteIQ.git`). Public link **hidden** to prevent HTTP `404`. | Confirm if you want to make the repo public or add a live demo URL. |
| **GhostGrid / ATLAS** | No GitHub URL or demo in archive. *(Separate local repo `Desktop\kalvium\Projects\ThreatLensAI` exists.)* | Confirm whether `ThreatLensAI` relates to/supersedes `GhostGrid / ATLAS`, and supply repo/demo/stack. |
| **DSA AI Coach** | Demo `https://dsa-ai-coach.vercel.app` (**HTTP 200**), public repo `https://github.com/itsmageshwaran/DSA-AI-COACH` (**HTTP 200**). | Ready! |
| **Healthcare-RAG** | Demo `https://healthcarerag.vercel.app` (**HTTP 200**). Private repo confirmed locally; public link **hidden**. | Ready! Confirm if repo stays private. |
| **FunnelScope** | Private repo confirmed locally; public link **hidden**. Backend API Space verified **HTTP 200** at `huggingface.co/spaces/Magiee/funnelscope-api`. | Optionally confirm if a separate Streamlit frontend demo exists. |
| **PolicyPilot** | Verified from local repo `Desktop\kalvium\Projects\PolicyPilot\README.md`. No Git remote yet. | Provide GitHub URL / live demo once pushed/deployed. |
| **ContextMatch** | Private repo confirmed locally; public link **hidden**. Backend API Space verified **HTTP 200** at `huggingface.co/spaces/magiee/contextmatch-backend`. | Optionally confirm if a frontend demo exists. |
| **Antarctic Navigation** | Public repo `https://github.com/itsmageshwaran/SIH_2026` (**HTTP 200**). | Provide live demo URL if deployed. |
| **TrustID** | Not found locally or publicly. | Fill Section 2 above. |

---

## 4. Production Credentials (Independent Deployment)

Template committed in `site/.env.example`:

- `ADMIN_PASSWORD` (**≥ 12 chars required; dev passwords `magiee-dev`, `magesh-dev`, `kayzee-dev`, `changeme`, `password`, `admin` are hard-rejected in production!**)
- `SESSION_SECRET` (32+ byte random hex)
- `BLOB_READ_WRITE_TOKEN` (from your own **private** Vercel Blob store, `BLOB_ACCESS=private`, `BLOB_PREFIX=magiee-xp`)
- Optional: `BLOB_PATH_SECRET`, `RESEND_API_KEY` + `CONTACT_TO` + `CONTACT_FROM` + `SITE_NAME=Magiee XP` (falls back to `mailto:`), `SPOTIFY_CLIENT_ID` + `SPOTIFY_CLIENT_SECRET`, `DEFAULT_SPOTIFY_PLAYLIST=0sW1lFBnd9AfoHczP7II6j`.

---

## 5. Minor Decisions / Optional Next Phase

- **Optional Blender 5.3 rebuild**: The pre-rendered room (`projA.jpg`, `projA_off.jpg`, `projB.jpg`, `push-in.mp4`, `push-out.mp4`, `room/art/*`) remains untouched with attribution to Kshitiz "Kayzee" Mittal (`lefotugrapher`). Baked physical props (wall posters, `DkIT SU` lanyard text, and frames inside `push-in.mp4`) can only be replaced via an approved future Blender 5.3 rebuild + `ffmpeg` encode. *(The static `site/room/desktop.jpg` CRT preview IS spotless, AdGuard-free **Magiee XP**!)*
- **Cross-browser note**: Verified live on **Google Chrome** and **Microsoft Edge**; **Mozilla Firefox** is not installed on this Windows host.
