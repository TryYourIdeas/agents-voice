import express, { type Express, type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import { z } from "zod";
import { formatContext, type PageContext } from "./context.ts";
import { addToKnowledge, analyzeForm, draftField, draftFieldSchema, fieldSchema, type AskModel, type FieldDraft, type Question } from "./forms.ts";
import { BotError, callAgent, confirmPost, discardPost, getPostState, jobAnnouncer, logExchange, recordExchange } from "./whatsap.ts";
import { createKnowledgeBase, type KnowledgeBase } from "./knowledge.ts";
import { askModel, askRecipeModel } from "./model.ts";
import type { Announcer } from "./job-check.ts";
import { mountJobRoutes } from "./job-routes.ts";
import { openJobStore, type JobStore } from "./job-store.ts";

const contextSchema = z
    .object({
        type: z.enum(["selection", "page"]),
        text: z.string(),
        url: z.string(),
    })
    .optional();

const chatRequestSchema = z.object({
    message: z.string().min(1),
    threadId: z.string().min(1),
    context: contextSchema,
});

const formRequestSchema = z.object({
    url: z.string(),
    title: z.string(),
    html: z.string(),
    fields: z.array(fieldSchema).min(1),
    threadId: z.string().optional(),
});

const draftRequestSchema = formRequestSchema.extend({
    selectedId: z.string().min(1),
    fields: z.array(draftFieldSchema).min(1),
    context: contextSchema,
    previousDraft: z.string().optional(),
    instructions: z.array(z.string().min(1)).optional(),
});

/** What the log shows as the answer to "Fill form". */
const summarise = (questions: Question[]) =>
    questions.map((q) => `${q.question} → ${q.answer?.join(", ") ?? "(no answer found)"}`).join("\n") ||
    "No form questions found.";

const knowledgeRequestSchema = z.object({ text: z.string().trim().min(1), threadId: z.string().optional() });

const chatLogRequestSchema = z.object({
    threadId: z.string().min(1),
    userMessage: z.string().min(1),
    reply: z.string(),
});

const postStateSchema = z.object({ threadId: z.string().min(1) });
const postConfirmSchema = postStateSchema.extend({ proposalId: z.string().min(1), publish: z.boolean().optional() });
const postDiscardSchema = postStateSchema.extend({ proposalId: z.string().min(1) });

export interface AppConfig {
    extensionId: string;
    maxContextChars: number;
    /** Page HTML beyond this many characters is not sent to the model. */
    maxFormHtmlChars?: number;
    knowledge?: KnowledgeBase;
    ask?: AskModel;
    jobs?: { store: JobStore; announcer: Announcer };
}

// llama-server returns 503 while it's still loading the model into memory
// (see docker-compose-whatsap.yml's ai-extension-server depends_on note) —
// surfaced by the Anthropic SDK as a 503 InternalServerError, sometimes
// wrapped in a LangChain MiddlewareError as `.cause`. Give the user an
// actionable message instead of the generic fallback in that case.
function describeAgentError(error: unknown, fallback = "Agent call failed"): string {
    const status = (error as { status?: number; cause?: { status?: number } })?.status
        ?? (error as { cause?: { status?: number } })?.cause?.status;
    for (let cause: any = error; cause; cause = cause.cause) {
        if (cause.code === "ECONNREFUSED" && !(error instanceof BotError)) {
            return "The model server does not answer. Make sure that it runs.";
        }
    }
    if (status === 503) {
        return "The model server is still starting up — wait a few seconds and try again.";
    }
    return error instanceof BotError && !status ? error.message : fallback;
}

export function createApp({
    extensionId,
    maxContextChars,
    maxFormHtmlChars = 60000,
    knowledge = createKnowledgeBase(process.env.KNOWLEDGE_DIR || "./knowledge"),
    ask: givenAsk,
    jobs = { store: openJobStore(process.env.JOBS_DB || "./data/jobs.db"), announcer: jobAnnouncer },
}: AppConfig): Express {
    const ask = givenAsk ?? askModel;
    const app = express();
    // A page's HTML is far bigger than a chat message, and a whole job list bigger still.
    app.use("/api/jobs", express.json({ limit: "5mb" }));
    app.use(express.json({ limit: "2mb" }));
    const allowedOrigin = `chrome-extension://${extensionId}`;
    app.use(
        cors({
            origin: (origin, callback) => {
                if (!origin || origin === allowedOrigin) {
                    callback(null, true);
                    return;
                }
                callback(new Error("Not allowed by CORS"));
            },
        })
    );

    app.get("/health", (_req, res) => {
        res.json({ status: "ok" });
    });

    app.post("/api/chat", async (req, res) => {
        const parsed = chatRequestSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: parsed.error.message });
            return;
        }

        const { message, threadId, context } = parsed.data;
        const formatted = formatContext(context as PageContext | undefined, maxContextChars);
        const fullMessage = formatted ? `${formatted}\n\n${message}` : message;
        // The log lists turns by their first characters, so what the user typed goes first.
        const logged = formatted ? `${message}\n\n${formatted}` : message;

        try {
            const reply = await callAgent(fullMessage, threadId, logged);
            res.json({ reply });
        } catch (error) {
            console.error("[ai-extension] agent call failed:", error);
            res.status(500).json({ error: describeAgentError(error) });
        }
    });

    app.post("/api/forms/analyze", async (req, res) => {
        const parsed = formRequestSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: parsed.error.message });
            return;
        }

        const truncated = parsed.data.html.length > maxFormHtmlChars;
        const page = { ...parsed.data, html: parsed.data.html.slice(0, maxFormHtmlChars) };
        try {
            let questions: Question[] = [];
            await logExchange(page.threadId, `Fill form: ${page.title} (${page.url})`, async () => {
                questions = await analyzeForm(ask, knowledge, page);
                return summarise(questions);
            });
            res.json({ questions, truncated });
        } catch (error) {
            console.error(`[ai-extension] form analysis failed for ${page.url}:`, error);
            res.status(500).json({ error: describeAgentError(error, "Could not read the form") });
        }
    });

    app.post("/api/forms/draft", async (req, res) => {
        const parsed = draftRequestSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: parsed.error.message });
            return;
        }
        const { threadId, context, ...request } = parsed.data;
        const page = {
            ...request,
            html: request.html.slice(0, maxFormHtmlChars),
            context: formatContext(context as PageContext | undefined, maxContextChars),
        };
        const asked = [`Help with a field: ${page.title} (${page.url})`, request.instructions?.at(-1)];
        try {
            let result: FieldDraft | undefined;
            await logExchange(threadId, asked.filter(Boolean).join("\n"), async () => {
                result = await draftField(ask, knowledge, page);
                return `${result.question} → ${result.draft?.join(", ") ?? "(no draft)"}`;
            });
            res.json(result);
        } catch (error) {
            console.error(`[ai-extension] field draft failed for ${page.url}:`, error);
            res.status(500).json({ error: describeAgentError(error, "Could not write a draft") });
        }
    });

    app.post("/api/knowledge", async (req, res) => {
        const parsed = knowledgeRequestSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: parsed.error.message });
            return;
        }
        try {
            const { text, threadId } = parsed.data;
            let saved = { path: "", description: "" };
            await logExchange(threadId, `Add to database:\n${text}`, async () => {
                saved = await addToKnowledge(ask, knowledge, text);
                return `Saved as ${saved.path}`;
            });
            res.json(saved);
        } catch (error) {
            console.error("[ai-extension] saving to the database failed:", error);
            res.status(500).json({ error: "Could not save to the database" });
        }
    });

    // Exchanges the panel handles itself (confirming or skipping a form answer).
    app.post("/api/chat/log", async (req, res) => {
        const parsed = chatLogRequestSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: parsed.error.message });
            return;
        }
        const { threadId, userMessage, reply } = parsed.data;
        await recordExchange(threadId, userMessage, reply);
        res.status(204).end();
    });

    // A post the agent proposed (post-writer) starts only when the user presses Confirm in the panel; these routes
    // carry that click to the bot, which matches it against the pending proposal.
    const postRoute = <T extends z.ZodType>(path: string, schema: T, run: (body: z.infer<T>) => Promise<unknown>, failure: string) =>
        app.post(path, async (req, res) => {
            const parsed = schema.safeParse(req.body);
            if (!parsed.success) {
                res.status(400).json({ error: parsed.error.message });
                return;
            }
            try {
                const result = await run(parsed.data);
                if (result === undefined) res.status(204).end();
                else res.json(result);
            } catch (error) {
                console.error(`[ai-extension] ${path} failed:`, error);
                // The bot's own message says what to do (expired proposal, another post running), so keep it.
                const status = error instanceof BotError && error.status && error.status < 500 ? error.status : 500;
                res.status(status).json({ error: status < 500 && error instanceof BotError ? error.message : failure });
            }
        });
    postRoute("/api/post/state", postStateSchema, ({ threadId }) => getPostState(threadId), "Could not read the post state");
    postRoute("/api/post/confirm", postConfirmSchema, ({ threadId, proposalId, publish }) => confirmPost(threadId, proposalId, publish), "Could not start the post");
    postRoute("/api/post/discard", postDiscardSchema, ({ threadId, proposalId }) => discardPost(threadId, proposalId), "Could not cancel the post");

    mountJobRoutes(app, {
        ...jobs,
        ask: givenAsk ?? askRecipeModel,
        maxHtmlChars: maxFormHtmlChars,
        describeError: (error) => describeAgentError(error, "Could not read the job list"),
    });

    app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
        if (err.message === "Not allowed by CORS") {
            res.status(403).json({ error: "Forbidden" });
            return;
        }
        res.status(500).json({ error: "Internal error" });
    });

    return app;
}
