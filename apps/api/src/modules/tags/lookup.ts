import { checkTag } from '@banglarmokh/contracts/tags';
import type { TagPage } from '@banglarmokh/contracts';
import type { Database } from '../../db/index.js';

/**
 * The public face of a tag, for its page and for the search page.
 *  - a word that cannot be a tag, or a tag nobody used publicly yet: null. (A tag that exists only because of a friends-only or
 *    group post must not show up here: its existence would tell a stranger that somebody wrote it.)
 *  - a hidden tag: shown as hidden, with no number, so the page can say "this tag is not available".
 */
export async function lookupTag(db: Database, name: string): Promise<TagPage['tag']> {
  const found = checkTag(name);
  if (!found.ok) return null;
  const tag = await db.tags.byName(found.name);
  if (!tag) return null;
  if (tag.hidden) return { id: tag.id, name: tag.name, label: tag.label, hidden: true, posts: 0 };
  const posts = await db.tags.publicPostCount(tag.id);
  if (posts === 0) return null;
  return { id: tag.id, name: tag.name, label: tag.label, hidden: false, posts };
}
