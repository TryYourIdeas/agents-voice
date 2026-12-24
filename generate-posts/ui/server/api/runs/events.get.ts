export default defineEventHandler((event) => {
  const stream = createEventStream(event)
  const snapshot = getCurrentRun()
  if (snapshot) void stream.push({ event: 'snapshot', data: JSON.stringify(snapshot) })
  const onLine = (line: string) => void stream.push({ event: 'line', data: line })
  const onEnd = (run: unknown) => void stream.push({ event: 'end', data: JSON.stringify(run) })
  runEvents.on('line', onLine)
  runEvents.on('end', onEnd)
  stream.onClosed(() => {
    runEvents.off('line', onLine)
    runEvents.off('end', onEnd)
  })
  return stream.send()
})
