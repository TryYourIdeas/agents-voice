// GET /api/share — the messages of the outbox, from the whatsap bot.
export default defineEventHandler((event) => shareProxy(event, '/api/outbox'))
