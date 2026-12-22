# wwebjs-bot

A WhatsApp bot (`whatsapp-web.js`) that forwards `@ai`-prefixed messages to a LangChain agent backed by Anthropic's Messages API.

## Prerequisites

- Node v26. Node runs the TypeScript files directly, so there is no build step for the bot.
- [pnpm](https://pnpm.io/) `10.30.0`
- An API key for the Anthropic API, or a local Anthropic-compatible model server

## Run with Docker

Usually the bot runs in the WhatsApp stack: `./start.sh` in the repository root. Refer to
[the manual](../docs/user-guides/manual.md#12-start-the-whatsapp-stack).

## Run without Docker

1. Build the shared library and install the dependencies:

   ```sh
   (cd ../lib/langchain-agent-kit && npm install && npm run build)
   pnpm install
   ```

2. Copy `env.example` to `.env` and set `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL`. For the other variables, refer
   to [`config.md`](../docs/user-guides/config.md#whatsap-env-vars).
3. Start the bot with `node index.ts`. Do not use `pnpm start`, which runs `coordinator.ts` without the agent.

## Use

The bot has one folder for each device in `devices/<name>/`, with the session, the memory, the tasks and
`logs.txt`. To connect a device, use `/connect` in the web UI or scan the QR code in the terminal. These folders
contain private data.

For the chat commands, refer to [the manual](../docs/user-guides/manual.md#4-whatsapp-bot) or send `@ai help`.

## Tests

Run `pnpm test`.
