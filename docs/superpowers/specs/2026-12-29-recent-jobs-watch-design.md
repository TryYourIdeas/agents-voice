# Get Recent Jobs: design

Date: 2026-12-29. Status: approved.

## Purpose

The user wants to know about new jobs on job list pages, and does not want to read those pages each day.
The **Get Recent Jobs** button in the side panel starts a job watch for the open page. Each day, the extension
reads the page again. The system records each new job, sends an e-mail, and posts the job to the Jobs chat.

## Goals

- One click starts a job watch for the open page. The panel shows the jobs that it found.
- The watch keeps the page URL and a parsing recipe. It checks the page one time each day.
- Each new job is kept with its title and the URL of its details. If the list shows them, it also keeps the
  publish date, the salary range and the job type (`remote`, `on-site` or `mixed`).
- Each check with new jobs sends one e-mail. Each new job is one message in the Jobs chat
  (the group **Jobs** of the community **Automations**).
- The user can see the job watches in the panel and can stop each one.

## Not in scope

- Pages after the first page of a list, and jobs that appear only after a scroll.
- Lists that open a job with a click but have no link.
- The detail page of a job. All values come from the list page.
- Filters on the jobs, and checks while Chrome is closed.

## Constraints

- Page HTML and job titles are untrusted text.
- Chrome must be open. A check that was not done runs when Chrome opens again.
- The extension cannot run cheerio code that it gets at run time (Manifest V3). The server runs it.

## Approaches

| | Approach | For | Against |
|---|---|---|---|
| **A (selected by the user)** | Parsing recipe: the model gives CSS selectors, fixed cheerio code applies them | No model code runs. A user can read the recipe. | A very unusual page can be impossible to describe. |
| B | The model writes a cheerio script that runs in an isolated container | Fits almost all pages | Runs untrusted code. Needs one more service. |
| C | The model reads the page at each check | No recipe | Model cost at each check. Results can change. |

This design uses A in place of the "cheerio script" of the request.

## Domain model

- **Bounded context:** Job Watch (new, supporting). The extension server owns it.
- **Aggregate:** `JobWatch` (identity: page URL). It holds the `ParsingRecipe` and its `JobPosting`s.
- **New terms:** job watch, parsing recipe, job posting, check, baseline, announcement, Jobs chat.
  A job posting is not a generation job.
- **Commands:** `watchPage`, `stopWatch`, `recordCheck`, `announce`.
- **Events:** `PageWatched`, `JobPostingsFound`, `JobPostingAnnounced`, `RecipeStoppedWorking`.
- **Invariants:** refer to `docs/domain/model.md`, section 4d.
- **Exception to a current rule:** the announcement e-mail is sent with no `yes` from the user. The recipient is a
  setting, and only code writes the message. No agent can select the recipient or write the text.

## Parts

### Extension

- `ChatView.vue` gets the **Get Recent Jobs** button. A new composable and a small component show the found jobs
  and the list of job watches, each with **Stop watching**.
- The manifest gets the `alarms` permission.
- The service worker makes an alarm each 30 minutes, and one check at browser start. For each job watch that the
  server says is due, it does these steps:
  1. Open the URL in a new tab that is not active.
  2. Wait for the page, then wait until the item selector matches (maximum 30 seconds).
  3. Send the HTML to the server, without scripts, styles and images.
  4. Close the tab.
- Only one check run operates at a time. The service worker closes only tabs that it opened.

### Extension server

- New dependency: `cheerio`.
- `job-recipe.ts` (pure): applies a recipe to HTML and gives job postings.
- `job-watch.ts` (pure): due rule, new-job rule, job identity.
- `job-store.ts`: SQLite (`node:sqlite`), in `ai-extension/server/data/` (a volume, not in git).
- Model step (same pattern as `forms.ts`, no tools): HTML to recipe.
- Routes: `GET /api/jobs/watches` (with `due`), `POST /api/jobs/watches`, `DELETE /api/jobs/watches/:id`,
  `POST /api/jobs/watches/:id/check`.

