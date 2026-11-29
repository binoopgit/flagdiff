# FlagDiff

**Spot and fix feature flag drift across environments in seconds—right from your terminal.**

When a bug hits at 2 AM, you shouldn't have to click through three browser tabs to figure out whether a flag is out of sync between `Development`, `Staging`, and `Production`.

**FlagDiff** is a lightweight Terminal UI (TUI) built for **self-hosted Flagsmith** that renders all your environments side-by-side, highlights drifted flags in red, and lets you toggle, promote, or sync states with a single keypress.

Built for **Toggle Wars: The Flagsmith Experimentation Hackathon** — *Track 03: Build on Open Source Flagsmith*.

---

## Features

- **Side-by-Side Environment Matrix:** View `Development`, `Staging`, `Production` (and any custom environments) in a single terminal table.
- **Automatic Drift Detection:** Compares both enabled status and feature values across environments, flagging mismatches in red (`! DRIFT`) and synced rows in green (`✓ SYNC`).
- **Instant Live Actions:** Toggle a flag (`Space`), promote a state to the next environment (`p`), or sync an entire row across all environments (`s`) directly via the Flagsmith Management API.
- **Drifts-Only Filter:** Press `f` to hide synced flags and isolate only the out-of-sync ones.
- **One-Command Demo Setup:** Includes official Flagsmith `docker-compose.yml` and a seed script (`npm run seed`) that creates a `Staging` environment and 6 sample flags with deliberate drifts.

---

## Tech Stack

- **Self-Hosted Flagsmith:** Official Docker Compose stack (Flagsmith + PostgreSQL + Task Processor)
- **Terminal UI:** Node.js, TypeScript, React, [Ink](https://github.com/vadimdemedes/ink)
- **Integration:** Flagsmith Management REST API (`/api/v1/` with v2 feature versioning fallback)

---

## Quick Start

### Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (running)
- [Node.js](https://nodejs.org/) v18+

### 1. Start Self-Hosted Flagsmith

```bash
docker compose up -d
```

Wait approximately 30 seconds for migrations to finish.

Then:

1. Open **http://localhost:8000** and create your admin account, organisation, and a project.
2. Go to **Organisation Settings → API Keys → Create Organisation API Key**.
3. Select the **Admin** role and copy the generated API key.

### 2. Configure Environment Variables

Copy the example environment file:

```bash
cp .env.example .env
```

Open `.env` and paste your Organisation API Key:

```env
FLAGSMITH_API_URL=http://localhost:8000/api/v1
FLAGSMITH_API_KEY=your_organisation_api_key_here
FLAGSMITH_PROJECT_ID=
```

> Leave `FLAGSMITH_PROJECT_ID` blank to automatically load your first project.

### 3. Install & Seed Sample Drifted Flags

Install dependencies:

```bash
npm install
```

Seed the sample data:

```bash
npm run seed
```

This creates a `Staging` environment (if missing) and seeds 6 realistic flags with deliberate mismatches across environments:

- `new_checkout_flow`
- `ai_search_ranking`
- `strict_rate_limiter`
- `dark_mode_ui`
- `maintenance_banner`
- `canary_payment_gateway`

### 4. Launch FlagDiff

```bash
npm start
```

---

## Keyboard Shortcuts

| Key | Action |
|---|---|
| `↑` `↓` `←` `→` or `h` `j` `k` `l` | Navigate flags and environments |
| `Space` or `Enter` | Toggle the selected flag `ON` / `OFF` live |
| `p` | Promote the selected flag state to the next environment to the right |
| `s` | Sync all environments in the selected row to match the highlighted cell |
| `f` | Toggle **Drifts Only** filter |
| `r` | Refresh live state from Flagsmith |
| `q` or `Ctrl+C` | Quit |

---

## How It Works

1. **Authentication:** Authenticates against your self-hosted Flagsmith instance using an Organisation API Key (`Authorization: Api-Key <key>`).
2. **Project Discovery:** Fetches the target project, sorts its environments logically (`Development → Staging → Production`), and pulls environment-default feature states in parallel.
3. **Drift Detection:** Computes a drift signature (`enabled::value`) for each flag across all environments. If more than one unique signature exists, the row is marked as `! DRIFT`.
4. **Live Updates:** Sends live `PATCH` requests to `/environments/{env_key}/featurestates/{id}/` whenever you toggle, promote, or sync, then refreshes the matrix immediately.



<img width="774" height="307" alt="image" src="https://github.com/user-attachments/assets/7784b812-931c-490d-a8cf-f30c77f30e99" />

---


