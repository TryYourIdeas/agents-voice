import type { ChatFn, Validation } from './types.ts';

const ATTEMPTS = 3;

export function parseJsonReply(reply: string): unknown {
  const fenced = reply.match(/```[a-zA-Z]*\n([\s\S]*?)```/);
  try {
    return JSON.parse((fenced ? fenced[1] : reply).trim());
  } catch (err) {
    throw new Error(`Reply is not valid JSON: ${(err as Error).message}`);
  }
}

export async function generateValidated<T>(opts: {
  step: string;
  chat: ChatFn;
  system: string;
  user: string;
  validate: (value: unknown) => Validation<T>;
}): Promise<T> {
  let user = opts.user;
  let errors: string[] = [];
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const reply = await opts.chat(opts.system, user);
    try {
      const result = opts.validate(parseJsonReply(reply));
      if (result.errors.length === 0 && result.value !== undefined) return result.value;
      errors = result.errors;
    } catch (err) {
      errors = [(err as Error).message];
    }
    console.log(`  [${opts.step}] attempt ${attempt}/${ATTEMPTS} rejected: ${errors.join('; ')}`);
    user = `${opts.user}\n\nYour previous reply was rejected:\n${reply}\n\nFix every one of these errors and reply with the corrected JSON only:\n- ${errors.join('\n- ')}`;
  }
  throw new Error(`The ${opts.step} step failed after ${ATTEMPTS} attempts: ${errors.join('; ')}`);
}

export function renderTemplate(template: string, vars: Record<string, string>): string {
  const used = new Set<string>();
  const result = template.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => {
    if (!(name in vars)) throw new Error(`Unresolved placeholder {{${name}}}`);
    used.add(name);
    return vars[name];
  });
  const unused = Object.keys(vars).filter((name) => !used.has(name));
  if (unused.length) throw new Error(`Template has no placeholder for: ${unused.join(', ')}`);
  return result;
}
