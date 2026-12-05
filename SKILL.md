---
name: design-review
description: >-
  Use this skill whenever making visual or UI changes to a Web or Flutter/Mobile
  application, or when the user asks for a design review. Captures screenshots
  and element maps, opens an interactive monochrome review UI where the user can
  annotate regions/pins, answer AI clarifying questions, compare Before/After,
  and approve or request changes, then returns a token-efficient feedback
  package directly to the agent.
---

# Design Review

Visual review loop for Web and Flutter/Mobile interfaces. Keeps the feedback
exchange crisp, visual, and token-efficient across rounds (`round-1` → `round-2`
→ ... → `approved`).

All scripts are zero-dependency Node.js ESM modules located in `./scripts/`.
See [protocol.md](./references/protocol.md) for JSON schemas and
[flutter-guide.md](./references/flutter-guide.md) for Flutter/Mobile capture
details.

## Workflow

### 1. Initialize a review round

Run [init-session.mjs](./scripts/init-session.mjs) in the target project root:

```bash
node ./scripts/init-session.mjs --project <project-dir>
```

This creates `<project>/.design-review/round-<N>/`, adds `.design-review/` to
`.git/info/exclude` (never touches `.gitignore`), copies the previous round's
screenshots into `before/` for Before/After comparison, and outputs
`prior-issues.json` if `round-<N-1>` had unresolved feedback.

### 2. Capture screenshots & element maps

Capture every changed or newly built screen into `round-<N>/screens/`.

* **Web (Desktop & Mobile)** — start the dev server if needed, then run
  [capture-web.mjs](./scripts/capture-web.mjs):

  ```bash
  node ./scripts/capture-web.mjs \
    --url http://localhost:3000/checkout \
    --out <roundDir>/screens/checkout-desktop.png \
    --width 1440 --height 900 \
    --elements-out <roundDir>/screens/checkout-desktop.elements.json
  ```

  Add `--full-page` for scrollable pages. Capture a mobile viewport (`--width 390 --height 844`) for responsive changes.

* **Flutter / Mobile** — use [capture-mobile.mjs](./scripts/capture-mobile.mjs)
  (`--mode adb`, `--mode ios`, or `--mode file` for headless Golden PNGs). See
  [flutter-guide.md](./references/flutter-guide.md).

### 3. Build `session.json` (and ask clarifying questions)

Write `<roundDir>/session.json` following [protocol.md](./references/protocol.md):

* Set `image` (`screens/<id>.png`), `beforeImage` (if `before/<id>.png` exists),
  `elementsFile` (`screens/<id>.elements.json`), `width`, `height`, and a brief
  `aiSummary` describing what changed in this round.
* **Ask proactive `aiQuestions`** whenever you had to make a subjective visual
  decision (spacing, button emphasis, layout variant, color contrast). Give 2–3
  clear options (with optional mini preview data URIs or PNGs) so the user can
  pick in one click.
* **Carry over `roundHistory`**: if `prior-issues.json` exists from the previous
  round, list each fixed item with `aiNote` explaining what you changed so the
  user can mark it `Исправлено` / `Всё ещё баг`.
* For screens already `approved` in the previous round with no new changes, keep
  `status: "approved"`.

### 4. Launch the review server and wait for submission

Run [review-server.mjs](./scripts/review-server.mjs) (use a generous wait/timeout
and let the user review in their browser):

```bash
node ./scripts/review-server.mjs --session <roundDir>/session.json
```

* It prints `REVIEW_URL=http://127.0.0.1:<port>` and `OFFLINE_HTML=<roundDir>/review.html`,
  and opens the browser automatically.
* Tell the user briefly what is ready for review (including `REVIEW_URL` in case
  their browser didn't auto-focus) and wait for `review-server.mjs` to exit `0`
  when the user clicks **«Отправить агенту»** (`POST /api/submit`).
* If the user prefers to paste the copied prompt manually, accept the JSON block
  from their message.

### 5. Read feedback with maximum token economy

When `review-server.mjs` finishes, read `<roundDir>/feedback.json`:

1. **Skip images for `approved` screens.** Screens with `status: "approved"`
   and no notes are done — do NOT open their PNG files.
2. **For screens with changes (`needs_changes` / `rejected`)**, read the compact
   annotations (`n`, `pct`, `target`, `tags`, `comment`) and `answers` in
   `feedback.json`, then inspect **ONLY** `<roundDir>/annotated/<id>-annotated.png`
   (the full screen with crisp numbered markers `#1, #2...`) and any attached
   `refs/*` files. This preserves full layout context without wasting tokens.
3. Apply the requested fixes, resolve any `aiQuestions` choices, and repeat
   from **Step 1** (`round-<N+1>`) until `overallStatus === "approved"`.