Recipe:

```json
{ "item": "li.job-card", "title": "h3", "link": "a.details", "idParams": ["jk"],
  "publishDate": "time", "salaryRange": ".pay", "jobType": ".workplace" }
```

- `publishDate`, `salaryRange` and `jobType` are optional. If a job has no value, the field stays empty.
- If the selector finds no date or no amount of money, code takes it from a short text in the job (for example
  "3 hours ago" or "$30,000 - $45,000"). A small local model often selects the wrong element.
- Of a list, the model sees only the first three entries, so that the page fits its context.
- The publish date is the `datetime` attribute, if the element has one. If not, it is the text of the page
  (for example "2 days ago").
- The salary range is the text of the page. The system does not change the currency or the period.
- Code, not the model, changes the job type text into `remote`, `on-site` or `mixed`. It reads English,
  Portuguese and Spanish words. `mixed` includes "hybrid". If the text is not clear, the field stays empty.
- The e-mail and the Jobs message show the values that a job has.
- Selectors must be standard CSS, because the browser also uses `item`.
- `idParams` lists the query parameters that identify a job. The identity of a job is the address without all
  other parameters. This stops a second announcement when a site changes its tracking parameters. If the address
  has none of the listed parameters, all parameters stay but the known tracking ones.
- The server applies a new recipe before it keeps it. It refuses a recipe that finds no job, or that gives two
  jobs the same identity. The model gets one second try. Then the panel shows the reason.

### Bot

- New routes on the internal API: `POST /api/jobs/email` (one list of jobs) and `POST /api/jobs/post` (one job).
  They use `deliverEmail` and the send code of the outbox.
- The routes need the header `x-jobs-token`. `execute_bash` does not get the `JOBS_*` variables, thus an agent
  cannot call them with the token.
- Settings: `JOBS_DEVICE`, `JOBS_CHAT` (chat id or exact name), `JOBS_EMAIL_TO`, `JOBS_ANNOUNCE_TOKEN`. If the
  name matches no chat, or more than one chat, the bot sends nothing and gives the reason.
- A posted title is one line of maximum 200 characters. It cannot start with `@ai` or `!ping`. Only `http` and
  `https` links are accepted.

## Rules for a check

- The first check of a job watch is the baseline: it records the jobs and announces nothing.
- A job posting is new when its identity was never recorded for this watch.
- A check is due 24 hours after the last good check. A failed check is tried again after 1 hour.
- A check that finds no job is a failed check. After three failures, the system sends one warning e-mail.
  It does not post the warning to the Jobs chat.
- A failed e-mail or post is tried again at the next check. A post that WhatsApp did not confirm is not tried
  again, because it can arrive.
- One check posts a maximum of 20 jobs. The other jobs go at the next check.
- A second click on a watched page makes a new recipe and records the current jobs as a baseline.
- If the tab does not load, the extension tells the server, and the check is a failed check.
- **Stop watching** removes the job watch and its job postings.

## Risks

- The extension server accepts requests with no `Origin` header. A local process, or another container, can send
  false jobs. The messages go only to the set recipients. The bot's shell tool can reach that server, thus an
  agent that obeys page text can cause such messages. A token for the extension server is not in this change.
- If the connection fails after a send and before the answer, one message can be sent two times.
- A login page or a bot check on the job site gives a failed check.

## Tests

- Vitest: recipe, watch rules, store and routes (server). Bot routes and message rules (whatsap).
  Composable, component and service worker with a false `chrome` (extension), with testing-library.
- Playwright: from the button to a second check that finds one new job, with a local test page and false
  model and bot.
- By hand, one time: a real job page, a real e-mail and a real post to the Jobs chat.

## Documentation to update with the code

`docs/domain/` (remove `PLANNED`), `docs/user-guides/` (`manual.md`, `config.md`, `features.md`, `api.md`),
`.env.example`, `ai-extension/CLAUDE.md`, `ai-extension/server/CLAUDE.md`, `whatsap/CLAUDE.md`.
