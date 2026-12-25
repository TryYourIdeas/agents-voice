import { askForTitle, humanize, improvePrompt, type Chats } from './writing.ts';

const WRITE_SYSTEM =
  'You are a skilled writer of short, practical tips for an audience learning to work with AI tools. ' +
  'Write ONE concrete, actionable tip described by the brief below: a few sentences, at most one short ' +
  'paragraph — not a full article. Use the fetch_url tool if the brief references a URL or needs current ' +
  'information from the web. Respond with only the tip text, ready to publish — no title, no headers, ' +
  'no bullet list of multiple tips.';

const TITLE_SYSTEM =
  'You write a title for a short tip. Given the tip text below, respond with ONLY a JSON object ' +
  '(no markdown fences, no commentary) with exactly this key: "title" (a concise, compelling title, ' +
  'under 100 characters, no surrounding quotes). Do not invent facts that are not present in the tip.';

export async function writeTip(chats: Chats, brief: string, onText?: (text: string) => void) {
  console.log('Improving prompt...');
  const improved = await improvePrompt(chats.plain, brief, 'tip');

  console.log('Writing tip...');
  const draft = await chats.tools(WRITE_SYSTEM, improved);

  console.log('Humanizing tip...');
  const text = await humanize(chats.plain, draft);
  onText?.(text);

  console.log('Building tip metadata...');
  const { title } = await askForTitle(chats.plain, TITLE_SYSTEM, text, 'Tip');
  return { text, title };
}
