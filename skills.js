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

function loadSkills() {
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
    const { meta, body } = parseFrontmatter(content);
    skills.push({
      dir: entry.name,
      name: meta.name || entry.name,
      description: meta.description || '',
      role: meta.role || undefined,
      category: meta.category || undefined,
      instructions: body,
    });
  }

  return skills;
}

function listSkills() {
  return loadSkills().map(({ name, description }) => ({ name, description }));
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

function findSkillByRole(role) {
  const matches = loadSkills().filter((skill) => skill.role === role);

  if (matches.length === 0) {
    throw new Error(`No skill in ${SKILLS_DIR} declares role: ${role}`);
  }
  if (matches.length > 1) {
    const dirs = matches.map((skill) => skill.dir).join(', ');
    throw new Error(`Multiple skills declare role "${role}": ${dirs}`);
  }

  const [skill] = matches;
  return { name: skill.name, description: skill.description, instructions: skill.instructions };
}

function findSkillsByCategory(category) {
  const matches = loadSkills().filter((skill) => skill.category === category);

  if (matches.length === 0) {
    throw new Error(`No skill in ${SKILLS_DIR} declares category: ${category}`);
  }

  const roles = new Set();
  for (const skill of matches) {
    if (!skill.role) {
      throw new Error(`Skill "${skill.dir}" declares category "${category}" but no role`);
    }
    if (roles.has(skill.role)) {
      throw new Error(`Multiple skills in category "${category}" declare role "${skill.role}"`);
    }
    roles.add(skill.role);
  }

  return matches.map((skill) => ({
    role: skill.role,
    name: skill.name,
    description: skill.description,
    instructions: skill.instructions,
  }));
}

module.exports = { listSkills, readSkill, findSkillByRole, findSkillsByCategory };
