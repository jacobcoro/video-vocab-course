# Video Vocab Course

Self-study course for short-form video, marketing and AI-video vocabulary. Image flashcards with spaced repetition (ts-fsrs), lessons and drills.

Live: https://jacobcoro.github.io/video-vocab-course/

No login. Progress is stored in your browser (localStorage); use Export/Import on the home page to move it.

## Develop

```sh
npm ci
npm run dev     # local server
npm run build   # type-check + production build to dist/
```

Pushing to `main` deploys to GitHub Pages (`.github/workflows/pages.yml`).

## Content

- `content/modules/NN-name.json` — one file per module. Each card has `id`, `term`, `category`, `definition`, `use_when`, `prompt_phrase` and `media` (`{type: "image" | "video", src, alt}`), so later modules can use video clips. The module's `drill` names the drill type.
- `public/images/<module>/` — WebP example images, generated with Higgsfield.
- `content/generation-log.jsonl` — every generation (job id, model, credits, used or rejected and why).

Curriculum: `docs/curriculum.md`.
