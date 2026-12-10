# Save Page as Markdown Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** A "Save as Markdown" side-panel button that downloads the page's main content and images as a zip.

**Architecture:** The side panel reads the rendered HTML from the active tab, then a pure module
extracts the article, downloads images, converts to Markdown and zips. The server is not involved.

**Tech Stack:** @mozilla/readability, turndown + turndown-plugin-gfm, fflate, Vue 3, vitest.

**Spec:** docs/superpowers/specs/2026-12-10-extension-save-page-markdown-design.md

## Global Constraints
- Zip `<slug>.zip` holds `<slug>.md` and `images/NN-name.ext`.
- A failed image keeps its remote URL; the panel reports the count.
- Nothing is sent to `ai-extension/server`.

## Review Focus
- Relative URLs and `<base>`: resolve against the page, never the extension origin.
- The same image used twice: one download, one file.
- An image URL answering with HTML (login page): counted as failed.
- Page with no article: whole body converted.
- Titles with slashes or non-Latin text: safe, non-empty filename.

### Task 1: `src/utils/pageArchive.ts`
**Interfaces:** `buildPageArchive(page: { html: string; url: string; title: string }, fetchImage?: typeof fetch): Promise<{ filename: string; data: Uint8Array; failedImages: number }>`
- [ ] Failing tests in `pageArchive.test.ts` (one per Review Focus line, plus formatting, lazy and data: images)
- [ ] Implement; tests pass; commit

### Task 2: button and download
**Files:** `usePageContext.ts`, `utils/downloadFile.ts`, `ChatView.vue`, their tests, `e2e/chat.spec.ts`, docs
**Interfaces:** `grabPageHtml(): Promise<{ html: string; url: string; title: string }>`, `downloadFile(filename: string, data: Uint8Array, type: string): void`
- [ ] Failing component tests: button saves; disabled while saving; failed-image count shown; error alert
- [ ] Implement; `npm test`, `npm run build`, Playwright download check
- [ ] Update features.md, manual.md, changes.md; commit
