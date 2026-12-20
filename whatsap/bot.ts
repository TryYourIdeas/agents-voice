// bot.ts
//
// Per-device WhatsApp client + message handling — extracted from index.ts
// so multiple devices can each get their own Client instance sharing the
// same agent/tool/scheduler backend (see
// docs/superpowers/specs/2026-09-08-multi-device-support-design.md).

import whatsapp from 'whatsapp-web.js'
import qrcode from 'qrcode-terminal'
import fs from 'fs'
import path from 'path'

import { callAgent, callNamedAgent, listAvailableAgents, clearSession } from './agent.ts'
import { sendAgentResponse } from './lib/send-agent-response.ts'
import { isBotSend } from './lib/own-messages.ts'
import { quotedMessageText, withQuotedText } from './lib/quoted-text.ts'
import { ownerOfQuoted, recordMessageOwner, shortIdOf } from './lib/message-owners.ts'
import { parseConfirmation, getPendingMail, clearPendingMail, pendingKey } from './lib/pending-mail.ts'
import { deliverEmail } from './lib/yahoo-mail.ts'
import { archiveTask, tasksDir } from './lib/tasks.ts'
import { parsePracticeCommand, practiceKindOfCoach } from './lib/practice-rules.ts'
import { handlePracticeCommand } from './lib/practice-commands.ts'
import { parseSaveMembersCommand, saveChannelMembers } from './lib/channel-members.ts'
import { setWhatsAppClient, tryGetWhatsAppClient } from './lib/whatsapp-client.ts'
import { setDeviceStatus, getDeviceStatus } from './lib/device-status.ts'
import type { DeviceConfig } from './lib/devices.ts'
import { downloadMessageMedia, messageIdOf, transcribeAudio, resolveIncomingMedia } from './lib/message-media.ts'
import type { MessageContent } from "@langchain/core/messages"

const { Client, LocalAuth } = whatsapp

// How long a device is allowed to sit in 'pending' (QR shown, not yet
// scanned) before we give up and mark it 'disconnected'. whatsapp-web.js
// keeps auto-refreshing the QR (a fresh 'qr' event roughly every time the
// old code expires) for as long as the client stays alive, so without this
// a device the user never gets back to would sit "pending" forever.
const QR_PENDING_TIMEOUT_MS = 60_000;

// One pending-timeout timer per device, keyed by device name — reset
// (cleared, not restarted) on 'ready'/'disconnected' so a stale timer can't
// clobber a status that has since moved on. Deliberately *not* reset on
// every 'qr' event: the cap is "1 minute since the QR was first shown",
// not "1 minute since the most recent auto-refresh".
const qrPendingTimeouts = new Map<string, ReturnType<typeof setTimeout>>();

function clearQrPendingTimeout(deviceName: string): void {
    const timeout = qrPendingTimeouts.get(deviceName);
    if (timeout) {
        clearTimeout(timeout);
        qrPendingTimeouts.delete(deviceName);
    }
}

// Chats whose voice notes get transcribed and forwarded to the default agent
// automatically, without needing an "@ai" prefix (voice notes have no text
// body to prefix). Matched against the chat's display name, as shown by
// "@ai list channels". Shared across every device via one env var — if a
// later need arises for per-device STT allowlists, this can move into
// device.md, but nothing in this project's usage needs that distinction yet.
const STT_ALLOWED_CHATS: string[] = process.env.STT_ALLOWED_CHATS
    ? process.env.STT_ALLOWED_CHATS.split(',').map((name) => name.trim()).filter(Boolean)
    : ['@jlabrada71'];

