# The extension server manages the form database, not the chat agent

**Status:** accepted and implemented, 2026-12-14.

**Context.** "Fill form" needs a text database (`index.md` plus Markdown files) and reads untrusted
page HTML. The chat agent has file and shell tools.

**Decision.** Dedicated endpoints: code reads and writes the files; the model is called without tools
and only returns JSON (questions, files to read, answers, file names). Every answer is confirmed by
the user before it reaches the page.

**Consequences.** Text in a web page cannot run commands or write files, and the index cannot drift.
A page could still word a question to draw out a stored fact; the user sees each value before it is
filled in. Plain files mean no search beyond the index descriptions.
