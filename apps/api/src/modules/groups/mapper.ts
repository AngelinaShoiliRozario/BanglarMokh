import type { Group } from '@banglarmokh/contracts';
import type { GroupRow } from '../../db/index.js';

/** A group as the app sees it. Shared by the Community screen and the search page. */
export const toGroup = (g: GroupRow): Group => ({
  id: g.id,
  slug: g.slug,
  name: g.name,
  kind: g.kind as Group['kind'],
  about: g.about,
  mark: g.mark,
  tone: g.tone,
  memberCount: g.memberCount,
  joined: g.joined,
});