async function getChatNameById(client: any, chatId: string): Promise<string | undefined> {
    // Not using client.getChatById()/message.getChat() here: for self-chat
    // messages (fromMe with no reliable `.to`), whatsapp-web.js's internal
    // _getChatId() can resolve to an invalid id and throw deep inside its
    // page-injected code (same class of fragile internal-Store failure as
    // the getChats() bug worked around in "list channels" below). chatId
    // is always reliably populated here, so read the name directly off the
    // chat store instead.
    return client.pupPage!.evaluate((id: string) => {
        // @ts-ignore - window.require is whatsapp-web.js's own webpack module
        // loader, injected into the page, not typed. whatsapp-web.js@1.34.7
        // dropped the global window.Store shim these bypasses used to rely
        // on — window.require('WAWebCollections')/('WAWebWidFactory') is
        // the modern equivalent, matching how the library's own built-in
        // methods (e.g. GroupChat.js, Contact.js) access the same data.
        const chat = window.require('WAWebCollections').Chat.get(window.require('WAWebWidFactory').createWid(id));
        return chat ? (chat.formattedTitle || chat.name) : undefined;
    }, chatId);
}

// Per-device raw-event log (was a single shared logs.txt before devices
// existed) — same append-only JSON-dump behavior, just scoped under this
// device's own directory.
function logToFile(deviceName: string, data: unknown) {
    const logFilePath = path.join('devices', deviceName, 'logs.txt');
    fs.appendFile(logFilePath, JSON.stringify(data, null, 2), (err) => {
        if (err) {
            console.error('Error writing to log file:', err);
        }
    });
}

