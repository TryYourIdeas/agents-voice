// Fake pipeline for e2e: mimics the real script's queue handling and console markers
const fs = require('fs'), path = require('path')
const pending = path.join(__dirname, 'prompts-video', 'pending')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
;(async () => {
  for (const f of fs.readdirSync(pending).filter((x) => !x.startsWith('.'))) {
    console.log('\n=== Processing ' + f + ' ===')
    for (const l of ['Improving prompt...', process.argv.includes('--image-only') ? '' : 'Writing post...', 'Selecting image prompt style...', 'Generating image...']) {
      if (l) console.log(l)
      await wait(300)
    }
    const out = path.join(__dirname, 'prompts-video', 'output', f)
    fs.mkdirSync(out, { recursive: true })
    fs.writeFileSync(path.join(out, 'post.md'), 'hello')
    fs.unlinkSync(path.join(pending, f))
  }
})()
