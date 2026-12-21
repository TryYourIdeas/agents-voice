export default defineEventHandler(async (event) => withProgress(await handleStartRun(event)))