export function createDeviceBot(device: DeviceConfig): any {
    const deviceName = device.name;

    const client = new Client({
        authStrategy: new LocalAuth({
            // Must be absolute: Puppeteer/Chromium resolve a relative
            // userDataDir against their own internal cwd, which isn't
            // guaranteed to match Node's process.cwd() — the original
            // single-device code always used an absolute path here, and
            // this refactor initially (incorrectly) dropped it, causing a
            // real, reproducible stuck-after-authenticated hang.
            dataPath: path.join(process.cwd(), 'devices', deviceName, 'session'),
            clientId: deviceName,
        }),
        puppeteer: {
            // Chromium has no usable sandbox when running as root in a container.
            executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
            // --disable-dev-shm-usage: Docker's default 64MB /dev/shm is too
            // small for Chromium and slows its startup.
            args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
            // Default launch timeout (30s) was exceeded when all devices'
            // Chromium instances start at once ("Timed out after 30000 ms
            // while waiting for the WS endpoint URL").
            timeout: 120000,
            // Default (30s) was too tight once a second device's Chromium
            // launches concurrently and competes for CPU during init —
            // hit a real "Runtime.callFunctionOn timed out" ProtocolError
            // from Client.inject() during a second device's initialize().
            protocolTimeout: 120000,
        },
    });

    // Makes this client reachable from tools/get-current-chat.tool.ts and
    // scheduler.ts, both of which are set up before this client exists.
    setWhatsAppClient(deviceName, client);

    client.on('ready', () => {
        console.log(`[${deviceName}] Client is ready!`);
        clearQrPendingTimeout(deviceName);
        setDeviceStatus(deviceName, { state: 'connected' });
    });

    client.on('qr', (qr) => {
        // Terminal QR output stays as a fallback alongside the web UI
        // (ui /connect page) — harmless to keep printing, and useful if the UI
        // container isn't up for some reason. Prefixed with the device
        // name so multiple devices' output stays attributable.
        console.log(`[${deviceName}] scan this QR code:`);
        qrcode.generate(qr, { small: true });
        setDeviceStatus(deviceName, { state: 'pending', qr });

        // Only start the countdown the *first* time this device goes
        // pending — see qrPendingTimeouts' comment above for why a
        // subsequent auto-refreshed 'qr' doesn't restart it.
        if (!qrPendingTimeouts.has(deviceName)) {
            const timeout = setTimeout(() => {
                qrPendingTimeouts.delete(deviceName);
                // Only act if still pending — a 'ready'/'disconnected' that
                // fired just before this timer should win, not get
                // clobbered by a timer that was about to fire anyway.
                if (getDeviceStatus(deviceName)?.state !== 'pending') return;
                console.log(`[${deviceName}] QR not scanned within ${QR_PENDING_TIMEOUT_MS}ms, giving up`);
                setDeviceStatus(deviceName, { state: 'disconnected' });
                try {
                    client.destroy();
                } catch (err) {
                    console.error(`[${deviceName}] failed to destroy client after QR timeout:`, err);
                }
            }, QR_PENDING_TIMEOUT_MS);
            qrPendingTimeouts.set(deviceName, timeout);
        }
    });

    // Visibility into the connection lifecycle beyond just 'qr'/'ready' —
    // useful for diagnosing a stuck or dropped session without needing to
    // patch in diagnostics again.
    client.on('loading_screen', (percent, message) => {
        console.log(`[${deviceName}] [diag] loading_screen:`, percent, message);
    });
    client.on('change_state', (state) => {
        console.log(`[${deviceName}] [diag] change_state:`, state);
    });
    client.on('authenticated', () => {
        console.log(`[${deviceName}] [diag] authenticated`);
    });
    client.on('auth_failure', (msg) => {
        console.log(`[${deviceName}] [diag] auth_failure:`, msg);
    });
    client.on('disconnected', (reason) => {
        console.log(`[${deviceName}] [diag] disconnected:`, reason);
        clearQrPendingTimeout(deviceName);
        setDeviceStatus(deviceName, { state: 'disconnected' });
    });

    const debug = true;
    const MESSAGE = debug ? 'message_create' : 'message';

    // A reply to a message one of the named agents wrote (the daily story prompt, an
    // @agent answer, ...) goes back to that agent, which has the context for it; the
    // default agent would have to guess. Only agents that still exist count.
    const replyOwner = (message: any): string | undefined => {
        const owner = ownerOfQuoted(deviceName, message.rawData);
        if (owner && !listAvailableAgents().includes(owner)) return undefined;
        if (owner) console.log(`[${deviceName}] [debug] reply to a message from agent '${owner}'; routing there`);
        return owner;
    };
    // Records the agent as the author of every message sent, so replies to them route back.
    const recordOwner = (agent: string | undefined) =>
        agent ? (sent: unknown) => { const id = shortIdOf(sent); if (id) recordMessageOwner(deviceName, id, agent); } : undefined;

    client.on(MESSAGE, async (message: any) => {
        logToFile(deviceName, '---- message event ----');
        logToFile(deviceName, message);
        console.log(`[${deviceName}] ---- message-create event ----`);
        console.log(`[${deviceName}] [debug] body:`, JSON.stringify(message.body), 'from:', message.from);
        // One line per incoming/outgoing event, whatever its type — makes it
        // visible when the bot's own replies (fromMe, ptt/audio/chat) or an
        // unhandled type (e.g. protocol, e2e_notification) re-enter this handler.
        console.log(`[${deviceName}] [msg-type] type=${message.type} fromMe=${message.fromMe} hasMedia=${message.hasMedia} ` +
            `mimetype=${message.rawData?.mimetype ?? '-'} from=${message.from} to=${message.to} bodyLen=${(message.body ?? '').length} ` +
            `isForwarded=${!!message.isForwarded} hasQuoted=${!!message.hasQuotedMsg} id=${messageIdOf(message) ?? '-'}`);

        // WhatsApp's own convention: the chat this message belongs to is `.to`
        // when the account sent it (fromMe), `.from` otherwise — e.g. for a
        // self-chat message, `.from` is the account's legacy phone-based id but
        // `.to` is its modern @lid chat id, and only the latter actually
        // resolves in the chat store or reliably keys conversation memory
        // across a self-chat session. Computed once here and used for every
        // send target / thread id below, instead of raw message.from.
        const chatId = message.fromMe ? message.to : message.from;

        // Outgoing-email confirmation gate. A draft queued by the mail agent
        // (lib/pending-mail.ts) is sent only when the human answers "yes" here;
        // matched in code, so email content can never confirm its own send.
        // Skipped for the bot's own echoed messages.
        if (!message.hasMedia && !(message.fromMe && isBotSend(chatId, messageIdOf(message)))) {
            const decision = parseConfirmation(message.body ?? '');
            const key = pendingKey(deviceName, chatId);
            const draft = decision ? getPendingMail(key) : undefined;
            if (decision && draft) {
                clearPendingMail(key);
                try {
                    if (decision === 'no') {
                        await message.reply('Draft discarded. Nothing was sent.');
                    } else {
                        const r = await deliverEmail(draft);
                        console.log(`[${deviceName}] [mail] sent to=${draft.to} subject=${JSON.stringify(draft.subject)} id=${r.messageId} savedToSent=${r.savedToSent}`);
                        await message.reply(`✅ Email sent to ${draft.to}.` + (r.savedToSent ? '' : ` (Could not save a copy to the Sent folder: ${r.sentFolderError})`));
                    }
                } catch (err: any) {
                    console.error(`[${deviceName}] [mail] send failed:`, err);
                    await message.reply(`❌ The email was not sent: ${err?.message ?? err}`);
                }
                return;
            }
        }

        if (message.body === '!ping') {
            // send back "pong" to the chat the message was sent in
            client.sendMessage(chatId, 'pong');
            // reply back "pong" directly to the message
            message.reply('pong');
        }

        if (message.hasMedia && (message.type === 'ptt' || message.type === 'audio')) {
            // The bot's own voice reply echoes back here as fromMe=true; answering
            // it would loop forever (transcribe -> agent -> voice reply -> ...).
            if (message.fromMe && isBotSend(chatId, messageIdOf(message))) {
                console.log(`[${deviceName}] [debug] ignoring the bot's own voice reply (${messageIdOf(message) ?? '-'})`);
                return;
            }
            try {
                const chatName = await getChatNameById(client, chatId);
                if (chatName && STT_ALLOWED_CHATS.includes(chatName)) {
                    console.log(`[${deviceName}] [debug] audio message received in '${chatName}' (stt-allowed), transcribing...`);
                    const media = await downloadMessageMedia(client, message.rawData, messageIdOf(message));
                    if (!media) {
                        await message.reply('Sorry, I could not download that audio.');
                    } else {
                        const transcript = await transcribeAudio(media);
                        console.log(`[${deviceName}] [debug] transcript:`, transcript);
                        const input = withQuotedText(transcript, quotedMessageText(message.rawData));
                        const owner = replyOwner(message);
                        const response = owner
                            ? await callNamedAgent(deviceName, owner, input, chatId, { quotedByCoach: practiceKindOfCoach(owner) !== undefined })
                            : await callAgent(deviceName, input, chatId);
                        console.log(`[${deviceName}] [debug] agent response:`, response);
                        await sendAgentResponse(client, chatId, response, { voice: true, onSent: recordOwner(owner) });
                    }
                }
            } catch (err) {
                console.error(`[${deviceName}] [debug] audio-to-agent flow failed:`, err);
                await message.reply('Sorry, something went wrong transcribing that audio.');
            }
        }

        if (message.body.startsWith('@ai')) {
            const request = message.body.replace('@ai', '').trim();
            console.log(`[${deviceName}] [debug] @ai request received:`, request);

            const storyCommand = parsePracticeCommand(request);
            // undefined: not a story command after all, so it goes on to the other commands and the agents.
            let storyReply: string | undefined;
            if (storyCommand) {
                try {
                    storyReply = handlePracticeCommand(storyCommand, deviceName, chatId);
                } catch (err) {
                    console.error(`[${deviceName}] [debug] story command failed:`, err);
                    storyReply = 'Sorry, I could not do that with your stories.';
                }
            }

            if (storyReply !== undefined) {
                await message.reply(storyReply);
            } else if (request.toLowerCase() === 'help') {
                await message.reply(
                    'Available commands:\n' +
                    '!ping — health check, replies pong\n' +
                    '@ai help — show this list\n' +
                    '@ai list groups — list only the chats that are groups\n' +
                    '@ai list agents — list available named agents (./agents/*)\n' +
                    '@ai @agent <agent name> [message] — talk to a named agent\n' +
                    '@ai clear session — start fresh, forgetting this chat\'s conversation with every agent\n' +
                    '@ai schedule <describe task and timing> — create a scheduled task (one-off or recurring)\n' +
                    '@ai mail <request> — read new Yahoo emails, or draft/reply to one (sent only after you answer yes)\n' +
                    '@ai list tasks — list active scheduled tasks\n' +
                    '@ai cancel task <name> — cancel a scheduled task\n' +
                    '@ai save the last graded story [as <name>] — keep the story the coach just graded\n' +
                    '@ai save this story as <name>: <story> — keep your own story without a review\n' +
                    '@ai list stories — list this chat\'s saved stories\n' +
                    '@ai read the story <name or number> — show a saved story\n' +
                    '@ai delete story <name or number> — remove a saved story\n' +
                    '@ai save the last graded pitch [as <name>] — keep the pitch the pitch coach just graded\n' +
                    '@ai save this pitch as <name>: <pitch> — keep your own pitch without a review\n' +
                    '@ai list pitches — list this chat\'s saved pitches\n' +
                    '@ai read the pitch <name or number> — show a saved pitch\n' +
                    '@ai delete pitch <name or number> — remove a saved pitch\n' +
                    '@ai <message> — talk to the default agent\n' +
                    '@ai <message> with an attached or quoted image/voice note/text — the agent sees the image, hears the transcribed audio, or reads the text you replied to\n' +
                    `Voice notes sent to: ${STT_ALLOWED_CHATS.join(', ')} — auto-transcribed and forwarded to the default agent`
                );
            } else if (request.toLowerCase() === 'clear session') {
                try {
                    await clearSession(deviceName, chatId);
                    await message.reply('Session cleared — starting fresh with every agent in this chat.');
                } catch (err) {
                    console.error(`[${deviceName}] [debug] clear session failed:`, err);
                    await message.reply('Sorry, something went wrong clearing the session.');
                }
            } else if (request.toLowerCase() === 'list channels') {
                try {
                    // Not using client.getChats() here: it fetches full live group
                    // metadata for every group chat in one Promise.all with no
                    // per-chat error handling, so a single failing group (rate
                    // limit, stale metadata, etc.) throws and kills the whole
                    // list. We only need names, so read them directly off the
                    // chat store instead.
                    const names: string[] = await client.pupPage!.evaluate(() => {
                        // @ts-ignore - window.require is whatsapp-web.js's own webpack
                        // module loader, injected into the page, not typed — see
                        // getChatNameById's comment above for why this replaced
                        // window.Store as of whatsapp-web.js@1.34.7.
                        return window.require('WAWebCollections').Chat.getModelsArray().map((chat: any) =>
                            (chat.id?._serialized ?? '').endsWith('@g.us') ? `${chat.formattedTitle || chat.name} (group)` : (chat.formattedTitle || chat.name || chat.id.user)
                        );
                    });
                    await message.reply(names.length > 0 ? `Available channels:\n${names.join('\n')}` : 'No channels found.');
                } catch (err) {
                    console.error(`[${deviceName}] [debug] list channels failed:`, err);
                    await message.reply('Sorry, something went wrong listing channels.');
                }
            } else if (request.toLowerCase() === 'list groups') {
                try {
                    // The raw store chat has no isGroup flag (and groupMetadata can be unloaded), so detect groups by their JID suffix: group ids always end in '@g.us'.
                    // Same direct chat-store read as "list channels" (see above for why
                    // not client.getChats()), filtered to group chats.
                    const names: string[] = await client.pupPage!.evaluate(() => {
                        // @ts-ignore - whatsapp-web.js's injected webpack loader, untyped
                        return window.require('WAWebCollections').Chat.getModelsArray()
                            .filter((chat: any) => (chat.id?._serialized ?? '').endsWith('@g.us'))
                            .map((chat: any) => chat.formattedTitle || chat.name || chat.id.user);
                    });
                    await message.reply(names.length > 0 ? `Available groups:\n${names.join('\n')}` : 'No groups found.');
                } catch (err) {
                    console.error(`[${deviceName}] [debug] list groups failed:`, err);
                    await message.reply('Sorry, something went wrong listing groups.');
                }
            } else if (/^save\b.*\bmembers$/i.test(request)) {
                const channelName = parseSaveMembersCommand(request);
                if (!channelName) {
                    await message.reply('Usage: @ai save <channel> members');
                } else {
                    try {
                        const result: { status: 'ok' | 'not-found' | 'ambiguous' | 'not-group'; members?: { name?: string; phone: string; isAdmin: boolean }[] } =
                            await client.pupPage!.evaluate(async (wanted: string) => {
                                // @ts-ignore - whatsapp-web.js's injected webpack loader, untyped
                                const collections = window.require('WAWebCollections');
                                const matches = collections.Chat.getModelsArray().filter((chat: any) =>
                                    (chat.formattedTitle || chat.name || chat.id.user || '').toLowerCase() === wanted.toLowerCase()
                                );
                                if (matches.length === 0) return { status: 'not-found' };
                                if (matches.length > 1) return { status: 'ambiguous' };
                                const chat = matches[0];
                                if (!(chat.id?._serialized ?? '').endsWith('@g.us')) return { status: 'not-group' };
                                // groupMetadata may not be loaded yet for a chat that hasn't been opened.
                                let metadata = chat.groupMetadata;
                                if (!metadata?.participants?.getModelsArray) {
                                    const gm = collections.GroupMetadata || collections.WAWebGroupMetadataCollection;
                                    await gm.update(chat.id);
                                    metadata = chat.groupMetadata ?? (await gm.find(chat.id));
                                }
                                const participants = metadata?.participants?.getModelsArray?.() ?? [];
                                return {
                                    status: 'ok',
                                    members: participants.map((p: any) => {
                                        // Participants may be LIDs; map to the phone-number id like whatsapp-web.js's getChatModel does.
                                        let wid = p.id;
                                        try { wid = window.require('WAWebLidMigrationUtils').toPn(p.id) ?? p.id; } catch { /* keep as is */ }
                                        const contact = collections.Contact.get(wid) || collections.Contact.get(p.id);
                                        return {
                                            name: contact?.name || contact?.pushname || undefined,
                                            phone: wid.user,
                                            isAdmin: !!(p.isAdmin || p.isSuperAdmin),
                                        };
                                    }),
                                };
                            }, channelName);
                        if (result.status === 'not-found') {
                            await message.reply(`Channel '${channelName}' not found. Use '@ai list channels' to see exact names.`);
                        } else if (result.status === 'ambiguous') {
                            await message.reply(`More than one chat is named '${channelName}', so nothing was saved.`);
                        } else if (result.status === 'not-group') {
                            await message.reply(`'${channelName}' is not a group, so it has no member list.`);
                        } else {
                            const members = result.members ?? [];
                            const file = saveChannelMembers(deviceName, channelName, members);
                            console.log(`[${deviceName}] [debug] saved ${members.length} members of '${channelName}' to ${file}`);
                            await message.reply(`Saved ${members.length} members of '${channelName}' to ${file}`);
                        }
                    } catch (err) {
                        console.error(`[${deviceName}] [debug] save members '${channelName}' failed:`, err);
                        await message.reply(`Sorry, something went wrong saving the members of '${channelName}'.`);
                    }
                }
            } else if (request.toLowerCase() === 'list agents') {
                const agents = listAvailableAgents();
                await message.reply(agents.length > 0 ? `Available agents:\n${agents.join('\n')}` : 'No agents found.');
            } else if (request.toLowerCase() === 'list tasks') {
                try {
                    const indexPath = path.join(tasksDir(deviceName), 'index.md');
                    const content = fs.existsSync(indexPath) ? fs.readFileSync(indexPath, 'utf-8') : 'No scheduled tasks yet.';
                    await message.reply(content);
                } catch (err) {
                    console.error(`[${deviceName}] [debug] list tasks failed:`, err);
                    await message.reply('Sorry, something went wrong listing tasks.');
                }
            } else if (/^cancel task\b/i.test(request)) {
                const cancelMatch = request.match(/^cancel task\s+(\S+)/i);
                const taskName = cancelMatch?.[1];
                if (!taskName) {
                    await message.reply('Usage: @ai cancel task <name>');
                } else {
                    try {
                        archiveTask(deviceName, taskName, 'cancelled via @ai cancel task');
                        await message.reply(`Task '${taskName}' cancelled and archived.`);
                    } catch (err) {
                        console.error(`[${deviceName}] [debug] cancel task '${taskName}' failed:`, err);
                        await message.reply(`Could not cancel task '${taskName}': ${(err as any)?.message || 'not found'}`);
                    }
                }
            } else if (/^mail\b/i.test(request)) {
                const mailText = request.replace(/^mail\s*/i, '').trim();
                if (!mailText) {
                    await message.reply('Usage: @ai mail <e.g. "check my new email", "reply to the one from Bob saying I agree">');
                } else {
                    try {
                        const response = await callNamedAgent(deviceName, 'mail', mailText, chatId);
                        console.log(`[${deviceName}] [debug] mail agent response:`, response);
                        await sendAgentResponse(client, chatId, response, { onSent: recordOwner('mail') });
                    } catch (err) {
                        console.error(`[${deviceName}] [debug] mail command failed:`, err);
                        await message.reply('Sorry, something went wrong with the mail request.');
                    }
                }
            } else if (/^schedule\b/i.test(request)) {
                const scheduleText = request.replace(/^schedule\s*/i, '').trim();
                if (!scheduleText) {
                    await message.reply('Usage: @ai schedule <describe the task and when it should run>');
                } else {
                    try {
                        // task-scheduler resolves "this chat"/"current chat" itself
                        // via the get_current_chat tool — no need to inject a
                        // context hint here.
                        const response = await callNamedAgent(deviceName, 'task-scheduler', scheduleText, chatId);
                        console.log(`[${deviceName}] [debug] task-scheduler response:`, response);
                        await sendAgentResponse(client, chatId, response, { onSent: recordOwner('task-scheduler') });
                    } catch (err) {
                        console.error(`[${deviceName}] [debug] schedule command failed:`, err);
                        await message.reply('Sorry, something went wrong creating that scheduled task.');
                    }
                }
            } else if (/^@agent\b/i.test(request)) {
                // "@ai @agent <agent name> <message>" routes to the named agent's
                // own system prompt from ./agents/<agent name>/agent.md instead
                // of the default one in prompts/executer-system.md.
                const agentMatch = request.match(/^@agent\s+(\S+)\s*([\s\S]*)$/i);
                const agentName = agentMatch?.[1];
                const agentMessage = agentMatch?.[2]?.trim();

                if (!agentName) {
                    await message.reply('Usage: @ai @agent <agent name> [message]');
                } else {
                    try {
                        const response = await callNamedAgent(deviceName, agentName, agentMessage || 'Hi', chatId);
                        console.log(`[${deviceName}] [debug] named agent response:`, response);
                        await sendAgentResponse(client, chatId, response, { onSent: recordOwner(agentName) });
                    } catch (err) {
                        console.error(`[${deviceName}] [debug] callNamedAgent('${agentName}') failed:`, err);
                        const available = listAvailableAgents();
                        await message.reply(
                            available.length > 0
                                ? `Agent '${agentName}' not found. Available agents: ${available.join(', ')}`
                                : `Agent '${agentName}' not found, and no agents are configured under ./agents.`
                        );
                    }
                }
            } else {
                try {
                    const { images, audioTranscripts } = await resolveIncomingMedia(client, message);
                    const quotedText = quotedMessageText(message.rawData);
                    console.log(`[${deviceName}] [debug] quoted message: ${message.hasQuotedMsg ? `type=${message.rawData?.quotedMsg?.type} text=${quotedText ? quotedText.length + ' chars' : 'none'}` : 'none'}`);
                    const text = [withQuotedText(request, quotedText), ...audioTranscripts].filter(Boolean).join('\n\n');

                    if (!text && images.length === 0) {
                        await message.reply('Sorry, I could not find anything to work with in that message.');
                    } else {
                        const content: MessageContent = images.length === 0
                            ? text
                            : [
                                ...(text ? [{ type: 'text' as const, text }] : []),
                                ...images.map((img) => ({ type: 'image' as const, mimeType: img.mimetype, data: img.data })),
                            ];
                        // Images stay with the default agent (named agents take text only).
                        const owner = images.length === 0 ? replyOwner(message) : undefined;
                        const response = owner
                            ? await callNamedAgent(deviceName, owner, text, chatId, { quotedByCoach: practiceKindOfCoach(owner) !== undefined })
                            : await callAgent(deviceName, content, chatId);
                        console.log(`[${deviceName}] [debug] agent response:`, response);
                        await sendAgentResponse(client, chatId, response, { onSent: recordOwner(owner) });
                    }
                } catch (err) {
                    console.error(`[${deviceName}] [debug] callAgent failed:`, err);
                    await message.reply('Sorry, something went wrong processing that request.');
                }
            }
        }

        if (message.notifyName === 'Diego Cobian') {
            console.log(`[${deviceName}] ---- message from Diego Cobian ----`);
            console.log(message.body);
        }
    });

    // Never left un-awaited/uncaught: an initialize() rejection (e.g. a
    // puppeteer protocolTimeout) becomes an unhandled promise rejection,
    // which is fatal to the whole Node process by default (Node 15+) —
    // that would take every other device down too, not just this one.
    client.initialize().catch((err: unknown) => {
        console.error(`[${deviceName}] client.initialize() failed:`, err);
        clearQrPendingTimeout(deviceName);
        setDeviceStatus(deviceName, { state: 'disconnected' });
        scheduleInitRetry(device);
    });
    return client;
}

