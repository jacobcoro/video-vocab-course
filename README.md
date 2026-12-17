# Video Vocab Course

Self-study course for short-form video, marketing and AI-video vocabulary. Image flashcards with spaced repetition (ts-fsrs), lessons and drills.

Live: https://jacobcoro.github.io/video-vocab-course/

No login needed. Progress is stored in your browser (localStorage); use Export/Import on the home page to move it.

Optional: **Sign in with Google to sync** (top right) mirrors progress to Firestore so it follows you across devices. See [Sync and admin](#sync-and-admin).

## Develop

```sh
npm ci
npm run dev     # local server
npm run build   # type-check + production build to dist/
```

Pushing to `main` deploys to GitHub Pages (`.github/workflows/pages.yml`).

## Sync and admin

- Firebase project `video-vocab-course` (Spark plan). The web config in `src/firebase-config.ts` is public by design; access is controlled by `firestore.rules`.
- The Firebase code (`src/cloud.ts`, auth + Firestore Lite) is a separate chunk. It loads only after a learner clicks sign in, or on later visits by someone who signed in before.
- Data: one document per learner at `users/{uid}` with `displayName`, `lastActive` and `progress` (card states, drill bests, miss counts).
- Merge: on sign-in and before every write, the app reads the cloud copy and merges it per card. The record with the most recent review wins. Drill bests keep the higher score.
- Admins: create a document at `admins/{uid}` by hand in the Firebase console (the uid is on the Authentication > Users page). Admins can open `#/admin` to see every learner. Nobody else can read other learners.
- Rules tests: `npm run test:rules` runs `tests/rules.test.mjs` against the Firestore emulator (needs Java 25+ for current firebase-tools).
- Publishing rules: paste `firestore.rules` into Firestore > Rules in the console, or run `npx firebase-tools deploy --only firestore:rules`.

## Content

- `content/modules/NN-name.json` — one file per module. Each card has `id`, `term`, `category`, `definition`, `use_when`, `prompt_phrase` and `media` (`{type: "image" | "video", src, alt, poster?, sound?}`; `sound: true` adds a tap-for-sound button), so later modules can use video clips. The module's `drill` names the drill type and optional `questions` sets the question text per category.
- `public/images/<module>/` — WebP example images and video posters; `public/videos/<module>/` — short muted MP4 clips. All generated with Higgsfield.
- `content/generation-log.jsonl` — every generation (job id, model, credits, used or rejected and why).
- `content/llm-cost-log.jsonl` — every OpenRouter call made at build time (model, tokens, USD cost). The site itself calls no LLM.

Curriculum: `docs/curriculum.md`.
