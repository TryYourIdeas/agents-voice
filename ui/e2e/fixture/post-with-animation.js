// Fake pipeline for e2e: mimics the animation script's queue handling and console markers
import fs from 'fs'
import path from 'path'
const pending = path.join(import.meta.dirname, 'prompts-animation', 'pending')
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
    for (const l of ['Improving prompt...', 'Writing post...', 'Writing video script...', 'Rendering animation...', '  [render] 30/30 frames', 'Adding voice...', 'Building social post...']) {
      console.log(l)
      await wait(150)
    }
    const out = path.join(import.meta.dirname, 'prompts-animation', 'output', f)
    fs.mkdirSync(out, { recursive: true })
    fs.writeFileSync(path.join(out, 'post.md'), 'hello')
    fs.writeFileSync(path.join(out, 'video-1.mp4'), '')
    fs.unlinkSync(path.join(dir, f))
  }
})()
