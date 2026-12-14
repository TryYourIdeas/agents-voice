# ai-extension: fill a form from a text database

## Intent
The side panel fills in the form on the current page with answers from the user's own Markdown
notes. The user approved building it (2026-12-14), adding: the page is sent to the agent to identify
the form, and every answer is confirmed before it is filled in.

## Behaviour
- **Add to database**: paste Markdown; it is saved as `<relevant-name>.md` in the database directory
  and listed in `index.md` with its path and a short description.
- **Fill form**: the page is sent to the agent, which finds the questions. Answers are looked up via
  `index.md`. Questions are then handled one at a time in the chat:
  - answer found: proposed, filled only after **Fill in** (or a typed replacement);
  - not found: the user is asked;
  - `skip` and **Stop** are always available.
- A typed answer (new or a correction) is saved to the database. Newer entries win.
- The form is never submitted. Filled, hidden, password and file fields are left alone and their
  values are not sent.

## Approaches
1. **Dedicated endpoints (chosen).** Code owns the files and `index.md`; the model only identifies
   questions, picks files, answers and names files. Predictable with a local model, testable.
2. **Chat agent with its file tools.** Less code, but the index can drift, and that agent has a shell
   while page HTML is untrusted.

## Parts
- Extension: `utils/formScan.ts` (runs in the page: tags fillable fields, returns trimmed HTML),
  `utils/formFill.ts` (runs in the page), `composables/useFormFill.ts` (the conversation).
- Server: `knowledge.ts` (files and index), `forms.ts` (model steps, no tools),
  `POST /api/forms/analyze`, `POST /api/knowledge`.
- Database: `KNOWLEDGE_DIR` (default `ai-extension/server/knowledge`), bind-mounted in Docker, not in
  git or the image.

## Limits
- Main frame only (no forms inside iframes). Custom radios and checkboxes (ARIA roles) are clicked;
  custom dropdowns are not supported.
- Very large pages are cut at `MAX_FORM_HTML_CHARS`; the panel says so.
