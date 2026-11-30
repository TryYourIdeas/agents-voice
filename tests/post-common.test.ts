import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as common from '../post-common.js';

const read = (name: string) => fs.readFileSync(path.join(import.meta.dirname, '..', name), 'utf8');
const source = (file: string, name: string) => file.match(new RegExp(`^(?:async )?function ${name}\\([\\s\\S]*?^}$`, 'm'))?.[0];

describe('post-common.js', () => {
  const NAMES = ['getChatConfig', 'callModel', 'improvePrompt', 'writePost', 'humanizePost', 'buildArticleMetadata',
    'buildUniqueSlug', 'buildSocialPost', 'writeSocialPostFile', 'loadPostAndSlug'];

  it('exports the post steps', () => {
    expect(Object.keys(common).sort()).toEqual([...NAMES].sort());
  });

  // The copy must not drift from the original until the two share one module (see docs/backlog.md).
  it.each([...NAMES, 'callModelWithTools', 'fetchUrl', 'htmlToText', 'callToolFunction', 'fetchChatWithRetry', 'extractFencedBlock', 'limitWords', 'slugify'])(
    '%s is the same as in post-with-video.js', (name) => {
      const original = source(read('post-with-video.js'), name);
      expect(original).toBeDefined();
      expect(source(read('post-common.js'), name)).toBe(original);
    });
});
