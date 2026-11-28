# Design system

Calm, high-contrast and readable by older users. One light theme. Tokens live in [`frontend/src/index.css`](../frontend/src/index.css); components in [`frontend/src/components`](../frontend/src/components).

## Colour

| Role | Token | Use |
| --- | --- | --- |
| Surfaces | `canvas`, `surface`, `sunken` | Page, raised blocks, quiet fills |
| Text | `ink`, `ink-2`, `ink-3` | Primary, secondary, captions |
| Lines | `line`, `line-strong` | Dividers, control borders |
| Brand | `brand`, `brand-soft`, `stage` | Actions, selection, the call screen |
| Safe or done | `ok` (green) | Taken, passed, confirmed |
| Attention | `warn` (amber) | Missed, check carefully, demo data |
| Urgent only | `danger` (red) | Urgent symptoms, destructive actions, errors |
| Information | `info` (violet) | Questions, not-yet-checked drafts |

Status is always an icon and a word, never colour alone. Chart fills (`chart-taken`, `chart-missed`, `chart-unconfirmed`) were checked for colour-blind separation; amber has low contrast on white, so every chart also prints its numbers or offers a table.

## Type, space and shape

- System fonts only, with Nirmala UI and Noto for Devanagari and Tamil. No web fonts to download.
- Scale: 13, 14.5, 16, 19, 23, 29, 38 px. Body text is 16 px; line height 1.55, or 1.7 for Hindi and Tamil.
- Spacing follows Tailwind's 4 px grid. Sections are separated by whitespace; borders and shadow are for blocks that must stand out.
- Radius: 6, 10, 16 px. Elevation: `raised` (blocks) and `overlay` (dialogs, toasts, the confirm bar).
- Touch targets: 44 px by default, 56 px for call actions, 36 px for compact controls.
- Breakpoints: phone below 640, tablet from 640, sidebar from 1024.

## Components

| Component | Where |
| --- | --- |
| Button (primary, secondary, quiet, danger, stage), Field, CheckRow, Segmented | `ui.tsx` |
| StatusPill, Notice, Skeleton, EmptyState, ErrorState, VoiceDisclosure | `ui.tsx` |
| Toast, ConfirmDialog (native `<dialog>`) | `feedback.tsx` |
| Tablet and BlisterStrip: each medicine drawn in its confirmed colour | `medicine.tsx` |
| TrendChart, MedicineBreakdown | `charts.tsx` |
| Shell: sidebar, phone tab bar, skip link | `shell.tsx` |
| CallStage: one visual state per call state | `features/call/CallStage.tsx` |

## Motion

- Entrances: 260 ms, 6 px rise. Charts grow once. Buttons press to 98%.
- Ringing and listening ripple; speaking and urgent breathe. The ripple is a state indicator, not a sound level.
- `prefers-reduced-motion` removes it all.

## Language

- Interface text: English, Hindi, Tamil in `i18n/strings.ts`.
- Medicine colour, purpose and food words come from `backend/app/config/languages`, the source of truth.
- The patient's own words, medicine names and spoken lines are never translated.
- Screen language and patient language are separate settings.
