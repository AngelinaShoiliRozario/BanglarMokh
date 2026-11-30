import { sql, type Insertable, type Kysely, type Selectable } from 'kysely';
import type { DB, StoriesTable } from '../schema.js';

export type StoryRow = Selectable<StoriesTable> & {
  authorName: string;
  authorAvatarUrl: string | null;
  authorCity: string | null;
};

/** A story is visible to its author, to anyone if public, and to friends if friends-only. Blocked pairs never see each other. */
function storyVisibleTo(viewerId: string, now: string) {
  return sql<boolean>`(
    stories.deleted_at IS NULL AND stories.expires_at > ${now} AND (
      stories.author_id = ${viewerId}
      OR (
        NOT EXISTS (
          SELECT 1 FROM blocks b
          WHERE (b.blocker_id = ${viewerId} AND b.blocked_id = stories.author_id)
             OR (b.blocker_id = stories.author_id AND b.blocked_id = ${viewerId})
        )
        AND (
          stories.audience = 'public'
          OR (stories.audience = 'friends' AND stories.author_id IN (SELECT f.friend_id FROM friendships f WHERE f.user_id = ${viewerId}))
        )
      )
    )
  )`;
}

export function createStoriesRepo(db: Kysely<DB>) {
  const base = () =>
    db
      .selectFrom('stories')
      .innerJoin('users as a', 'a.id', 'stories.authorId')
      .selectAll('stories')
      .select(['a.name as authorName', 'a.avatarUrl as authorAvatarUrl', 'a.city as authorCity']);

  return {
    insert: async (row: Insertable<StoriesTable>) => {
      await db.insertInto('stories').values(row).execute();
    },
    byIdVisible: (id: string, viewerId: string, now: string): Promise<StoryRow | undefined> =>
      base().where('stories.id', '=', id).where(storyVisibleTo(viewerId, now)).executeTakeFirst(),

    /** Active stories of the viewer and of the viewer's friends, newest first (the rail on the home screen). */
    rail(viewerId: string, now: string): Promise<StoryRow[]> {
      return base()
        .where(storyVisibleTo(viewerId, now))
        .where((eb) =>
          eb.or([
            eb('stories.authorId', '=', viewerId),
            eb('stories.authorId', 'in', eb.selectFrom('friendships').select('friendId').where('userId', '=', viewerId)),
          ]),
        )
        .orderBy('stories.id', 'desc')
        .limit(300)
        .execute();
    },

    /** One person's active stories, oldest first (the order you watch them). */
    byAuthor(authorId: string, viewerId: string, now: string): Promise<StoryRow[]> {
      return base().where('stories.authorId', '=', authorId).where(storyVisibleTo(viewerId, now)).orderBy('stories.id', 'asc').limit(50).execute();
    },

    async softDelete(id: string, at: string): Promise<void> {
      await db.updateTable('stories').set({ deletedAt: at }).where('id', '=', id).execute();
    },
  };
}
