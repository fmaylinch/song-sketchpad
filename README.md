# Song Sketchpad

A tactile browser sketchpad for composing song demos with chords, bass, and drums.

## Features

- Key and scale explorer with diatonic chord pads and preset progressions
- Per-section arrangements with editable bar counts
- 16-step drum sequencer with factory and custom grooves
- Selectable Pop / Rock and 909 drum kits with lane previews
- Chord patterns and sounds, plus chord-following bass patterns
- Loop Section or Full Song playback
- Local sketch library saved in `localStorage`
- Optional Neon Auth sign-in with cloud project sync
- REST API at `/api/projects` for signed-in users and assistant access
- Responsive studio layout for MacBook and iPhone

## Run

```bash
npm install
cp .env.example .env.local
npm run dev
```

Local sketching works without cloud credentials. Set `VITE_NEON_AUTH_URL` to enable sign-in, and `DATABASE_URL` plus Neon Auth server variables to enable `/api/projects`.

## API

- `GET /api/health` — public health check
- `GET/POST /api/projects` — list or create projects
- `GET/PUT/PATCH/DELETE /api/projects/:id` — read, update, or delete a project

Send `Authorization: Bearer <token>` with either a Neon Auth JWT or `SKETCHPAD_API_TOKEN`.

## Build

```bash
npm run typecheck
npm test
npm run build
npm run preview
```
