import { sql, type Kysely } from 'kysely';
import type { Migration, MigrationProvider } from 'kysely/migration';
import { newId } from '../../lib/ids.js';
import { nowIso } from '../../lib/time.js';

export type SqlDialect = 'sqlite' | 'postgres';

/**
 * The migrations are written once. Only the column TYPES differ per database:
 *   ids        sqlite: text         postgres: uuid
 *   timestamps sqlite: text (ISO)   postgres: timestamptz
 * Everything else is plain SQL that both databases understand.
 */
export function createMigrationProvider(dialect: SqlDialect): MigrationProvider {
  const ID = dialect === 'postgres' ? 'uuid' : 'text';
  const TS = dialect === 'postgres' ? 'timestamptz' : 'text';

  const m001: Migration = {
    async up(db: Kysely<any>) {
      const s = db.schema;

      await s
        .createTable('users')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('phone_hash', 'text', (c) => c.notNull().unique())
        .addColumn('phone_country', 'text', (c) => c.notNull())
        .addColumn('name', 'text', (c) => c.notNull().defaultTo(''))
        .addColumn('name_lower', 'text', (c) => c.notNull().defaultTo(''))
        .addColumn('name_bn', 'text')
        .addColumn('bio', 'text', (c) => c.notNull().defaultTo(''))
        .addColumn('city', 'text')
        .addColumn('district', 'text')
        .addColumn('area', 'text')
        .addColumn('speaks', 'text')
        .addColumn('avatar_url', 'text')
        .addColumn('cover_url', 'text')
        .addColumn('ui_lang', 'text', (c) => c.notNull().defaultTo('en'))
        .addColumn('helped_count', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('status', 'text', (c) => c.notNull().defaultTo('active'))
        .addColumn('last_seen_at', TS)
        .addColumn('created_at', TS, (c) => c.notNull())
        .addColumn('updated_at', TS, (c) => c.notNull())
        .addColumn('deleted_at', TS)
        .addCheckConstraint('ck_users_status', sql`status in ('active','suspended','deleted')`)
        .execute();
      await s.createIndex('idx_users_name_lower').on('users').column('name_lower').execute();
      await s.createIndex('idx_users_district_city').on('users').columns(['district', 'city']).execute();

      await s
        .createTable('otp_challenges')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('phone_hash', 'text', (c) => c.notNull())
        .addColumn('code_hash', 'text', (c) => c.notNull())
        .addColumn('attempts', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('expires_at', TS, (c) => c.notNull())
        .addColumn('consumed_at', TS)
        .addColumn('created_at', TS, (c) => c.notNull())
        .execute();
      await s.createIndex('idx_otp_phone_created').on('otp_challenges').columns(['phone_hash', 'created_at']).execute();

      await s
        .createTable('sessions')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('user_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('family_id', ID, (c) => c.notNull())
        .addColumn('token_hash', 'text', (c) => c.notNull().unique())
        .addColumn('user_agent', 'text')
        .addColumn('expires_at', TS, (c) => c.notNull())
        .addColumn('revoked_at', TS)
        .addColumn('created_at', TS, (c) => c.notNull())
        .execute();
      await s.createIndex('idx_sessions_user').on('sessions').column('user_id').execute();
      await s.createIndex('idx_sessions_family').on('sessions').column('family_id').execute();

      await s
        .createTable('uploads')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('owner_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('kind', 'text', (c) => c.notNull())
        .addColumn('url', 'text', (c) => c.notNull().unique())
        .addColumn('bytes', 'integer', (c) => c.notNull())
        .addColumn('created_at', TS, (c) => c.notNull())
        .execute();
      await s.createIndex('idx_uploads_owner').on('uploads').columns(['owner_id', 'created_at']).execute();

      await s
        .createTable('groups')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('slug', 'text', (c) => c.notNull().unique())
        .addColumn('name', 'text', (c) => c.notNull())
        .addColumn('kind', 'text', (c) => c.notNull())
        .addColumn('about', 'text', (c) => c.notNull().defaultTo(''))
        .addColumn('mark', 'text', (c) => c.notNull())
        .addColumn('tone', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('member_count', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('created_at', TS, (c) => c.notNull())
        .addCheckConstraint('ck_groups_kind', sql`kind in ('city','region','topic')`)
        .execute();

      await s
        .createTable('group_members')
        .addColumn('group_id', ID, (c) => c.notNull().references('groups.id').onDelete('cascade'))
        .addColumn('user_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('role', 'text', (c) => c.notNull().defaultTo('member'))
        .addColumn('joined_at', TS, (c) => c.notNull())
        .addPrimaryKeyConstraint('pk_group_members', ['group_id', 'user_id'])
        .execute();
      await s.createIndex('idx_group_members_user').on('group_members').column('user_id').execute();

      await s
        .createTable('posts')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('author_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('kind', 'text', (c) => c.notNull())
        .addColumn('text', 'text', (c) => c.notNull())
        .addColumn('topic', 'text')
        .addColumn('audience', 'text', (c) => c.notNull())
        .addColumn('group_id', ID, (c) => c.references('groups.id').onDelete('set null'))
        .addColumn('city', 'text')
        .addColumn('media_type', 'text')
        .addColumn('media_url', 'text')
        .addColumn('media_duration_sec', 'integer')
        .addColumn('like_count', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('reply_count', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('share_count', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('view_count', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('solved_reply_id', ID)
        .addColumn('solved_at', TS)
        .addColumn('status', 'text', (c) => c.notNull().defaultTo('visible'))
        .addColumn('created_at', TS, (c) => c.notNull())
        .addColumn('updated_at', TS, (c) => c.notNull())
        .addColumn('deleted_at', TS)
        .addCheckConstraint('ck_posts_kind', sql`kind in ('post','help')`)
        .addCheckConstraint('ck_posts_audience', sql`audience in ('public','friends','group')`)
        .addCheckConstraint('ck_posts_status', sql`status in ('visible','hidden','removed')`)
        .execute();
      await s.createIndex('idx_posts_author').on('posts').columns(['author_id', 'id']).execute();
      await s.createIndex('idx_posts_group').on('posts').columns(['group_id', 'id']).execute();
      await s.createIndex('idx_posts_audience').on('posts').columns(['audience', 'id']).execute();

      await s
        .createTable('replies')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('post_id', ID, (c) => c.notNull().references('posts.id').onDelete('cascade'))
        .addColumn('author_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('text', 'text', (c) => c.notNull())
        .addColumn('helpful_count', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('status', 'text', (c) => c.notNull().defaultTo('visible'))
        .addColumn('created_at', TS, (c) => c.notNull())
        .addColumn('deleted_at', TS)
        .execute();
      await s.createIndex('idx_replies_post').on('replies').columns(['post_id', 'id']).execute();

      await s
        .createTable('reactions')
        .addColumn('user_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('kind', 'text', (c) => c.notNull())
        .addColumn('target_id', ID, (c) => c.notNull())
        .addColumn('created_at', TS, (c) => c.notNull())
        .addPrimaryKeyConstraint('pk_reactions', ['user_id', 'kind', 'target_id'])
        .execute();
      await s.createIndex('idx_reactions_target').on('reactions').columns(['kind', 'target_id']).execute();

      await s
        .createTable('stories')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('author_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('media_url', 'text')
        .addColumn('bg_color', 'text')
        .addColumn('caption', 'text', (c) => c.notNull().defaultTo(''))
        .addColumn('link_url', 'text')
        .addColumn('link_title', 'text')
        .addColumn('audience', 'text', (c) => c.notNull().defaultTo('friends'))
        .addColumn('created_at', TS, (c) => c.notNull())
        .addColumn('expires_at', TS, (c) => c.notNull())
        .addColumn('deleted_at', TS)
        .execute();
      await s.createIndex('idx_stories_author').on('stories').columns(['author_id', 'expires_at']).execute();

      await s
        .createTable('friend_requests')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('from_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('to_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('status', 'text', (c) => c.notNull().defaultTo('pending'))
        .addColumn('created_at', TS, (c) => c.notNull())
        .addColumn('responded_at', TS)
        .addUniqueConstraint('uq_friend_requests_pair', ['from_id', 'to_id'])
        .execute();
      await s.createIndex('idx_friend_requests_to').on('friend_requests').columns(['to_id', 'status']).execute();

      await s
        .createTable('friendships')
        .addColumn('user_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('friend_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('created_at', TS, (c) => c.notNull())
        .addPrimaryKeyConstraint('pk_friendships', ['user_id', 'friend_id'])
        .execute();
      await s.createIndex('idx_friendships_friend').on('friendships').column('friend_id').execute();

      await s
        .createTable('blocks')
        .addColumn('blocker_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('blocked_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('created_at', TS, (c) => c.notNull())
        .addPrimaryKeyConstraint('pk_blocks', ['blocker_id', 'blocked_id'])
        .execute();
      await s.createIndex('idx_blocks_blocked').on('blocks').column('blocked_id').execute();

      await s
        .createTable('reports')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('reporter_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('target_type', 'text', (c) => c.notNull())
        .addColumn('target_id', ID, (c) => c.notNull())
        .addColumn('reason', 'text', (c) => c.notNull())
        .addColumn('details', 'text')
        .addColumn('status', 'text', (c) => c.notNull().defaultTo('open'))
        .addColumn('created_at', TS, (c) => c.notNull())
        .addUniqueConstraint('uq_reports_once', ['reporter_id', 'target_type', 'target_id'])
        .execute();
      await s.createIndex('idx_reports_status').on('reports').columns(['status', 'created_at']).execute();

      await s
        .createTable('conversations')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('kind', 'text', (c) => c.notNull())
        .addColumn('title', 'text')
        .addColumn('photo_url', 'text')
        .addColumn('created_by', ID, (c) => c.references('users.id').onDelete('set null'))
        .addColumn('direct_key', 'text', (c) => c.unique())
        .addColumn('admins_only_edit', 'integer', (c) => c.notNull().defaultTo(1))
        .addColumn('last_message_id', ID)
        .addColumn('last_message_at', TS)
        .addColumn('created_at', TS, (c) => c.notNull())
        .addCheckConstraint('ck_conversations_kind', sql`kind in ('direct','group')`)
        .execute();

      await s
        .createTable('conversation_members')
        .addColumn('conversation_id', ID, (c) => c.notNull().references('conversations.id').onDelete('cascade'))
        .addColumn('user_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('role', 'text', (c) => c.notNull().defaultTo('member'))
        .addColumn('muted', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('last_read_message_id', ID)
        .addColumn('joined_at', TS, (c) => c.notNull())
        .addPrimaryKeyConstraint('pk_conversation_members', ['conversation_id', 'user_id'])
        .execute();
      await s.createIndex('idx_conversation_members_user').on('conversation_members').column('user_id').execute();

      await s
        .createTable('messages')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('conversation_id', ID, (c) => c.notNull().references('conversations.id').onDelete('cascade'))
        .addColumn('sender_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('type', 'text', (c) => c.notNull())
        .addColumn('text', 'text')
        .addColumn('media_url', 'text')
        .addColumn('duration_sec', 'integer')
        .addColumn('post_id', ID)
        .addColumn('created_at', TS, (c) => c.notNull())
        .addColumn('deleted_at', TS)
        .execute();
      await s.createIndex('idx_messages_conversation').on('messages').columns(['conversation_id', 'id']).execute();

      await s
        .createTable('notifications')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('user_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('type', 'text', (c) => c.notNull())
        .addColumn('actor_id', ID, (c) => c.references('users.id').onDelete('set null'))
        .addColumn('target_type', 'text')
        .addColumn('target_id', ID)
        .addColumn('data', 'text', (c) => c.notNull().defaultTo('{}'))
        .addColumn('read_at', TS)
        .addColumn('created_at', TS, (c) => c.notNull())
        .execute();
      await s.createIndex('idx_notifications_user').on('notifications').columns(['user_id', 'id']).execute();
    },
    async down(db: Kysely<any>) {
      for (const t of [
        'notifications', 'messages', 'conversation_members', 'conversations', 'reports', 'blocks',
        'friendships', 'friend_requests', 'stories', 'reactions', 'replies', 'posts', 'group_members',
        'groups', 'uploads', 'sessions', 'otp_challenges', 'users',
      ]) {
        await db.schema.dropTable(t).ifExists().execute();
      }
    },
  };

  /** Reference data: the community groups from the design. Safe to run once per database. */
  const m002: Migration = {
    async up(db: Kysely<any>) {
      const now = nowIso();
      const rows = [
        { slug: 'lisbon', name: 'Bangladeshis in Lisbon', kind: 'city', about: 'Lisbon', mark: 'LX', tone: 0 },
        { slug: 'porto', name: 'Porto Bangla Community', kind: 'city', about: 'Porto', mark: 'PO', tone: 1 },
        { slug: 'algarve', name: 'Algarve Bangla', kind: 'city', about: 'Faro, Albufeira', mark: 'AL', tone: 2 },
        { slug: 'alentejo', name: 'Alentejo farm workers', kind: 'region', about: 'Odemira, Beja', mark: 'AJ', tone: 3 },
        { slug: 'papers', name: 'Papers and AIMA help', kind: 'topic', about: 'residence, NIF, NISS', mark: 'PA', tone: 4 },
        { slug: 'housing', name: 'Rooms and housing', kind: 'topic', about: 'rooms, flats, deposits', mark: 'RH', tone: 5 },
        { slug: 'health', name: 'Health and SNS', kind: 'topic', about: 'doctors, health number', mark: 'HS', tone: 3 },
        { slug: 'portuguese', name: 'Learn Portuguese', kind: 'topic', about: 'classes, practice partners', mark: 'PT', tone: 0 },
      ];
      await db
        .insertInto('groups')
        .values(rows.map((r) => ({ id: newId(), ...r, member_count: 0, created_at: now })))
        .execute();
    },
    async down(db: Kysely<any>) {
      await db.deleteFrom('groups').where('slug', 'in', ['lisbon', 'porto', 'algarve', 'alentejo', 'papers', 'housing', 'health', 'portuguese']).execute();
    },
  };

  return {
    async getMigrations() {
      return { '001_init': m001, '002_seed_groups': m002 };
    },
  };
}
