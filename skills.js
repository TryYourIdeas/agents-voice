const fs = require('fs');
const path = require('path');

const SKILLS_DIR = path.join(__dirname, 'skills');

function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    return { meta: {}, body: content };
  }

  const [, frontmatter, body] = match;
  const meta = {};
  const lines = frontmatter.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const keyMatch = line.match(/^([a-zA-Z_][\w-]*):\s*(.*)$/);
    if (!keyMatch) continue;

    const [, key, rest] = keyMatch;
    if (rest === '|' || rest === '>') {
      const blockLines = [];
      i++;
      while (i < lines.length && (lines[i].startsWith('  ') || lines[i].trim() === '')) {
        blockLines.push(lines[i].replace(/^ {2}/, ''));
        i++;
      }
      i--;
      meta[key] = blockLines.join(rest === '|' ? '\n' : ' ').trim();
    } else {
      meta[key] = rest.trim().replace(/^["']|["']$/g, '');
    }
  }

  return { meta, body: body.trim() };
}

function listSkills() {
  if (!fs.existsSync(SKILLS_DIR)) {
    return [];
  }

  const entries = fs.readdirSync(SKILLS_DIR, { withFileTypes: true });
  const skills = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const skillFile = path.join(SKILLS_DIR, entry.name, 'SKILL.md');
    if (!fs.existsSync(skillFile)) continue;

    const content = fs.readFileSync(skillFile, 'utf8');
    const { meta } = parseFrontmatter(content);
    skills.push({
      name: meta.name || entry.name,
      description: meta.description || '',
    });
  }

  return skills;
}

function readSkill(name) {
  const skillFile = path.join(SKILLS_DIR, name, 'SKILL.md');
  if (!fs.existsSync(skillFile)) {
    throw new Error(`Skill not found: ${name}`);
  }

  const content = fs.readFileSync(skillFile, 'utf8');
  const { meta, body } = parseFrontmatter(content);
  return { name: meta.name || name, description: meta.description || '', instructions: body };
}

module.exports = { listSkills, readSkill };
