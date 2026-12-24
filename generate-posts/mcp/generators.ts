// What the tools call: the generation modules, wired to the real providers and settings.
import path from 'node:path';
import { generateAnimation } from '../generation/animation.ts';
import { writeArticle } from '../generation/article.ts';
import { generateImages, type ImageStyle } from '../generation/image.ts';
import { createChats } from '../generation/llm.ts';
import { publishArticleDraft, publishTipDraft, readPublishConfig } from '../generation/publish.ts';
import { writeSocialPost } from '../generation/social-post.ts';
import { writeTip } from '../generation/tip.ts';
import { generateClip } from '../generation/video.ts';

export interface Generators {
  article(brief: string): Promise<{ text: string; title: string; slug: string; description?: string }>;
  socialPost(article: string, link: string): Promise<string>;
  tip(brief: string): Promise<{ text: string; title: string }>;
  image(text: string, style: ImageStyle | undefined, dir: string): Promise<unknown>;
  video(text: string, duration: number | undefined, dir: string): Promise<unknown>;
  animation(article: string, dir: string): Promise<unknown>;
  publishArticle(article: { title: string; slug: string; text: string; description?: string; imagePath: string }): Promise<{ slug?: string }>;
  publishTip(tip: { title: string; text: string; imagePath: string }): Promise<{ id?: unknown }>;
}

const ARTICLE_TOOL_ROUNDS = 15;

export function createGenerators(env: Record<string, string>): Generators {
  // Built at the first use, so a missing setting fails that job and not the server.
  const chats = (rounds?: number) => createChats(env, rounds);
  return {
    article: async (brief) => writeArticle(chats(ARTICLE_TOOL_ROUNDS), brief),
    socialPost: async (article, link) => writeSocialPost(chats().plain, article, link),
    tip: async (brief) => writeTip(chats(), brief),
    image: async (text, style, dir) =>
      generateImages(chats().plain, { request: text, sourceText: text, outputDir: dir, style }),
    video: async (text, duration, dir) => generateClip(chats().plain, { sourceText: text, outputDir: dir, duration }),
    animation: async (article, dir) =>
      generateAnimation(chats().plain, { article, outputDir: dir, seed: path.basename(dir), env }),
    publishArticle: async (article) => (await publishArticleDraft(readPublishConfig(env), article)).article ?? {},
    publishTip: async (tip) => (await publishTipDraft(readPublishConfig(env), tip)).tip ?? {},
  };
}
