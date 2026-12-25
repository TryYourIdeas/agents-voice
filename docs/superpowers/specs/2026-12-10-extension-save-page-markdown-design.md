# ai-extension: save the current page as Markdown (zip) — design

## Intent
A "Save as Markdown" button in the side panel downloads a zip with the current page's main
content as a Markdown file, plus the images that file references.

## Goals / non-goals
- Goals: headings, links, lists, tables, code and images preserved; works offline from the agent
  server (nothing is sent to it).
- Non-goals: whole-page capture toggle, PDF/HTML export, multi-page crawling, canvas capture.

## Approaches
1. **Main content only (chosen)** — Readability; falls back to the whole body when it finds
   nothing. Clean output, may occasionally drop something wanted.
2. Whole page — nothing lost, but full of navigation, icons and ads.
3. Both, with a checkbox — more UI and testing.

## Design
- Zip layout: `<slug>.md` and `images/NN-name.ext`; zip named `<slug>.zip`.
- The active tab's rendered HTML is read with `chrome.scripting.executeScript`; Readability,
  Turndown (GFM) and fflate run in the side panel.
- Relative URLs are resolved against the page URL; lazy-loaded (`data-src`) and `data:` images
  are handled. Each distinct image is downloaded once.
- An image that cannot be downloaded keeps its remote URL in the Markdown; the panel reports
  the count.
- The button is disabled while saving; errors use the existing alert area.

## Update 2026-12-25: save folder
- The zip goes to a folder that the user selects (File System Access API), not to the download manager.
  Chrome does not let an extension write to a fixed path such as `/mnt/data/...`.
- The folder handle is kept in IndexedDB. **Change folder** replaces it.
- An existing file is never overwritten; the new file gets a number.
