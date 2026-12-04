# CertiScholar Reviewer Portal (`certischolar-reviewer`)

[![Portal Role](https://img.shields.io/badge/Role-Document_Reviewer-0f766e?style=for-the-badge)](https://reviewer.certischolar.company)
[![React 19](https://img.shields.io/badge/React-19-087ea4?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![Governance](https://img.shields.io/badge/Spec-CS--SRS--002_v3.2-2563eb?style=for-the-badge)](https://github.com/SekhSujonHaque2005/certischolar-core/blob/main/BACKEND_ACCEPTANCE.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)](LICENSE)

`certischolar-reviewer` is the role-scoped verification desk for **Document Verification Officers** in CertiScholar. Reviewers inspect assigned scholarship applications, render private uploaded PDF/image originals side-by-side with automated OCR confidence scores, correct extracted evidence fields with mandatory audit rationales, run DigiLocker/official source checks, and forward verified files to the Scholarship Committee.

---

## Table of Contents

- [Why This Portal Exists](#why-this-portal-exists)
- [Verification Workflow](#verification-workflow)
- [Key Capabilities](#key-capabilities)
- [Technology Stack](#technology-stack)
- [Quick Start](#quick-start)
- [Environment Variables](#environment-variables)
- [End-User Manual](#end-user-manual)
- [Project Structure](#project-structure)
- [Verification and Contract Sync](#verification-and-contract-sync)
- [Contributing](#contributing)
- [License](#license)

---

## Why This Portal Exists

Automated OCR and cryptographic checks accelerate intake, but final institutional accountability still belongs to a human verifier. Keeping the reviewer desk isolated in `certischolar-reviewer` ensures reviewers see only applications assigned to their tenant desk, preserves private reviewer rationales from student responses, and enforces strict `If-Match` version locking on every correction and decision.

---

## Verification Workflow

```mermaid
flowchart LR
    Invite["Activate Invite (/accept-invitation + 8-char code)"] --> VerifySelf["Complete Staff Onboarding Verification"]
    VerifySelf --> Queue["Open Assigned Case Queue (cases)"]
    Queue --> Inspect["Inspect PDF/Image + OCR Extracted Fields (ReviewWorkbench)"]
    Inspect --> Action{"Evidence Consistent?"}
    Action -->|Edit OCR Value| Correct["correctReviewedField + Rationale"]
    Action -->|Blurry / Mismatch| Reupload["recordReviewDecision -> NEEDS_REUPLOAD"]
    Action -->|Complete & Verified| Forward["recordReviewDecision -> COMMITTEE_REVIEW"]
```

---

## Key Capabilities

- **Split-Screen Document Workbench (`ReviewWorkbench`)**: Streams private application attachments (`downloadDocument` with Blob URL lifecycle cleanup) alongside PDF.js previews, extracted OCR fields, confidence percentages, and custom application responses.
- **OCR Field Corrections & Manual Inspection**: Supports `recordReviewedField`, `correctReviewedField`, and `recordDocumentVerificationReview` (`CONSISTENT`, `DISCREPANCY`, `INCONCLUSIVE`) backed by mandatory rationales recorded in the audit log.
- **Official Source Verification & Escalations**: Manages student-authorized DigiLocker/state portal source checks and review escalations prior to committee referral.
- **AI Drafting Assistance (`AiDraftButton`)**: Calls `certischolar-ai` via Core to draft objective `review_summary` or `reupload_note` remarks cleanly before recording `recordReviewDecision`.

---

## Technology Stack

| Layer | Technology |
| :--- | :--- |
| Framework | React 19, Vite, Bun |
| UI & Visualization | Radix UI, Recharts, Lucide React, Tailwind CSS v4 |
| Document Rendering & Motion | `pdfjs-dist`, Framer Motion |
| Contract Enforcement | Oxlint (`oxlint`), OpenAPI-derived `src/workspace/config.json` |

---

## Quick Start

### Prerequisites
- [Bun](https://bun.sh/) (`>= 1.1`)
- Running `certischolar-core` (`http://127.0.0.1:8000`) and `certischolar-auth` (`http://127.0.0.1:8080`)

### Run Locally
```bash
cp .env.example .env
bun install
bun run dev
```
Open `http://localhost:3002`. Vite proxies `/api/v1/` to `http://127.0.0.1:8000` (override with `CERTISCHOLAR_CORE_DEV_ORIGIN`).

---

## Environment Variables

| Variable | Description |
| :--- | :--- |
| `VITE_AUTH_PORTAL_URL` | HTTPS Auth gateway origin (`https://auth.certischolar.company`) |
| `VITE_CORE_API_URL` | HTTPS Core REST API origin (`https://...`) for connected deployments |
| `CERTISCHOLAR_CORE_DEV_ORIGIN` | Optional local Core API target used by `vite.config.js` dev proxy |

Reviewer sessions require the configured institutional SSO assurance level (`OIDC_REQUIRED_ACR`) or an activated institutional staff account.

---

## End-User Manual

1. Open the activation email sent by your University Admin, verify your 8-character code on `auth.certischolar.company/accept-invitation`, and set your password.
2. Complete staff identity verification under **Verification** so the case workbench unlocks.
3. Open **Case queue** to select an assigned student application.
4. Inspect each uploaded certificate, verify OCR-extracted marks/income values (or submit corrected values with a rationale), and run any authorized official source checks.
5. Choose the next verification stage (`COMMITTEE_REVIEW`, `NEEDS_REUPLOAD`, or `UNDER_REVIEW`), enter clear verification remarks, and click **Record Verification Decision**.

---

## Project Structure

```text
certischolar-reviewer/
├── public/                 # Favicon and static assets
├── src/
│   ├── workspace/
│   │   ├── ReviewWorkbench.jsx     # Split-pane PDF preview, OCR fields & decision form
│   │   ├── Overview.jsx            # Assigned workload and review metrics
│   │   ├── Resources.jsx           # Evidence, escalations, source-checks actions
│   │   ├── config.json             # Reviewer-scoped OpenAPI definitions
│   │   └── ui/                     # AiDraftButton, VerificationGateCard, RadixUI
├── .env.example            # Runtime origin config template
├── package.json            # dev (--port 3002), build, lint, preview
└── vite.config.js          # Vite + /api/v1 proxy config
```

---

## Verification and Contract Sync

```bash
bun run lint
bun run build
```

When backend endpoints or reviewer operations change in [certischolar-api.yaml](https://github.com/SekhSujonHaque2005/certischolar-core/blob/main/contracts/openapi/v1/certischolar-api.yaml), synchronize from the root workspace:

```bash
python scripts/portals/sync.py
bun test scripts/portals/tests
```

---

## Contributing

1. Keep `submitDecision` targets aligned with Core's allowed reviewer states (`UNDER_REVIEW`, `NEEDS_REUPLOAD`, `COMMITTEE_REVIEW`).
2. Verify all `call('<operationId>', ...)` references match keys present in `src/workspace/config.json`.
3. Run `bun run lint` and `bun run build` before committing changes.

---

## License

Released under the [MIT License](LICENSE). See the root [CertiScholar Workspace README](https://github.com/SekhSujonHaque2005/workspace-CertiScholar-) for sibling services.
