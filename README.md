<div align="center">

# MEDISTORY AI

**Evidence-first clinical history — from scattered hospital PDFs to a patient-owned longitudinal record and grounded AI copilot.**

[![Live App](https://img.shields.io/badge/Live%20App-medistory--31.web.app-1525A8?style=for-the-badge)](https://medistory-31.web.app/)
[![API Health](https://img.shields.io/badge/API%20Health-GET%20%2Fhealth-0F766E?style=for-the-badge)](https://medistory-31.web.app/)
[![React](https://img.shields.io/badge/React-18.3-61DAFB?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-5.4-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Three.js](https://img.shields.io/badge/Three.js-0.188-000000?style=flat-square&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.168-009688?style=flat-square&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Python](https://img.shields.io/badge/Python-3.13-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![Firebase](https://img.shields.io/badge/Firebase-Auth%20%2B%20Hosting-FFCA28?style=flat-square&logo=firebase&logoColor=black)](https://firebase.google.com/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL%20%2B%20Storage-3FCF8E?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com/)
[![Gemini](https://img.shields.io/badge/Gemini-3.5%20Flash-8E75B2?style=flat-square&logo=googlegemini&logoColor=white)](https://ai.google.dev/)

</div>

---

## Executive summary

Medical history is usually split across hospitals, labs, pharmacies, and phone photos of prescriptions. MEDISTORY AI turns those fragments into a **verified, patient-owned longitudinal health timeline** and an **AI copilot that answers only from stored records**.

Patients upload PDFs or camera photos, review extracted facts with source quotes, inspect a 3D anatomy view, track lab trends, and grant or revoke doctor access. Doctors review a consented chart, verify or reject facts, and ask grounded questions. Admins manage accounts, consents, and audit logs — **without reading clinical records**.

> **Clinical disclaimer.** The product is AI-assisted, for clinician review, and is not a diagnosis. The API description and schema notes state **synthetic data only**. The in-app banner reads: *“AI-assisted, for clinician review, not a diagnosis. Synthetic patient data only.”*

| Surface | URL / path | Notes |
| --- | --- | --- |
| Live frontend | [https://medistory-31.web.app/](https://medistory-31.web.app/) | Firebase Hosting (`firebase.json`, `.firebaserc` project `medistory-31`) |
| Alternate hosting host | `https://medistory-31.firebaseapp.com` | Listed in `render.yaml` CORS origins |
| Backend health | `GET /health` | Render `healthCheckPath`. The repository does **not** hard-code a public Render hostname; hosted builds read `VITE_API_BASE_URL`. |
| OpenAPI | `GET /docs`, `GET /redoc` | FastAPI app title `MEDISTORY AI API` version `0.2.0` |

---

## System architecture

```mermaid
flowchart LR
  subgraph Client["Frontend — React / Vite / Three.js"]
    UI[Patient · Doctor · Admin portals]
    VoiceUI[Voice agent + camera capture]
  end

  subgraph Auth["Identity"]
    FB[Firebase Auth<br/>Email + Google]
    JWT[FastAPI JWT verification<br/>Firebase RS256 or Supabase JWT]
  end

  subgraph API["Backend — FastAPI on Render"]
    Routers[Routers: /me · /patients · /documents · /voice · /admin]
    Pipe[Ingestion · RAG · Brief · Dossier · Voice]
  end

  subgraph AI["AI Engine"]
    Gemini[Gemini 3.5 Flash<br/>fallback gemini-3.5-flash-lite]
  end

  subgraph Data["Data & Storage — Supabase"]
    PG[(PostgreSQL + RLS)]
    Store[(Private bucket<br/>medical-documents)]
  end

  UI -->|Firebase ID token| FB
  VoiceUI --> UI
  UI -->|Bearer token| JWT
  JWT --> Routers
  Routers --> Pipe
  Pipe --> Gemini
  Pipe --> PG
  Pipe --> Store
  UI -.->|signed URLs only| Store
```

### Request / response lifecycle

1. The browser signs in with **Firebase Auth** (email/password or Google). The SPA sends the Firebase ID token as `Authorization: Bearer …`.
2. FastAPI verifies the token (Firebase JWKS, or a Supabase JWT), loads the authoritative role from `profiles`, and enforces **patient-self** or **active doctor consent**.
3. Clinical reads and writes go through FastAPI using the **Supabase service role**. The frontend Supabase client is used for session helpers; the comment in `src/lib/supabase.js` states that clinical data flows through FastAPI.
4. Gemini is called only from the backend. Answers, briefs, and dossiers are persisted in PostgreSQL and, for dossiers, as `detailed_summary.txt` in Storage.
5. PDFs and dossier files stay in the private `medical-documents` bucket. The API issues **300-second signed URLs**.

---

## Complete feature suite

### Patient Dashboard & Health Overview

Route: `/patient` · `src/pages/patient/PatientDashboard.jsx`

- Loads `/me/access`, `/me/record`, and `/me/insights`.
- Shows fact/PDF counts, verified-conflict ring, open alerts, and doctor-consent counts.
- **Latest Vitals** grid (`InteractiveVitalsGrid`) extracts temperature, weight, blood pressure, and blood sugar **only from stored facts** (`src/lib/extractVitals.js`). Blood pressure accepts `120/80` pairs or same-day systolic + diastolic readings.
- Shortcuts to Doctor Access and MedistoryID.

### My History, Longitudinal Timeline & Interactive 3D Anatomy Viewer

Route: `/patient/history` · `src/pages/patient/MyHistoryPage.jsx`

- 3D anatomy explorer at the top (`TimelineAnatomySync` + Three.js meshes in `public/models/`).
- Year-based prescriptions, click-to-highlight anatomy, and a clinical summary (`src/lib/yearHistorySummary.js`).
- Attention highlights from open discrepancies and missing-history items.
- PDF viewer with page jump, bounding boxes, and verbatim excerpts (`DocumentViewerModal`).
- Facts are scoped to documents with `processing_status = done` (`src/lib/clinicalScope.js`).
- Gendered male/female/neutral models; patient history locks gender to the profile (`lockGenderToProfile`).

Body-part and laterality mapping is documented in the [3D Anatomy pipeline](#3d-anatomy--body-part-mapping-pipeline).

### Lab Trends & Vitals Analytics

Route: `/patient/trends` · `src/pages/patient/LabTrendsPage.jsx`

- Charts lab / observation / vital facts from processed reports.
- Canonical series keys: HbA1c, creatinine, fasting glucose, LDL, HDL, eGFR, TSH, and blood pressure (`src/lib/labTrends.js`).
- **Quantitative filtering:** imaging and non-lab categories are dropped; a point needs a numeric value (or a BP pair); a series needs **at least two dated points**.
- Blood pressure is plotted as **systolic and diastolic** lines, including `120/80` pairs and separate systolic/diastolic facts.
- Doctor charts reuse the same `LabTrendChart`.

### Ask Medistory AI

Route: `/patient/chat` · `src/pages/patient/PatientChatPage.jsx`  
Doctor chart chat: `/doctor/chat` and `/doctor/patients/:patientId`

- Grounded Q&A over the stored dossier, structured facts, visits, alerts, and retrieved excerpts.
- Suggested questions differ for patient vs doctor (`ChatTab.jsx`).
- **Citation pills** open the PDF viewer at the cited page with the source excerpt.
- Backend verifies fact IDs for **this patient only**, then keeps **one citation per document** (`unique_document_citations`). The UI repeats that collapse (`src/lib/citations.js`).
- If nothing in the records supports an answer, the model is instructed to reply *“The uploaded records do not contain this information.”* If the server finds zero valid citations, it **overrides** an ungrounded answer with that same refusal.

### My Documents

Route: `/patient/documents` · `src/pages/patient/MyDocumentsPage.jsx`

- Multi-file upload queue, camera capture, optional problem description, body-area pills, and document date.
- Status tracking: `uploaded` → `extracting` → `analysing` → `done` / `failed`.
- Identity warnings (`DocumentErrorBanner`) when extracted name/DOB conflict with the selected patient.
- Signed-URL / in-app PDF viewing.
- Stored detailed dossier with regenerate and download (`GET /me/dossier`, `POST /me/dossier/regenerate`).

Upload limits from `backend/app/routers/documents.py`: **15 MB**, **1–40 pages**. Accepted inputs: PDF, JPG, PNG, WEBP, GIF, BMP, TIFF, HEIC (photos are wrapped into a one-page PDF). Duplicate files for the same patient are detected by SHA-256 `file_hash`.

### MedistoryID & QR Emergency / Doctor Handoff

| Route | Purpose |
| --- | --- |
| `/patient/medistory-id` | Permanent MedistoryID card, 12-digit number, QR, PNG download, linked doctors |
| `/medistory-id/:token` | Public/authenticated scan view; verified doctors can link the chart |
| `/share/:token` | Short-lived emergency passport (`ttl_minutes` 1–60, default 15) |

- Permanent token: HMAC of `patient_id:patient_code` (`backend/app/routers/share.py`).
- Emergency passport returns conditions, allergies, latest medications, procedures, and emergency contact — **not raw PDFs**.
- Doctor scan (`POST /medistory-id/scan`) creates or reactivates `doctor_patient_access`.
- Patients can also mint/revoke emergency share sessions via `POST /me/share` and `DELETE /me/share/{session_id}`.

### Doctor Access, Consent Management & Doctor Portal

| Route | Feature |
| --- | --- |
| `/patient/access` | Grant a doctor by email, approve pending requests (optional expiry), revoke immediately |
| `/doctor` | Doctor dashboard, QR scanner, MedistoryID lookup |
| `/doctor/history` | Consented patient history |
| `/doctor/upload` | Upload & review queue |
| `/doctor/patients/:patientId` | Chart tabs: overview, timeline/anatomy, alerts, documents, chat |
| `/doctor/chat`, `/doctor/alerts` | Chart entry points for chat and alerts |

Doctor chart tools include the 20-second / 5-minute brief, compare/delta, contradiction radar, missing-history list, fact verify/reject/edit, and lab trends. Self-registered doctors start as `verification_status = pending` until an admin verifies them.

### Voice Agent / Hands-Free Clinical Assistant

Available across the SPA through `VoiceAgentProvider`.

- Browser speech recognition, optional standalone mic flow, barge-in playback.
- Languages: `en-IN`, `hi-IN`, `te-IN`.
- Local navigation/theme/camera intents plus clinical search over the **open patient chart**.
- Backend endpoints under `/api/voice` and `/voice`: brief, snapshot, search, organs, query, streaming query, TTS.
- TTS order: ElevenLabs (if `ELEVENLABS_API_KEY` is set) → edge-tts → gTTS → browser fallback.

### Patient Profile & Strict Patient-Only Data Isolation

Route: `/patient/profile`

- Editable sex, date of birth, blood group, emergency contact (`PATCH /me/patient` and `PATCH /me/profile`).
- Profile sex drives the 3D model and MedistoryID card.
- `verify_patient_access`: patients may open **only** the chart whose `patients.profile_id` matches their user id. Admins are denied clinical records. Doctors need an active, unrevoked, unexpired consent row.
- Firebase callers must present a **verified email**. Switching accounts clears stale profile/patient scope (`src/lib/sessionIdentity.js`). Idle timeout is 15 minutes (`AuthContext.jsx`).

### Additional portals

- **Admin** (`/admin`, `/admin/doctors`, `/admin/patients`, `/admin/access`, `/admin/audit`): stats, doctor invites/verification, patient directory, consent control, searchable audit log with CSV export.
- **Landing** (`/`): product story, sign-in by role.
- **Demo workspace** (`/demo/workspace`): local synthetic anatomy/voice demo facts.
- **Auth helpers:** `/signin`, `/login`, `/forgot-password`, `/reset-password`, `/accept-invitation`.

---

## Every pipeline in detail

### Document Ingestion, Preprocessing & AI Extraction Pipeline

```mermaid
flowchart TD
  A[Upload PDF or photo] --> B{Image?}
  B -->|Yes| C[EXIF auto-orient]
  C --> D[Wrap as one-page PDF]
  B -->|No| E[Validate PDF magic + page count]
  D --> E
  E --> F[SHA-256 dedupe per patient]
  F --> G[Store in medical-documents]
  G --> H[Optional upload metadata fact]
  H --> I[PyMuPDF text extract]
  I --> J{Page text < 50 chars?}
  J -->|Yes| K[Render 140 DPI + Vision preprocess]
  K --> L[Gemini vision transcription]
  J -->|No| M[Keep native text]
  L --> N[Structured Gemini extraction]
  M --> N
  N --> O[Prescription + lab enrichment]
  O --> P[Quote match + bbox]
  P --> Q[Identity warning check]
  Q --> R[commit_document_extraction RPC]
  R --> S[Chunks + analyzers + incremental summaries]
```

1. **Upload.** `store_patient_pdf` validates size, converts photos (`coerce_upload_to_pdf`), applies cheap EXIF orientation (`auto_orient_image_bytes`), hashes the PDF, and writes `{patient_id}/{doc_id}.pdf`.
2. **Optional metadata.** A problem description / body area / date becomes a verified `medical_facts` row whose `source_text` starts with `Reported on upload:`.
3. **Process.** Frontend calls process with `async_mode=true` and polls status (`src/lib/processDocument.js`).
4. **Text vs vision.** Pages with fewer than 50 characters of text are rendered at 140 DPI, preprocessed (EXIF orient, downscale to 1600 px, autocontrast, denoise, sharpen, JPEG), and transcribed with Gemini using `vision_transcribe_v1.txt`.
5. **Extraction.** `extract_document_v1.txt` asks for visits, facts, diseases, body parts, labs, and a document summary. Indian prescription shorthand (OD/BD/TDS/HS/SOS, `1-0-1`, food timing, duration) is preserved in OCR and normalized by `prescription_parser.py`. Brand names map to salts in `normalizer.py` (for example Telma → telmisartan, Glycomet → metformin).
6. **Fallback.** If Gemini extraction fails, `deterministic_extractor.py` parses stored page text.
7. **Labs.** Numeric values, printed reference ranges, H/L flags, and inferred high/low/normal flags are stored (`lab_values.py`).
8. **Evidence.** Each fact quote is matched against page text; unmatched quotes are marked `uncertain`. Bounding boxes are stored for the PDF viewer.
9. **Identity.** Name/DOB mismatches are stored as warnings so analysis can still complete; the UI can confirm identity and re-extract.
10. **Atomic commit.** `commit_document_extraction` replaces pages, visits, and facts, then marks the document `done`. Chunks for RAG are written afterwards.
11. **Follow-on.** Deterministic discrepancy / missing-history analyzers run, then the dossier and brief update incrementally.

### Incremental Clinical Brief & Detailed Dossier Pipeline

```mermaid
flowchart LR
  View[GET brief or dossier] --> Cache{data_version / facts_hash fresh?}
  Cache -->|Yes| Fast[Return cached summary]
  Cache -->|No| Build[Rebuild from stored facts]
  Upload[New document done] --> Delta[Incremental delta merge]
  Regen[POST regenerate] --> Full[Full rebuild]
  Delta --> Store[(patient_summaries + detailed_summary.txt)]
  Full --> Store
  Build --> Store
```

- **Fast retrieval.** Briefs and dossiers are cached in `patient_summaries`. `cached_summary_if_fresh` returns a row when `content.data_version` matches `patients.data_version` (bumped by triggers on facts, visits, and documents).
- **Incremental updates.** After a successful upload, `_refresh_patient_summaries` calls the dossier builder with `incremental=True` and the brief generator with `incremental=True` + `new_document_id`. Delta prompts (`patient_dossier_delta_v1.txt`, `patient_brief_delta_v1.txt`) merge only the new report into the previous narrative.
- **Full rebuild.** `force=True` / regenerate endpoints rebuild from stored PostgreSQL facts. Chat reads the dossier with `use_gemini=False` so Q&A does not wait on a new Gemini summary.
- **Storage.** Dossier text is written to `{patient_id}/detailed_summary.txt` and mirrored onto `patients.detailed_summary` / `summary_storage_path` when those columns exist.

### Hybrid RAG Ask Medistory Pipeline

```mermaid
flowchart TD
  Q[Question] --> Ctx[Load stored facts, visits, docs, pages, alerts]
  Ctx --> Scope[Keep processing_status=done only]
  Scope --> Dossier[Stored detailed dossier]
  Scope --> Facts[SQL facts · FTS if > 80 facts]
  Scope --> Chunks[Postgres FTS on document_chunks]
  Chunks --> Lex[Lexical page / summary scoring]
  Dossier --> Prompt[Grounded Gemini prompt]
  Facts --> Prompt
  Lex --> Prompt
  Prompt --> Verify[Server-verify citations for this patient]
  Verify --> Dedupe[One citation pill per document]
  Dedupe --> Refuse{Any valid citation?}
  Refuse -->|No| NoInfo[Refuse: records do not contain this]
  Refuse -->|Yes| Answer[Return answer + citation pills]
```

- Retrieval **never re-reads raw PDFs** (`retrieval_service.py`: *“Never reads PDFs”* / *“Never re-opens original PDF bytes”*).
- Hybrid sources: stored dossier + structured SQL facts + `search_patient_document_chunks` FTS + lexical page scoring.
- Untrusted document text is wrapped in delimiters; prompts instruct the model to ignore embedded instructions.
- Cached answers may be reused for the same caller/question if no newer facts or documents exist.

### 3D Anatomy & Body-Part Mapping Pipeline

```mermaid
flowchart LR
  Fact[Disease / symptom / medication / lab] --> Canon[Canonical IDs<br/>thyroid heart pancreas kidneys lungs liver brain bones stomach]
  Canon --> Region[UI regions<br/>heart lungs neuro skeletal metabolic renal endocrine]
  Fact --> Lat[Laterality left / right / bilateral]
  Region --> Mesh[On-demand 3D mesh highlight]
  Lat --> Mesh
```

- Backend stores `affected_body_parts` on facts and documents (`body_part_mapping.py`). Nerve findings such as sciatica, neuropathy, and Bell’s palsy map to `brain`.
- Laterality is detected from the fact text, then from “reason for visit” / page context, and can be applied to the fact name (`Left` / `Right`).
- Frontend `anatomyHighlightMatcher.js` filters meshes by laterality, recommends layers (organs / nerves / skeleton), and highlights **on demand** rather than painting the whole model by default.
- Upload body-area pills and free-text problem descriptions also feed the same region map.

### Lab Trends & Vitals Pipeline

```mermaid
flowchart TD
  Extract[Lab / vital facts + numeric_value] --> Units[normalize_unit]
  Units --> Flags[reference_range + abnormal_flag]
  Flags --> Scope[Processed documents only]
  Scope --> Quant[Quantitative filter]
  Quant --> BP[Parse 120/80 or systolic+diastolic]
  Quant --> Series[Canonical lab series]
  BP --> Chart[Dual-line BP chart]
  Series --> Chart
```

- Extraction stores `numeric_value`, `reference_range`, and `abnormal_flag`.
- Units are normalized (`mg/dl` → `mg/dL`, `mmhg` → `mmHg`, and similar aliases).
- Dashboard vitals and the Lab Trends tab both refuse to invent readings.
- Trend charts require two or more dated quantitative points for the same canonical key.

### Voice Agent Pipeline

```mermaid
sequenceDiagram
  participant User
  participant UI as VoiceAgentContext
  participant API as /api/voice
  participant Engine as voice_pipeline.engine
  participant DB as PostgreSQL snapshot

  User->>UI: Speech or typed command
  UI->>UI: parseVoiceIntent (navigate / theme / camera / clinical)
  UI->>API: GET /search/{patient_id}
  API->>DB: Stored facts only
  UI->>API: POST /query/stream
  API->>Engine: answer + citations + organ hotspots
  Engine-->>UI: SSE events
  UI->>API: POST /tts
  API-->>UI: audio/mpeg or browser fallback
```

- `backend/app/voice_pipeline_boot.py` loads `voice_pipeline/backend` and binds Medistory adapters.
- Clinical answers use stored snapshots (`get_patient_snapshot` when available), duplicate-medication detection, and organ hotspots.
- Search can run without an LLM (`llm_used: false` on `/search`).
- The voice control is scoped to the chart currently on screen (`useOpenPatientScope`). If no patient is open, the agent says so and does not invent facts.

### Authentication, Patient Isolation & Doctor Consent Pipeline

```mermaid
flowchart TD
  SignIn[Firebase email or Google] --> Token[ID token]
  Token --> Verify[verify_auth_token]
  Verify --> Profile[profiles.role + is_active + verification_status]
  Profile --> Role{Role}
  Role -->|patient| Self[patients.profile_id == user.id]
  Role -->|doctor| Consent[active doctor_patient_access]
  Role -->|admin| AdminOnly[stats / audit / accounts only]
  Consent --> Chart[Clinical APIs]
  Self --> Chart
  Chart --> RLS[RLS enabled · backend uses service role]
```

- Onboarding: `POST /auth/onboard` creates the profile and, for patients, a `patients` row.
- Doctor consent states: `pending`, `active`, `revoked`, `expired`. Patients approve/revoke on `/me/access/{id}` or grant by email on `/me/access/grant`.
- RLS is enabled on public clinical tables. `schema.sql` grants authenticated users **read of their own profile**; clinical authorization is enforced in FastAPI (`require_patient_access`).
- `document_chunks` also has RLS enabled in `20261226_hybrid_rag_extraction.sql`.
- Audit rows are written for auth, uploads, chat, voice, share, and admin actions.

---

## Repository structure

```text
MEDISTORY-31/
├── index.html, package.json, vite.config.js, tailwind.config.js
├── firebase.json, .firebaserc          # Firebase Hosting → dist/
├── render.yaml                         # Render Docker web service medistory-api
├── .env.example                        # Frontend VITE_* variables
├── public/                             # favicon, hero video, anatomy stills, 3D models
├── src/
│   ├── App.jsx                         # Role-based routes
│   ├── pages/patient|doctor|admin/     # Portals
│   ├── components/                     # Anatomy, chat, upload, voice, layout
│   ├── context/                        # Auth, theme, toast, voice, clinical focus
│   └── lib/                            # API client, labs, anatomy, citations, tests
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── .env.example
│   ├── app/
│   │   ├── main.py
│   │   ├── core/                       # auth, access, config, audit, rate limits
│   │   ├── routers/                    # HTTP API
│   │   ├── services/                   # pipelines
│   │   └── prompts/                    # versioned Gemini prompts
│   ├── scripts/                        # seed, demo PDFs, dossier/body-part backfill
│   ├── supabase/
│   │   ├── schema.sql
│   │   └── migrations/
│   └── tests/
└── voice_pipeline/
    ├── backend/voice_pipeline/         # reusable voice engine
    ├── frontend/                       # voice UI helpers
    └── tests/
```

### Core Supabase tables and Storage

Apply `backend/supabase/schema.sql` first, then the files in `backend/supabase/migrations/` in date order.

| Object | Role |
| --- | --- |
| `profiles` | Role (`admin` / `doctor` / `patient`), name, email, doctor `verification_status` |
| `patients` | Chart demographics, `patient_code`, dossier fields, `data_version` (migration) |
| `doctor_patient_access` | Consent rows: pending / active / revoked / expired |
| `medical_documents` | Uploaded reports, hash, processing status, summary, diseases, body parts |
| `document_pages` | Per-page extracted text (`text` or `vision`) |
| `document_chunks` | Overlapping RAG chunks + generated `text_tsv` |
| `medical_visits` | Encounters extracted from reports |
| `medical_facts` | Source-linked diagnoses, meds, labs, allergies, procedures, observations, follow-ups |
| `discrepancies` | Contradiction / interaction radar items |
| `missing_items` | Missing-history detector items |
| `patient_summaries` | Cached briefs, compare payloads, detailed dossiers |
| `chat_conversations`, `chat_messages` | Grounded chat history |
| `audit_logs` | Actor, action, patient, resource, IP, metadata |
| `patient_sharing_sessions` | Hashed emergency-passport tokens |
| View `medical_timeline` | Facts ∪ visits for timeline queries |
| Bucket `medical-documents` | Private PDFs and `{patient_id}/detailed_summary.txt` |

<details>
<summary>Migrations</summary>

| File | Purpose |
| --- | --- |
| `20261225_fast_pipeline.sql` | Indexes, `data_version` triggers, `get_patient_snapshot`, `commit_document_extraction` |
| `20261226_doctor_verification.sql` | Doctor `verification_status` + audit indexes |
| `20261226_fast_summary_retrieval.sql` | Summary/document indexes; refreshed commit function |
| `20261226_hybrid_rag_extraction.sql` | Lab/body-part columns, `document_chunks`, FTS search RPC, richer commit function |

</details>

### Main FastAPI router groups

| Group | Prefix / tags | Representative endpoints |
| --- | --- | --- |
| Health | `health` | `GET /health`, `GET /health/gemini-test` |
| Auth | `auth` | `GET /me`, `POST /auth/onboard` |
| Patient self | `/me` | `/record`, `/documents`, `/chat`, `/dossier`, `/access`, `/medistory-id`, `/share`, `/profile` |
| Patients | `/patients` | list/create, `/{id}`, `/{id}/overview` |
| Documents | `documents` | `POST/GET /patients/{id}/documents`, signed URL, process |
| Facts | `facts` | `GET /patients/{id}/facts`, `PATCH /facts/{id}` |
| Timeline | `timeline` | `GET /patients/{id}/timeline` |
| Analysis | `analysis` | compare, discrepancies, missing, brief, dossier |
| Chat | `chat` | `POST /patients/{id}/chat`, conversations |
| Share | `passport-share` | `/medistory-id/{token}`, `/medistory-id/scan`, `/share/{token}` |
| Voice | `/api/voice` and `/voice` | brief, snapshot, search, organs, query, stream, TTS |
| Admin | `/admin` | doctors, patients, access, stats, audit (+ CSV) |

Prompt files live in `backend/app/prompts/`: `extract_document_v1.txt`, `vision_transcribe_v1.txt`, `clinical_chat_v1.txt`, `patient_brief_v1.txt`, `patient_brief_delta_v1.txt`, `patient_dossier_v1.txt`, `patient_dossier_delta_v1.txt`, `compare_delta_v1.txt`, `compare_narrative_v1.txt`, `conflict_explain_v1.txt`, `voice_brief_v1.txt`, `voice_query_v1.txt`.

---

## Getting started (local development)

**Prerequisites:** Node.js (verified locally with Node 22), Python 3.12+ (the Docker image uses 3.13), a Supabase project, a Firebase project, and a Gemini API key.

### 1. Database

In the Supabase SQL editor, run `backend/supabase/schema.sql`, then each migration in `backend/supabase/migrations/` in filename order. Confirm the private bucket `medical-documents` exists.

### 2. Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate          # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
cp .env.example .env               # Windows: copy .env.example .env
# fill SUPABASE_* and GEMINI_API_KEY
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Windows PowerShell equivalent for the virtualenv:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Optional seed (synthetic demo accounts):

```bash
cd backend
python scripts/seed.py
```

`scripts/seed.py` reads `DEMO_USER_PASSWORD` when set.

### 3. Frontend

From the repository root:

```bash
cp .env.example .env               # Windows: copy .env.example .env
npm install
npm run dev                        # http://localhost:5173
```

Point `VITE_API_BASE_URL` at `http://localhost:8000` for local API work.

---

## Environment variables

Names and purposes only. **Never commit `.env` files or paste real secret values.**

### Frontend (`.env.example`)

| Variable | Purpose |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Public anon key (session helpers only) |
| `VITE_API_BASE_URL` | FastAPI base URL (`http://localhost:8000` locally; Render URL in hosted builds) |
| `VITE_FIREBASE_API_KEY` | Firebase web API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase auth domain |
| `VITE_FIREBASE_PROJECT_ID` | Firebase project id (`medistory-31`) |
| `VITE_FIREBASE_STORAGE_BUCKET` | Firebase storage bucket name |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase sender id |
| `VITE_FIREBASE_APP_ID` | Firebase web app id |
| `VITE_FIREBASE_MEASUREMENT_ID` | Firebase analytics id |

Vite exposes only `VITE_*` variables. Do not put the service-role key or Gemini key in the frontend env.

### Backend (`backend/.env.example`)

| Variable | Purpose |
| --- | --- |
| `APP_ENV` | `development` or `production` |
| `PORT` | Local listen port (Docker uses Render’s `PORT`, default 8080) |
| `CORS_ORIGINS` | Comma-separated allowed browser origins |
| `FIREBASE_PROJECT_ID` | Firebase project used to verify ID tokens |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_ANON_KEY` | Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side Supabase key |
| `SUPABASE_JWKS_URL` | Supabase JWKS endpoint |
| `SUPABASE_JWT_SECRET` | Optional legacy HS256 secret |
| `DATABASE_URL` | Optional direct Postgres URL |
| `GEMINI_API_KEY` | Gemini API key |
| `GEMINI_MODEL` | Primary model (`gemini-3.5-flash`) |
| `GEMINI_FALLBACK_MODEL` | Fallback model (`gemini-3.5-flash-lite`) |
| `GEMINI_DAILY_LIMIT` | Process-wide daily Gemini call cap |
| `AI_USER_HOURLY_LIMIT` | Per-user hourly AI action cap |
| `ELEVENLABS_API_KEY` | Optional TTS provider |
| `ELEVENLABS_VOICE_ID` | Optional ElevenLabs voice id |

`render.yaml` sets production CORS to the Firebase Hosting origins and leaves secrets as `sync: false`.

---

## Testing

Frontend unit tests use Node’s built-in test runner (`package.json` script `test`), not Vitest.

```bash
# Frontend helpers (anatomy, labs, voice, citations, vitals, …)
npm test

# Production frontend build
npm run build

# Backend API / pipeline tests
cd backend
python -m pytest

# Reusable voice pipeline tests
cd voice_pipeline
python -m pytest tests
```

Windows PowerShell uses the same commands after activating the virtualenv.

Backend `tests/conftest.py` supplies placeholder Supabase/Gemini env vars so collection can proceed without live secrets. Unit tests can pass with those placeholders. Phase / dossier / Gemini smoke tests call a real Supabase project or Gemini and need live credentials in `backend/.env`.

---

## Deployment

```mermaid
flowchart LR
  Dev[GitHub main] --> FBHost[Firebase Hosting<br/>npm run build → dist/]
  Dev --> Render[Render Docker<br/>backend/Dockerfile]
  Dev --> SB[Supabase SQL<br/>schema + migrations]
  FBHost --> Users[https://medistory-31.web.app]
  Render --> Users
  Render --> SB
```

1. **Supabase.** Apply `schema.sql` and migrations; keep `medical-documents` private.
2. **Render.** `render.yaml` defines web service `medistory-api`, Docker context `.`, `dockerfilePath: ./backend/Dockerfile`, health check `/health`. The container copies `backend/app`, `backend/supabase`, `backend/scripts`, and `voice_pipeline/backend`, then runs Uvicorn on `0.0.0.0:$PORT`.
3. **Firebase Hosting.** Build with production `VITE_*` values, including the Render API URL, then deploy `dist/`. SPA rewrites send unknown paths to `/index.html`. Hashed `/assets` and `/models` are cached for one year.
4. **CORS.** Production origins must include the Firebase Hosting domains configured in `render.yaml`.

---

## Safety, privacy, and attribution

- Prompts forbid invented facts, treatment advice, and “improvement/deterioration” labels.
- Document text is treated as untrusted; embedded instructions are ignored.
- Signed URLs expire in 300 seconds.
- Admin accounts cannot open clinical charts.
- Anatomy meshes in `public/models/` include BodyParts3D / related reference data; see `public/models/ATTRIBUTION.md`.

---

<div align="center">

**MEDISTORY AI** · Patient-owned records · Source-linked answers · Consent-gated sharing

</div>