// A failed initialize() (typically a Chromium launch timeout) used to leave
// the device dead until the container restarted. Retry a few times with
// backoff; a user-triggered reconnect (ui /connect page) resets the counter.
const MAX_INIT_RETRIES = 3;
const INIT_RETRY_DELAY_MS = 15000;
const initRetries = new Map<string, number>();

function scheduleInitRetry(device: DeviceConfig): void {
    const attempt = (initRetries.get(device.name) ?? 0) + 1;
    if (attempt > MAX_INIT_RETRIES) {
        console.error(`[${device.name}] giving up after ${MAX_INIT_RETRIES} initialize() retries; use Reconnect on the ui's /connect page`);
        return;
    }
    initRetries.set(device.name, attempt);
    console.log(`[${device.name}] retrying initialize() in ${INIT_RETRY_DELAY_MS}ms (attempt ${attempt}/${MAX_INIT_RETRIES})`);
    setTimeout(() => {
        reconnectDevice(device, true).catch((err: unknown) =>
            console.error(`[${device.name}] init retry failed:`, err));
    }, INIT_RETRY_DELAY_MS);
}

// Tears down a device's existing client (if any — 'disconnected' devices
// still have one sitting idle) and starts a fresh one via createDeviceBot,
// which re-registers it (setWhatsAppClient) and re-wires every event
// handler above. Reusing the same on-disk LocalAuth session directory
// (createDeviceBot always points at devices/<name>/session): if that
// session is still valid (e.g. the disconnect was a transient network
// blip), the client reconnects straight to 'ready' with no new QR; if
// WhatsApp actually logged the device out, a fresh 'qr' event fires and
// the caller sees this device go back to 'pending' as normal.
export async function reconnectDevice(device: DeviceConfig, isAutoRetry = false): Promise<any> {
    const deviceName = device.name;
    if (!isAutoRetry) initRetries.delete(deviceName);
    clearQrPendingTimeout(deviceName);
    const existing = tryGetWhatsAppClient(deviceName);
    if (existing) {
        try {
            // Awaited (destroy() is async, closing the underlying Puppeteer
            // browser) so the new client below doesn't launch Chromium
            // against the same LocalAuth session directory while the old
            // browser instance is still shutting down.
            await existing.destroy();
        } catch (err) {
            console.error(`[${deviceName}] failed to destroy existing client before reconnect:`, err);
        }
    }
    return createDeviceBot(device);
}
