# User manual

This manual tells you how to use the web UI, the WhatsApp bot and the `ai-extension` Chrome extension. For the
API, refer to [`api.md`](./api.md). For the configuration, refer to [`config.md`](./config.md).

- [1. Start and stop the system](#1-start-and-stop-the-system)
- [2. Speech in the web UI](#2-speech-in-the-web-ui)
- [3. WhatsApp devices, logs and replays](#3-whatsapp-devices-logs-and-replays)
- [4. WhatsApp bot](#4-whatsapp-bot)
- [5. Chrome extension](#5-chrome-extension)

## 1. Start and stop the system

There are two Docker Compose stacks. Run only one stack at a time, because they use the same ports.

| Stack | Compose file | Use it for |
|---|---|---|
| Speech | `docker-compose.yml` | Text to speech and cloned voices |
| WhatsApp | `whatsap-llama-cpp-stt-tts-vision.yml` | The WhatsApp bot, device connection, replays and the Chrome extension |

The web UI has no login. Thus, it opens only on the computer that runs it.

The home page at `http://localhost:3000` shows links to all the pages. A page operates only with the correct stack:

| Page | Speech stack | WhatsApp stack |
|---|---|---|
| `/tts` | Yes | No |
| `/connect` | No | Yes |
| `/share` | No | Yes |
| `/logs` | Yes (read only) | Yes |
| `/models` and `/replay` | No | Yes |

### 1.1 Start the speech stack

An NVIDIA GPU and `nvidia-container-toolkit` are necessary for the `tts` service. For a computer without a GPU,
refer to the [CPU-only builds](./config.md#cpu-only-builds).

1. In the repository root, run this command:

   ```bash
   docker compose up --build
   ```

2. Wait until the services are ready. To see their status, run `docker compose ps`.
3. Open `http://localhost:3000/tts`.

The stack has three services:

| Service | Address | Function |
|---|---|---|
| `ui` | http://localhost:3000 | Web UI |
| `tts` | http://localhost:3300 | Text to speech (Qwen3-TTS) |
| `llama-server` | http://localhost:3350 | Local language model on the CPU |

The first start can take some minutes, because the system downloads and loads the models. The web UI shows
connection errors until `tts` is ready. The `models/` and `voices/` folders keep the models and the cloned voices
between starts.

To stop the stack, run `docker compose down`.

### 1.2 Start the WhatsApp stack

Before the first start, make sure that you have these items:

- A file `.env.whatsap-llama` in the repository root, with the settings of the bot
- A value for `GENERATE_POSTS_API_TOKEN` in the `.env` file
- The `generate-posts` project in the folder adjacent to this repository
- A model server on the host that listens on `0.0.0.0:1235`
- A llama.cpp build for the [speech-to-text service](./config.md#llamacpp-binaries-for-lfm3-audio)

Do these steps:

1. Start the model server. The `start.sh` script does not start it.
2. In the repository root, run `./start.sh`.
3. Open `http://localhost:3000/connect` and [connect a device](#31-add-a-device).

> **CAUTION:** THE `stop.sh` SCRIPT ALSO STOPS THE MODEL SERVER ON PORT 1235. IF OTHER PROGRAMS USE THAT SERVER,
> THEY LOSE THE CONNECTION.

To stop the stack, run `./stop.sh`.

### 1.3 Run only the web UI without Docker

1. Run these commands:

   ```bash
   cd ui
   npm install
   npm run dev
   ```

2. If `tts` is not at `localhost:3300`, set its address in the command:

   ```bash
   TTS_URL=http://my-host:3300 npm run dev
   ```

For the other settings, refer to [`ui` (Nuxt 3)](./config.md#ui-nuxt-3).

## 2. Speech in the web UI

Use the page `http://localhost:3000/tts` with the speech stack.

### 2.1 Make speech from text

1. Type your text in the **Text** box. The maximum is 4000 characters.
2. Select a **Speaker**. The list shows nine preset voices and your cloned voices.
3. Select a **Language**, or keep `Auto`.
4. If you use a preset voice, you can type an **Instruction**, for example `Speak slowly and calmly.`
5. Click **Synthesize**.

The audio starts automatically. You can play it again or download it from the player. If an error occurs, a
message below the form gives the cause.

Cloned voices ignore the **Instruction** field.

### 2.2 Clone a voice

The speech stack has voice clone off, because it uses more GPU memory.

To set it on:

1. In `docker-compose.yml`, set `QWEN_TTS_ENABLE_CLONE` to `"true"`.
2. Make sure that the GPU has sufficient free memory for a second model of 1.7B parameters.
3. Run `docker compose up -d tts`.

To clone a voice:

1. Click **Clone a new voice**.
2. Select an audio file, or click **Record**, speak and click **Stop**. Use 3 to 10 seconds of clear speech.
3. In **Reference transcript**, type the exact words of the audio.
4. If you want a specified name, type it in **Voice ID**.
5. Click **Clone voice**.

A Voice ID can have letters, digits, `_` and `-`, with a maximum of 64 characters. It cannot be the name of a
preset voice. If you keep the field empty, the system makes an ID.

The page then selects the new voice. The system keeps cloned voices between starts. The web UI cannot delete a
voice. To delete one, use `DELETE /voices/{voice_id}` ([`api.md`](./api.md)).

The browser gives access to the microphone only on HTTPS or `localhost`.

### 2.3 Transcription

The **Transcribe speech** section of this page does not operate. Its two speech-to-text services were removed.
To transcribe speech, send a [voice note to the WhatsApp bot](#43-voice-notes-and-images).

## 3. WhatsApp devices, logs and replays

These pages operate with the WhatsApp stack. A device is one WhatsApp account that is linked to the bot. You can
link more than one device.

### 3.1 Add a device

1. Open `http://localhost:3000/connect`.
2. In **Name**, type a name with lowercase letters, digits and dashes.
3. In **Label**, type a name that is easy to read.
4. Click **Add Device**. The page of the device shows a QR code.
5. On the phone, open **WhatsApp → Settings → Linked Devices → Link a Device**.
6. Scan the QR code.

The page shows **Connected** after the scan. The QR code expires after approximately one minute. If the scan is
unsuccessful, click **Refresh QR code**. If you do not scan in time, the page shows **Disconnected**.

The QR code is also in the log of the bot:

```bash
docker compose -f whatsap-llama-cpp-stt-tts-vision.yml logs -f whatsap
```

The system keeps the session of the device in `whatsap/devices/<name>/session`.

### 3.2 Connect a device again

A device shows **Disconnected** when its session stops. To connect it again:

1. Open the page of the device.
2. Click **Reconnect**.
3. If a QR code shows, scan it.

No QR code is necessary if the session is still valid.

### 3.3 Read the agent logs

1. Open `http://localhost:3000/logs`.
2. To see only some entries, set the filters and click **Apply**.
3. To see the details of an entry, click its number.

Each row shows one message and its reply, with the agent, the model, the tools and the token count.

### 3.4 Replay a message with a different model

A replay runs a logged message again in a test area. It does not send or write real data.

1. Open `http://localhost:3000/models`.
2. Click **Add**.
3. Type the **Name**, **Model name** and **Base URL**. For the model server on the host, the URL is
   `http://host.docker.internal:1235`.
4. If the server needs a key, type the **API key**.
5. Click **Save**.
6. Open `/logs` and click **Replay** in the row of the message.
7. Select a model configuration.
8. Click **Run replay**.
9. When the run is complete, read the results in **Messages**, **Files** and **Mail**.

To change a configuration, click **Edit**. To keep the current key, do not type in **API key**.

The replay shows in `/logs` with the label **Replay of #N**. Thus, you can compare the two replies.

```mermaid
sequenceDiagram
    participant U as /replay page
    participant N as ui (Nitro)
    participant B as whatsap bot
    participant M as selected model
    participant D as logs DB
    U->>N: POST /api/replay {turnId, modelConfigId}
    N->>B: proxy POST /api/replay
    B->>D: read original turn and tool events, create replay turn
    B-->>U: 202 {replayTurnId}
    B->>M: run agent with mock tools (sandbox made from the log)
    M-->>B: answer
    B->>D: complete the turn, keep sandbox chat, files and emails
    loop every 1.5 s until status is not running
        U->>N: GET /api/logs/turns/:id and /sandbox
        N->>D: read-only queries
    end
```

### 3.5 Send a message to multiple channels

Before you start, set `OUTBOX_UI_TOKEN` in `.env` and the S3 settings in `.env.whatsap-llama`. Refer to
[Configuration](config.md#send-message-to-multiple-channels).

> **CAUTION:** SEND ONLY TO PERSONS AND GROUPS THAT EXPECT YOUR MESSAGE. WHATSAPP CAN BLOCK AN ACCOUNT THAT SENDS THE SAME MESSAGE TO MANY CHATS.

1. In WhatsApp or in the side panel, tell the bot to queue the message. For example: `@ai queue this video to share`.
2. Open `http://localhost:3000/share`.
3. In **Pending messages**, click **Select** on the message.
4. Select one or more chats. Use **Search chats** to find a chat.
5. Click **Continue**.
6. Read the message and the recipients.
7. Click **Send**. The page shows the result for each recipient.
8. If a recipient failed, click **Send again to failed**. This button also shows in the lists.

WhatsApp can give no answer to a send. Then the result is **Failed**, but the message can still arrive.
Look at the chat before you send it again.

To send a file again, click **Send again** in **Shared files**. To remove a message that was not sent, click
**Discard**, then click **Confirm discard**.

## 4. WhatsApp bot

Send these commands from a linked WhatsApp account. Each command starts with `@ai`.

### 4.1 Basic commands

| Command | Result |
|---|---|
| `@ai help` | Shows the list of commands |
| `@ai <message>` | Sends your message to the default agent |
| `@ai clear session` | Erases the conversation and the notes of this chat for all agents |
| `@ai list channels` | Shows the names of all chats |
| `@ai list groups` | Shows only the groups |
| `@ai save <group name> members` | Saves the member list of a group |

The member list goes to `devices/<device>/channels/<group-name>/members.md`. The group name must match a name
from `@ai list channels`. The bot refuses a name that two chats use.

While the bot operates on your request, it sends `thinking...` for each model call. Thus, one long request can
give some of these messages. Scheduled tasks do not send them.

### 4.2 Named agents

A named agent has a specified function, for example a math coach. For the full list of agents, refer to
[`features.md`](./features.md#whatsapp-bot-whatsap).

| Command | Result |
|---|---|
| `@ai list agents` | Shows the available agents |
| `@ai @agent <agent name> [message]` | Sends a message to that agent |

Example: `@ai @agent math-coach I want to practice fractions`

To continue with the same agent, reply to one of its messages and start your text with `@ai`. A reply with an
image goes to the default agent.

Each named agent has its own conversation memory in each chat.

### 4.3 Voice notes and images

- To show an image to the bot, attach it or quote it in an `@ai` message.
- To send speech with a command, quote a voice note in an `@ai` message.

In some chats, a voice note goes to the agent without `@ai`. The `STT_ALLOWED_CHATS` setting in the Compose file
gives the names of these chats. In the WhatsApp stack, the bot also replies to these voice notes with speech.

### 4.4 Email

| Command | Result |
|---|---|
| `@ai mail check my new email` | Shows your new messages |
| `@ai mail <request>` | Reads a message, or writes a draft for a new message or a reply |

The bot shows each draft before it sends it. Answer `yes` to send the draft, or `no` to delete it. The bot does
not set a message as read unless you tell it to. For the setup, refer to `whatsap/docs/yahoo-mail.md`.

### 4.5 Scheduled tasks

| Command | Result |
|---|---|
| `@ai schedule <task and time>` | Makes a task for one time or for regular times |
| `@ai list tasks` | Shows the active tasks of this device |
| `@ai cancel task <name>` | Cancels a task |

Example: `@ai schedule every Monday at 9am, remind me to send my timesheet`

The bot confirms the schedule. It sends the result of the task to the chat where you made it.

### 4.6 Saved stories and pitches

The story coach and the pitch coach give a score to your text. You can keep your stories and pitches in a list
for each chat.

1. Send your story to the coach: `@ai @agent story-coach <your story>`.
2. Read the score.
3. Send `@ai save the last graded story`. To give it a name, add `as <name>`.

| Command | Result |
|---|---|
| `@ai save this story as <name>: <story>` | Saves a story without a review |
| `@ai list stories` | Shows the stories with numbers, oldest first |
| `@ai read the story <name or number>` | Shows a story and its feedback |
| `@ai delete story <name or number>` | Deletes a story |

> **CAUTION:** THE BOT DELETES A STORY IMMEDIATELY, WITHOUT A CONFIRMATION. AFTER THE DELETION, THE NEXT STORIES
> GET NEW NUMBERS. READ THE LIST AGAIN BEFORE YOU DELETE ANOTHER STORY.

For pitches, use the agent `pitch-coach` and the word `pitch` in these commands.

The list also shows the texts that `story-builder` and `pitch-builder` write. Each version that you save is a
different entry.

### 4.7 Conversation memory

The bot automatically changes long conversations into notes. It also keeps facts about you.

To correct a fact, tell an agent the correct fact. You can also edit `devices/<device>/memory/user-facts.md`.
The `@ai clear session` command erases the notes of the chat, but it keeps the facts about you.

```mermaid
sequenceDiagram
    participant U as You
    participant B as Bot
    participant A as Agent
    participant M as Memory files
    U->>B: message
    B->>A: run turn
    A-->>U: reply
    A->>M: save facts and notes from the oldest messages
    A->>A: remove those messages
```

### 4.8 Keep files in Amazon S3

1. Set up the bucket. Refer to [`config.md`](./config.md#file-storage-local-and-s3).
2. Tell the agent the path, for example: `@ai save this summary to /s3/reports/summary.md`.
3. To see the files, send `@ai list the files in /s3/reports`.

A path without `/s3/` is on local disk. After a write to S3, the tool reply ends with `(Amazon S3)`.

## 5. Chrome extension

The extension shows a side panel where you chat with the agent about a web page. The agent is the same agent as
in WhatsApp. It knows the facts that the bot saved about you, and it can use the coaches.

From the side panel, the agent can read and search. It cannot send messages, use email, schedule tasks or save
memory. It can prepare a post, which starts only after you [confirm it](#53-make-a-post).

### 5.1 Install the extension

The [WhatsApp stack](#12-start-the-whatsapp-stack) must run, because it has the server of the extension.

1. Run these commands:

   ```bash
   cd ai-extension/extension
   npm install
   npm run build
   ```

   On `main`, the build can increase the version of the extension. Then it makes a `release/extension-<version>`
   branch. Merge that branch into `main`. Until you do, the build shows a warning and keeps the version.

2. In Chrome, open `chrome://extensions`.
3. Set **Developer mode** to on.
4. Click **Load unpacked** and select the folder `ai-extension/extension/dist`.
5. Click the **AI Page Assistant** icon in the toolbar.

The extension asks for access to all `http` and `https` pages. This access is necessary to read a page from the
side panel. For the settings, refer to [`ai-extension`](./config.md#ai-extension).

### 5.2 Chat about a page

1. If you want to discuss a part of the page, select the text and click **Use selection**.
2. If you want to discuss the full page, click **Use page**.
3. Type your message and click **Send**.

The attached text shows above the input box. These two buttons do not send data to the server. The panel erases
the attached text after each message. If the panel cannot read the page, a red message gives the cause.

```mermaid
sequenceDiagram
    participant U as User
    participant P as Side panel
    participant T as Active tab
    participant S as ai-extension/server
    participant B as whatsap bot

    U->>P: Click "Use selection"
    P->>T: chrome.scripting.executeScript
    T-->>P: selected text
    U->>P: Type message, click Send
    P->>S: POST /api/chat {message, context, threadId}
    S->>B: POST /api/browser/chat
    B-->>S: {reply}
    S-->>P: {reply}
    P-->>U: Show reply
```

### 5.3 Make a post

The `generate-posts` service makes posts with an image, or animated posts.

1. Ask for a post, for example `make a post about solar energy`. For an animation, ask for an animated post.
2. Read the prompt that the panel shows.
3. If you want a draft article for an image post, select **Publish as a draft article**.
4. Click **Confirm** to start, or **Cancel** to stop.

Nothing starts before you click **Confirm**. A proposal expires after 15 minutes. The panel then shows the
progress and the result. An animation can take more than 10 minutes, and the system does not publish it.

### 5.4 Save a page as Markdown

1. Open the page and the side panel.
2. Click **Save as Markdown**.
3. The first time, select the folder for your pages, for example `/mnt/data/library/pending-organize`. Then let
   Chrome write to it.

The extension saves `<page-title>.zip` in that folder. The file contains the Markdown text and an `images/` folder.
If a file with that name is there, the extension adds a number, for example `<page-title>-2.zip`.

The extension uses the same folder the subsequent time. After you start Chrome again, Chrome can ask you to let it
write to the folder. To use a different folder, click **Change folder**. If you moved or removed the folder, click
**Change folder** and select a folder.

The file contains only the main content, without menus, advertisements and footers. If the extension finds no
article, it converts the full page. Some content can be missing.

If the download of an image is unsuccessful, the Markdown keeps its web address. The file does not contain inline
SVG drawings, canvases, videos or background images. The extension cannot read `chrome://` pages or the Chrome
Web Store.

```mermaid
sequenceDiagram
    participant U as You
    participant P as Side panel
    participant T as Active tab
    participant H as Image hosts
    U->>P: Save as Markdown
    P->>T: read the page HTML
    P->>H: download the images of the article
    P->>U: ask for a folder (first time)
    P->>U: write <page-title>.zip in the folder
```

### 5.5 Fill a form from your notes

First, add your data:

1. Click **Add to database**.
2. Paste Markdown text, for example your contact details.
3. Click **Save**. The panel shows the name of the new file.

The files are in `ai-extension/server/knowledge/`. You can read, edit or delete them. If you delete a file, also
remove its line from `index.md`.

Then fill the form:

1. Open the page with the form.
2. Click **Fill form**.
3. For each question, do one of these actions:
   - To accept the proposed answer, click **Fill in** or type `ok`.
   - To give a different answer, type it.
   - To ignore the question, click **Skip**.
4. Examine the form, then submit it.

The extension does not submit the form. To end the procedure before the last question, click **Stop**. If a
question has options, type one of them. For checkboxes, you can type more than one, with commas between them.

The extension saves each answer that you type, and proposes it the subsequent time. It does not change fields
that have a value, or hidden, password and file fields. It cannot fill forms in iframes or custom lists. After a
page load or a new step of a form, click **Fill form** again.

```mermaid
sequenceDiagram
    participant U as You
    participant P as Side panel
    participant T as Active tab
    participant S as ai-extension/server
    participant D as knowledge/
    U->>P: Fill form
    P->>T: mark the fields, read the reduced HTML
    P->>S: POST /api/forms/analyze
    S->>D: read index.md and its files
    S-->>P: questions and proposed answers
    loop each question
        P-->>U: question and proposed answer
        U->>P: confirm, type an answer, or skip
        P->>T: fill the field
        opt typed answer
            P->>S: POST /api/knowledge
            S->>D: new file and line in index.md
        end
    end
```

#### Help with one field

Use this procedure for a written question, for example in a job application.

1. If the job description is on a different page, open that page and click **Use page**.
2. Open the page with the form.
3. Click **Help with a field**.
4. Click the field on the page. To stop, press `Esc` or click **Cancel**.
5. Read the draft. It shows its sources and the facts that the agent did not have.
6. To change the draft, type an instruction, for example `shorter`.
7. To write the draft into the field, click **Fill in** or type `ok`.

While the agent writes, **Cancel** stops the draft. If a change cannot be written, the earlier draft stays.
If the page puts a different question in the field, **Fill in** does not write.

While a draft is open, typed text is an instruction and not the answer. To write your own text, type it in the
field on the page. **Cancel** closes the draft and does not change the page.

The agent gets facts about you only from your database and from your instructions. Read each draft before you
submit the form, because the model can make a mistake. The extension does not save drafts to the database.

A field that has text can be selected. On checkboxes, **Fill in** can add a tick, but it cannot remove one.
This function does not operate on forms in iframes, or on password fields, file fields and custom lists.

### 5.6 Find the log of the side panel

Open `http://localhost:3000/logs` and select `ai-extension` in the **Agent** filter. The log has your chat
messages, form answers and database entries. It includes the page text that you attached. **Save as Markdown**
does not make a log entry.

### 5.7 Get recent jobs

The extension can check a job list page each day and tell you about new jobs. Before the first use, set the
[`JOBS_*` settings](./config.md#job-watches-get-recent-jobs).

1. Open the page that shows the list of jobs.
2. In the side panel, click **Get Recent Jobs**.

The panel shows the jobs that it found. These jobs are the baseline: the system does not announce them. Make sure that
the list in the panel agrees with the list on the page.

Each day, the extension opens the page in a tab that is not active, reads it and closes the tab. For new jobs, you get
one e-mail, and the Jobs chat gets one message for each job. A message has the job title, the link and, if the list
shows them, the job type, the salary range and the publish date.

To stop a job watch, click **Stop watching** next to the page under **Watched job pages**.

Limits:

- Chrome must be open. A check that was not done runs when Chrome opens again.
- The server and the bot must run.
- The extension reads only the first page of a list. It does not read jobs that appear only after a scroll.
- Each job must have a link to its details.
- One check posts a maximum of 20 jobs. The other jobs go at the next check.

If a page shows **Not working**, three checks did not find a job. You also get one e-mail. Open the page, sign in if the
site asks for it, and click **Get Recent Jobs** again.
