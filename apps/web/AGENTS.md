<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Modern Web Guidance

- **Search & Retrieve Before Editing UI**: Before creating or modifying HTML, CSS, or client-side DOM/UI logic in `apps/web` (dialogs, popovers, forms, autofill, animations, scroll containers, accessibility), query the Modern Web Guidance knowledge base:
  - Search guides: `npx -y modern-web-guidance@latest search "<2-5 word query>"`
  - Retrieve guide details: `npx -y modern-web-guidance@latest retrieve "<guide-id>"`
- **Legacy Pattern Scan**: Run `npm run scan:web` from the repository root (`npx -y modern-web-guidance@latest legacy-scan apps/web`) to detect deterministic legacy web platform patterns.
- **Browser Support**: Default to Baseline Widely Available features. When using Newly Available or Limited Availability web platform features (e.g., `<dialog closedby>`, `overscroll-behavior` Scroll Containment on `dialog::backdrop`, CSS `overlay` / discrete `display` transitions), preserve the progressive-enhancement fallbacks documented by the corresponding Modern Web Guidance guides.
- **Project UI Standards**:
  - Use `src/components/ModalDialog.tsx` (native `<dialog>` rendered in the top layer via `showModal()`) for all blocking modals instead of custom `div[role="dialog"]` overlays. Never add `role="dialog"` or `aria-modal` to `<dialog>`, never lock scroll with `overflow: hidden` / `position: fixed` on `html` or `body`, and never put `allow-discrete` inside CSS `transition` shorthand.
  - Pair every form control with an explicit `<label htmlFor>` (avoid nesting `<button>` inside `<label>`), stable `id`/`name`, appropriate `autocomplete` (`username`, `current-password`, `new-password`, `email`, `tel-national`), `inputMode`, `enterKeyHint`, and accessible Show/Hide password toggles with `aria-pressed`.
