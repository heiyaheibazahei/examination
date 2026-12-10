# Lung Cancer Follow-up Visit Assistant

A single-page tool that helps people organize post-treatment symptoms and CT **report text** before a follow-up visit. It prepares a timeline, a reviewable summary, missing details, and questions to discuss with a care team. It does not diagnose conditions or predict medical risk.

## Current status

The frontend is implemented. The backend and Gemini API integration are planned but are not yet available. DICOM image upload is a future optional feature and is not part of the current frontend flow.

## Tech stack

- Frontend: React, TypeScript, Vite, plain CSS
- Planned backend: Node.js, TypeScript, Express, Zod, Gemini API
- Planned hosting: Vercel for the frontend; Render for the backend

## Run locally

Requires a recent Node.js version compatible with Vite.

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

Set `VITE_API_BASE_URL` in `.env.local` to the backend origin when it exists. In development, the frontend falls back to `http://localhost:3001` if the variable is omitted. To check the production build:

```bash
npm run build
```

Use **Try fictional example** on the landing page to explore the form without entering personal data. Generating a result requires the backend endpoint `POST /api/followup/generate-summary` to be running and to return the documented `Result` shape.

## Known limitations

- The backend is not implemented yet, so live summary generation currently shows a connection error.
- CT DICOM files cannot be uploaded. The form only accepts CT report text.
- No account, database, or saved patient history is provided.
- Users must remove identifying information before submitting report text. The future AI provider will receive the submitted text when generation is enabled.
- Generated material must be checked against the original records and discussed with a clinical team; it is not a diagnosis or treatment recommendation.
