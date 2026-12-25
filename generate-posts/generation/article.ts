import { buildUniqueSlug } from './social-post.ts';
import { askForTitle, humanize, improvePrompt, type Chats } from './writing.ts';

const WRITE_SYSTEM =
  'You are a skilled content writer. Write the complete post described by the brief below. ' +
  'Use the fetch_url tool if the brief references a URL or needs current information from the web. ' +
  'Respond with only the post text, ready to publish.';

const METADATA_SYSTEM =
  'You write metadata for a news article. Given the article body below, respond with ONLY a JSON object ' +
  '(no markdown fences, no commentary) with exactly these keys: "title" (a concise, compelling headline, ' +
  'under 100 characters, no surrounding quotes) and "description" (a one-sentence summary, under 200 ' +
  'characters). Do not invent facts that are not present in the article.';

export interface Article { text: string; title: string; slug: string; description?: string }

export async function writeArticle(chats: Chats, brief: string, onText?: (text: string) => void): Promise<Article> {
  console.log('Improving prompt...');
  const improved = await improvePrompt(chats.plain, brief, 'post');

  console.log('Writing post...');
  const draft = await chats.tools(WRITE_SYSTEM, improved);

  console.log('Humanizing post...');
  const text = await humanize(chats.plain, draft);
  onText?.(text);

  console.log('Building article metadata...');
  const { title, description } = await askForTitle(chats.plain, METADATA_SYSTEM, text, 'Article');
  return { text, title, description, slug: buildUniqueSlug(title) };
}
