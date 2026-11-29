// Fake pipeline for e2e: mimics the real script's queue handling and console markers
import fs from 'fs'
import path from 'path'
const pending = path.join(import.meta.dirname, 'prompts-video', 'pending')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
;(async () => {
  const inProg = pending.replace(/pending$/, 'in-progress')
  fs.mkdirSync(inProg, { recursive: true })
  const queue = [
    ...fs.readdirSync(inProg).map((f) => [inProg, f]),
    ...fs.readdirSync(pending).map((f) => [pending, f]),
  ]
  for (const [dir, f] of queue) {
    console.log('\n=== Processing ' + f + ' ===')
    for (const l of ['Improving prompt...', process.argv.includes('--image-only') ? '' : 'Writing post...', 'Selecting image prompt style...', 'Generating image...']) {
      if (l) console.log(l)
      await wait(300)
    }
    const out = path.join(import.meta.dirname, 'prompts-video', 'output', f)
    fs.mkdirSync(out, { recursive: true })
    fs.writeFileSync(path.join(out, 'post.md'), 'hello')
    fs.unlinkSync(path.join(dir, f))
  }
})()
