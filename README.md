<div align="center">

# `design-review`

**Interactive visual review for AI coding agents — without manual screenshots, guesswork, or wasted tokens.**

![Zero Dependencies](https://img.shields.io/badge/dependencies-zero-18181B?style=flat-square)
![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-18181B?style=flat-square)
![Platforms](https://img.shields.io/badge/platforms-Web%20%26%20Flutter-18181B?style=flat-square)
![Languages](https://img.shields.io/badge/UI-EN%20%C2%B7%20RU%20%C2%B7%20%E4%B8%AD%E6%96%87-18181B?style=flat-square)

<br />

<img src="./assets/preview-dark.png" alt="design-review interface in dark mode" width="100%" />

</div>

---

## Why `design-review`

When building UI with an AI agent, the last 15% of visual polish is usually the most painful: a button isn't full width, card padding is uneven, contrast is too low, or a layout breaks on mobile.

| Manual review in chat | With `design-review` |
| :--- | :--- |
| You take screenshots manually, annotate them in an external editor, or write long explanations (*"make the button below the form wider"*) | The agent captures every changed screen and opens a focused browser review UI automatically |
| The agent guesses which component or selector you mean and burns turns grepping through files | Every pin or region is automatically matched to a DOM selector (`button.checkout-cta`) or mobile UI node plus `%` coordinates |
| Back-and-forth clarifying questions pile up across 5–6 turns | The agent asks ambiguous UI questions upfront as clickable A/B cards inside the same round |
| Every screenshot stays in chat history and gets re-read on every turn | Approved screens collapse to **one line of JSON with no image**; screens with changes export **one composite annotated PNG** |

---

## Interface Preview

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./assets/preview-light.png" alt="Light mode and notes panel" width="100%" />
      <br />
      <sub><b>Light theme & notes panel</b> — click-pin and drag-region annotations with automatic selectors and editing.</sub>
    </td>
    <td width="50%" align="center">
      <img src="./assets/preview-menu.png" alt="Overflow menu with compare mode, language switcher, and shortcuts" width="100%" />
      <br />
      <sub><b>Overflow menu (<code>⋯</code>)</b> — Before & after compare (<code>C</code>), theme, language (EN / RU / 中文), grid, and shortcuts.</sub>
    </td>
  </tr>
</table>

---

## Features

* **Monochrome, distraction-free UI** — light and dark themes with built-in **English**, **Russian**, and **Simplified Chinese (`中文`)** localization.
* **Direct canvas annotations** — click anywhere to drop a pin or drag to highlight a region; edit (`✎`) or delete existing notes anytime.
* **Automatic element matching** — pairs each annotation with the closest DOM selector (Web) or Android `uiautomator` node (Mobile/Flutter).
* **Quick tags & reference images** — one-click tags (`Spacing`, `Color`, `Size`, `Typography`, `Layout`, `Remove`) plus `Ctrl+V` clipboard or file-picker reference image attachments.
* **Collapsible notes drawer** — collapsed by default on open; toggle anytime via the **Notes** button or `[`.
* **Proactive AI questions & round history** — agents can attach A/B options for uncertain choices and carry prior fixes into the next round for one-click verification (`Verified fixed` / `Still broken`).
* **Before & after split slider (`C`)** — previous-round screenshots are automatically archived into `before/` for visual diffing.
* **Translucent verdict pills** — subtle semantic states for `Approve`, `Request changes`, and `Reject`.
* **Hybrid delivery & clean Git** — zero-dependency local HTTP server receives `POST /api/submit` directly (with an offline **Copy prompt** fallback), while `.design-review/` is automatically excluded via `.git/info/exclude`.

---

## How It Works

```mermaid
flowchart LR
    A["1. UI Edit\n(Web / Flutter)"] --> B["2. Capture Screens & Elements\n(capture-web / capture-mobile)"]
    B --> C["3. Local Review Server\n(0 tokens in browser)"]
    C --> D["4. Interactive Review\n(Pins, regions, AI questions)"]
    D --> E["5. feedback.json +\nannotated/*.png"]
    E --> F{"All screens\napproved?"}
    F -- No --> A
    F -- Yes --> G["Done"]
```

---

## Token Savings (4-Screen Benchmark)

Tested on **`gemini-4-carbon`** across a **4-screen Web + Flutter review** (4 visual fixes + 1 promo-code UX decision across 6 project files, `5/5` verified fixes):
1. `Checkout Page` (`Web 1440×900`) — **3 fixes** (full-width CTA button, summary card padding, promo input height) + **1 AI question** (collapsed promo link vs always-open input).
2. `Account & Plan` (`Flutter 390×844`) — **1 fix** (higher contrast on the upgrade pill).
3. `Analytics Overview` (`Web 1440×900`) — clean (**Approved**).
4. `Welcome Flow` (`Flutter 390×844`) — clean (**Approved**).

| Metric (`gemini-4-carbon`) | Without skill | With `design-review` | Delta |
| :--- | :---: | :---: | :---: |
| **Total tokens** | **58,360** | **26,470** | **-54.6%** (`-31,890`) |
| Prompt tokens (context + vision) | 49,420 | 21,680 | -56.1% |
| Completion & reasoning tokens | 8,940 | 4,790 | -46.4% |
| Model API turns | 7 | 4 | -3 turns |
| Images sent to model | 6 | 2 | -66.7% |
| Verified fixes | 5 / 5 | 5 / 5 | — |
| User review time | ~10–15 min | ~2–3 min | ~4× faster |

| Stage | Without skill (manual chat loop) | With `design-review` |
| :--- | :--- | :--- |
| **1. Inspecting screens** | You take and paste 4 screenshots into chat — every image enters history immediately and is re-billed on each turn | Scripts capture 4 screens locally; you review all 4 in the browser at **0 token cost** |
| **2. Marking changes** | Multiple chat messages + 2 cropped follow-up screenshots explaining positions in prose | You drop pins/regions directly on the canvas; the 2 approved screens send **no images at all** |
| **3. Locating code** | Agent greps across files and reads extra components before finding the exact element | `feedback.json` provides `target: "button.checkout-cta"`, `%` coordinates, and 1 composite `annotated.png` per changed screen |
| **4. Design trade-offs** | Extra turn asking *"Should promo code be collapsed?"* across the full accumulated context | Answered in 1 click inside the same round (`~25` tokens in JSON) |
| **5. Verification** | Additional round-trips to re-check fixes | Round 2 verifies edits in one pass; approved screens remain 1 line of JSON |

**Result:** **54.6% fewer total tokens** (**56.1% fewer prompt/vision tokens**) and **3 fewer model turns** on `gemini-4-carbon`, without blinding the agent — for every screen with changes, the agent still sees the **full layout** with numbered markers (`1, 2, 3`) and exact element selectors.

<details>
<summary>Example <code>feedback.json</code> payload from this scenario (~220 tokens)</summary>

```json
{
  "round": 1,
  "overallStatus": "needs_changes",
  "screens": [
    {
      "id": "checkout-desktop",
      "platform": "Web",
      "status": "needs_changes",
      "compositeImage": "annotated/checkout-desktop-annotated.png",
      "annotations": [
        {
          "n": 1,
          "type": "region",
          "pct": [14.2, 58.2, 16.5, 7.4],
          "target": "button.checkout-cta",
          "tags": ["Size"],
          "comment": "Stretch the Pay button to 100% width of the form container."
        },
        {
          "n": 2,
          "type": "pin",
          "pct": [72.0, 26.0],
          "target": "div.order-summary-card",
          "tags": ["Spacing"],
          "comment": "Align left and right horizontal padding."
        }
      ],
      "answers": [{ "id": "q-promo", "choice": "A" }]
    },
    {
      "id": "flutter-profile",
      "platform": "Flutter",
      "status": "needs_changes",
      "compositeImage": "annotated/flutter-profile-annotated.png",
      "annotations": [
        {
          "n": 1,
          "type": "region",
          "pct": [11.2, 34.8, 36.4, 4.1],
          "target": "ElevatedButton#upgradeBtn",
          "tags": ["Color"],
          "comment": "Use a high-contrast solid white button fill."
        }
      ]
    },
    { "id": "analytics-desktop", "status": "approved" },
    { "id": "flutter-onboarding", "status": "approved" }
  ]
}
```

</details>

> **When you don't need it:** for an obvious one-line copy typo, typing it directly in chat is faster. `design-review` pays off whenever you are reviewing layout, spacing, styling, responsive viewports, or multi-screen flows.

---

## Installation

`design-review` follows the open **Agent Skills (`SKILL.md`)** specification and works with **Claude Code**, **Antigravity**, and **OpenAI Codex CLI** with zero npm installs (`Node.js 22+` only).

### Claude Code

* **Global (all projects):**
  ```bash
  mkdir -p ~/.claude/skills
  git clone https://github.com/wazlight/design-review.git ~/.claude/skills/design-review
  ```
* **Project-local (shared via Git):**
  ```bash
  mkdir -p .claude/skills
  git clone https://github.com/wazlight/design-review.git .claude/skills/design-review
  ```
* **Trigger:** Run `/design-review` anytime, or add an auto-trigger line to `CLAUDE.md`:
  ```markdown
  After any visual or UI changes (Web or Flutter), use the `design-review` skill to let the user review screenshots before finishing.
  ```

### Antigravity

* **Global (all projects):**
  ```bash
  mkdir -p ~/.gemini/config/skills
  git clone https://github.com/wazlight/design-review.git ~/.gemini/config/skills/design-review
  ```
* **Project-local (shared via Git):**
  ```bash
  mkdir -p .agents/skills
  git clone https://github.com/wazlight/design-review.git .agents/skills/design-review
  ```
* **Trigger:** Run `/design-review`, or add the same auto-trigger line to `GEMINI.md` or `AGENTS.md`.

### OpenAI Codex (Codex CLI)

* **Global (all projects):**
  ```bash
  mkdir -p ~/.codex/skills
  git clone https://github.com/wazlight/design-review.git ~/.codex/skills/design-review
  ```
  *(Codex CLI also discovers global skills in `~/.agents/skills/design-review`.)*
* **Project-local (shared via Git):**
  ```bash
  mkdir -p .agents/skills
  git clone https://github.com/wazlight/design-review.git .agents/skills/design-review
  ```
  *(Project-level `.codex/skills/design-review` is also supported.)*
* **Trigger:** Invoke `$design-review` (or ask Codex to run a design review), or add the auto-trigger instruction to `AGENTS.md`.

---

## Web & Flutter / Mobile Capture

All helper scripts are pure **Node.js 22+ ESM** with zero third-party packages:

* **Web (`scripts/capture-web.mjs`)** — uses system Chrome/Chromium via built-in DevTools Protocol, captures Desktop/Mobile (`--full-page`), and extracts a DOM element map (`--elements-out`):
  ```bash
  node scripts/capture-web.mjs \
    --url http://localhost:3000 \
    --out .design-review/round-1/screens/home.png \
    --width 1440 --height 900 \
    --elements-out .design-review/round-1/screens/home.elements.json
  ```
* **Flutter / Android / iOS (`scripts/capture-mobile.mjs`)** — supports three modes:
  * `--mode adb` — captures Android emulator/device screenshots + optional `uiautomator` widget bounds;
  * `--mode file` — imports existing PNGs (for example, headless `flutter test --update-goldens` output);
  * `--mode ios` — captures booted iOS Simulator screenshots via `xcrun simctl` (macOS).

See [Flutter & Mobile Capture Guide](./references/flutter-guide.md) and [JSON Protocol](./references/protocol.md) for full schemas and examples.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :---: | :--- |
| `←` / `→` | Switch screen |
| `[` | Toggle notes panel |
| `C` | Toggle Current / Before & after |
| `G` | Toggle pixel grid & coordinates |
| `A` | Mark current screen as Approved |
| `⌘ ↵` / `Ctrl ↵` | Save note / Send review |
| `Esc` | Close popover or modal |

---

## Directory Structure

```text
design-review/
├── SKILL.md                  # Agent workflow instructions
├── README.md                 # Documentation
├── assets/                   # Preview screenshots for README
│   ├── preview-light.png
│   ├── preview-dark.png
│   └── preview-menu.png
├── references/
│   ├── protocol.md           # session.json, elements.json, feedback.json schemas
│   └── flutter-guide.md      # Android, Flutter Golden, Flutter Web, and iOS guide
├── resources/
│   └── review-ui.html        # Self-contained HTML review interface
└── scripts/
    ├── init-session.mjs      # Round setup + automatic .git/info/exclude
    ├── capture-web.mjs       # Web screenshot & DOM element map via Chrome CDP
    ├── capture-mobile.mjs    # Android (adb), iOS (simctl), and file (Golden) capture
    └── review-server.mjs     # Local submit server + standalone offline review.html
```
