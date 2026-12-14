// The agent log lives in the shared package so that ai-extension/server writes
// the same database (see lib/langchain-agent-kit/src/agent-logs.ts).
export {
    DEFAULT_MAX_CHARS, logsEnabled, logsDbPath, reasoningModelName, openLogsDb, resetLogsDb, cap, capJson,
    contentToText, currentTurnId, isScheduledRun, loggedTurn, logEvent,
} from "langchain-agent-kit";
export type { TurnMeta, EventInput } from "langchain-agent-kit";
