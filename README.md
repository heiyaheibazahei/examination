# Lung Cancer Follow-up Visit Assistant

A single-page tool that helps people organize post-treatment symptoms and CT **report text** before a follow-up visit. It prepares a timeline, a reviewable summary, missing details, and questions to discuss with a care team. It does not diagnose conditions or predict medical risk.

## Current status

The frontend and backend source code are implemented. The backend needs a valid Zhipu AI API key for live generation. DICOM image upload is a future optional feature and is not part of the current flow.

## Tech stack

- Frontend: React, TypeScript, Vite, plain CSS
- Backend: Node.js, TypeScript, Express, Zod, Zhipu AI GLM API
- Hosting target: Vercel for the frontend; Render for the backend. See [DEPLOYMENT.md](DEPLOYMENT.md).

## Run locally

Requires a recent Node.js version compatible with Vite.

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

The example `.env.local` points to the local backend at `http://localhost:3001`. In development, the frontend also falls back to this address if the variable is omitted. For Vercel deployment, set `VITE_API_BASE_URL` to the actual Render URL in Vercel's environment settings. In another terminal, start the backend:

```bash
cd backend
npm install
cp .env.example .env
# Replace the placeholder ZHIPU_API_KEY in .env with your own key.
npm run dev
```

The backend runs on port 3001 by default. Its local example allows both `localhost:5173` and `127.0.0.1:5173`. Set `FRONTEND_ORIGIN` to your deployed Vercel origin and `ZHIPU_API_KEY` to your Zhipu AI key when deploying to Render. `GLM_MODEL` defaults to `glm-5.3-flash`. The backend uses the [Zhipu chat completions API](https://docs.bigmodel.cn/api-reference/%E6%A8%A1%E5%9E%8B-api/%E5%AF%B9%E8%AF%9D%E8%A1%A5%E5%85%A8). It exposes `GET /api/system/health` and `POST /api/followup/generate-summary`, returning `{ "code": "...", "msg": "...", "data": ... }`.

To check the builds and backend tests:

```bash
cd frontend && npm run build
cd ../backend && npm run build && npm test
```

Use **Try fictional example** on the landing page to explore the form without entering personal data. Generating a result requires the backend and a working Zhipu AI API key.

## Known limitations

- The backend returns `503` when the AI key is missing. The public generation endpoint has a basic per-IP in-memory limit; it is not a substitute for account-based quotas.
- CT DICOM files cannot be uploaded. The form only accepts CT report text.
- No account, database, or saved patient history is provided.
- Users must remove identifying information before submitting report text. Zhipu AI will receive the submitted text when generation is enabled.
- Generated material must be checked against the original records and discussed with a clinical team; it is not a diagnosis or treatment recommendation.
