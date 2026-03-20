# ApplyMaster AI Backend

Phase 6 Milestone 1 backend foundation for ApplyMaster AI.

## Setup

1. Start the backend:

```bash
cd backend
npm install
npm run dev
```

2. Reload the unpacked Chrome extension from the `extension/` folder so the new backend bridge and permissions are active.

3. In the extension popup:
   - Open the `Backend` section
   - Register or log in against `http://localhost:3000`
   - Save profile/settings if needed
   - Open a LinkedIn jobs results page
   - Click `Discover Visible Jobs`

Development data is written to `backend/data/dev-db.json`.

## Architecture

- Extension is the browser execution layer.
- Backend is the source of truth for auth, profile, settings, discovery storage, duplicate filtering, queue state, and prioritization.
- Extension and backend communicate only through HTTP JSON contracts.
- LinkedIn is the only discovery platform implemented in Milestone 1.
- Queue/application storage is file-backed in development through repository abstractions so PostgreSQL can replace it later without changing route/service contracts.

## Responsibility Split

- Extension responsibilities:
  - Authenticate with backend
  - Store JWT in `chrome.storage.local`
  - Scrape visible LinkedIn job cards
  - Send discovered jobs to backend
  - Remain the future browser automation executor

- Backend responsibilities:
  - Register/login/JWT validation
  - Persist user profile and settings
  - Normalize LinkedIn discovery payloads
  - Deduplicate repeated scans
  - Maintain per-user queue state
  - Compute deterministic priority scores

## Core Endpoints

### Auth

- `POST /auth/register`
- `POST /auth/login`
- `GET /auth/me`

### Profile

- `GET /profile`
- `PUT /profile`

### Settings

- `GET /settings`
- `PUT /settings`

### Jobs / Discovery

- `POST /jobs/discovered`
- `GET /jobs`
- `GET /jobs/:jobId`

### Queue

- `GET /queue`
- `GET /queue/summary`
- `POST /queue/refresh`
- `PATCH /queue/:id`
- `POST /queue/prioritize`
- `POST /queue/sync-application`

Legacy `/api/...` aliases are still mounted for extension compatibility while the root routes are the preferred contract.

## Discovery Payload

`POST /jobs/discovered`

```json
{
  "sourceUrl": "https://www.linkedin.com/jobs/search/?keywords=node",
  "enqueue": true,
  "jobs": [
    {
      "sourceJobId": "1234567890",
      "jobUrl": "https://www.linkedin.com/jobs/view/1234567890",
      "sourcePlatform": "LinkedIn",
      "title": "Senior Node.js Engineer",
      "company": "Acme",
      "location": "Remote",
      "isEasyApply": true,
      "discoveredAt": "2026-03-17T08:30:00.000Z",
      "postedTimeText": "2 hours ago"
    }
  ]
}
```

## Queue Item Shape

Each queue item stores the fields Milestone 1 needs for later automation:

```json
{
  "id": "queue_...",
  "userId": "usr_...",
  "platform": "linkedin",
  "title": "Senior Node.js Engineer",
  "company": "Acme",
  "location": "Remote",
  "url": "https://www.linkedin.com/jobs/view/1234567890",
  "easyApply": true,
  "discoveredAt": "2026-03-17T08:30:00.000Z",
  "status": "new",
  "priority": 86,
  "priorityScore": 86,
  "duplicateKey": "linkedin:1234567890"
}
```

Supported statuses in Milestone 1:

- `new`
- `queued`
- `skipped`
- `applied`
- `failed`

## Duplicate Rules

Duplicate detection is deterministic and LinkedIn-specific in Milestone 1:

1. Prefer LinkedIn job id if available
2. Otherwise use normalized job URL
3. Otherwise fall back to normalized title + company + location

Repeated scans do not create a new queue item. Existing job metadata and queue timestamps are refreshed instead.

## Priority Rules

Priority scoring is deterministic and non-AI in Milestone 1:

- Easy Apply adds weight
- Newer discoveries add weight
- Title/content keyword matches add weight
- Preferred location matches add weight
- Workplace preference compatibility adds weight
- Disabled platforms and blocked companies are filtered out
- Already terminal items (`applied`, `failed`) are preserved and not re-promoted

`POST /queue/refresh` promotes eligible `new` jobs into `queued` for that user while preserving already queued/processed items and duplicate protections.

`POST /queue/prioritize` recomputes scores without introducing AI scoring or scheduler logic.

## Future Compatibility

This structure is intended to absorb later milestones without major rewrites:

- Apply Blast executor can consume queue items directly
- Scheduler can operate against persisted queue state and settings
- Multi-platform adapters can plug into the discovery layer beside LinkedIn
- Analytics can expand from queue/application history
- Subscription logic can extend `subscriptionFlags` and middleware without reshaping queue/discovery contracts
