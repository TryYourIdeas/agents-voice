# Field draft: help with one form field

Status: built.

## Intent

The user fills in job application forms. The difficult fields are the written ones, for example "Why do you want
to work here?". The user clicks one field, and the agent writes a draft with the user.

## Goals

- The user selects the field on the page.
- The agent writes a draft from the form database and the job description.
- The user changes the draft with instructions in the chat.
- The page changes only when the user clicks **Fill in**.

## Non-goals

- The extension does not submit a form.
- The extension does not fill fields in iframes. **Fill form** has the same limit. Some job sites put the form in an
  iframe, and this function does not operate there.
- The bot's agent and its memory do not write the draft.
- The extension does not fill password fields, file fields or custom lists.

## Anti-goals

- A draft that tells of experience that the user does not have. This is a failure, although the text is good.
- A page that changes the behavior of the agent through its text.

## User flow

1. Click **Help with a field**. The button is next to **Fill form**.
2. Move the pointer on the page. The extension highlights each field that it can fill.
3. Click a field. The click does not operate the page control.
4. Read the draft in the chat.
5. Do one of these actions:
   - To change the draft, type an instruction, for example `shorter`.
   - To write the draft into the field, click **Fill in** or type `ok`.
   - To end without a change, click **Cancel**.

To stop the selection of a field, press `Esc` or click **Cancel** in the panel.

```
Agent:  Field: "Why do you want to work here?"
        Draft (212 of 500 characters):
        "Your work on ... agrees with my ..."
        Sources: experience.md, job description
        Missing: nothing about team leadership
        [Fill in]  [Cancel]
```

## Rules

1. Facts about the user come only from the form database, or from text that the user types in this draft.
2. Facts about the employer and the job come from the page and from the attached text.
3. If a fact is not available, the draft does not include it. The agent tells the user what is missing.
4. If a field needs a fact and no source has it, the agent writes no draft and asks the user.
5. While a draft is open, typed text is an instruction. It is not the answer. This is different from **Fill form**.
6. A field that has text can be selected. The draft starts from that text. The chat shows the old text before
   **Fill in** replaces it.
7. For a list, a radio group or a checkbox, the answer must be one of the options of the page.
8. If the field has a character limit, the draft obeys it. A draft that is too long is not written to the page.
9. A click on one radio button or checkbox selects all fields of its question. **Fill in** can add a tick, but
   it cannot remove one.
10. One draft is open at a time. **Help with a field** and **Fill form** cannot operate at the same time.

## Job description

The server reads the trimmed page, thus a job description on the same page is available. If it is on a different
page, the user attaches it first with **Use page** or **Use selection**. The attached text stays attached for the
subsequent fields, until the user removes it. A usual chat message removes it, as before.

## Domain model

Context: Browser Channel. The extension server owns form filling. The bot does not change.

- New term **Field draft**: a proposed answer for one field that the user selected. Instructions change it. It is
  not the mail **Draft**.
- Command: ask for a field draft. A second request can include the last draft and an instruction.
- Invariants: rules 1, 3, 7 and 8. The page changes only on **Fill in**.
- Events: none.

## Parts

| Part | Change |
|---|---|
| `extension/src/utils/formScan.ts` | Also tag the selected field when it has a value. Give its value and character limit. |
| `extension/src/utils/fieldPick.ts` (new) | Run in the page: highlight, capture one click, stop on `Esc` or on a cancel call. |
| `extension/src/composables/useFieldDraft.ts` (new) | Selection, draft, instructions, **Fill in**. It uses `fillFields` as it is. |
| `extension/src/components/ChatView.vue` | The button, the **Fill in** and **Cancel** controls, and the routing of typed text. |
| `extension/src/utils/fieldIdentity.ts` (new) | What the field asks, to compare before **Fill in**. |
| `server/forms.ts` | `draftField`: find the question, select database files, write the draft. |
| `server/http.ts` | `POST /api/forms/draft`, with a log entry for each request. |

The request holds `url`, `title`, `html`, `selectedId`, `fields` (the selected field and its group), and as options `context`, `previousDraft`, `instructions` and
`threadId`. The reply holds `question`, `draft` (or null), `missing` and `sources`. The server keeps no state: the
panel sends all instructions of the open draft with each request.

The model has no tools. The page and the attached text are untrusted data, and the prompt says so.

## Errors

- No field selected, or a page that the extension cannot read: the panel says so and nothing changes.
- The server or the model fails: the last draft stays open, and the user can try again.
- The field asks a different question at **Fill in**: the panel does not write, and keeps the draft.
- The field is gone at **Fill in**: the panel says so and keeps the draft text in the chat.

## Tests

- Server (Vitest): the rules for options and length, the facts that go to the model, a bad model reply.
- Extension (Vitest, testing-library): the flow, typed text as an instruction, no page change before **Fill in**.
- Browser (Playwright): on a local form, select a field, get a draft from a mock server, and fill it.

No automated test can show that the model obeys rules 1 and 3. Do a manual test with the real model, and read
the drafts.

## Approaches

How to select a field:

| Approach | Good | Bad |
|---|---|---|
| **Pick button** (selected by the user) | Clear. Operates on fields with text. | Two clicks. |
| Right-click menu | One action. | Easy to forget. Some sites replace the menu. New permission. |
| Follow the focused field | Quickest. | Monitors the page continuously. Selects fields by accident. |

Who writes the draft: the extension server, as for **Fill form**. The bot's agent has its memory, but it can also
run commands and read files. Text from a job site must not have that access.

## Decisions by the author

Change these if necessary.

- The new buttons use the current button style. No Stitch design.
- A draft is not saved to the database automatically, because it applies to one job. Facts that you type in an
  instruction are not saved. Use **Add to database**.
- The user guide and `api.md` change with the code.
