import { sql, type Kysely } from 'kysely';
import type { Migration, MigrationProvider } from 'kysely/migration';
import { newId } from '../../lib/ids.js';
import { parseMonthlyPay } from '../../lib/pay.js';
import { foldForSearch } from '../../lib/text.js';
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

  /**
   * Jobs and Services portals: companies, jobs, applications, public questions, services, bookings and CVs.
   * Also one new column on chats, so a chat that starts from a job or a service works between people who are not friends.
   */
  const m003: Migration = {
    async up(db: Kysely<any>) {
      const s = db.schema;

      await s.alterTable('conversations').addColumn('context', 'text').execute();

      await s
        .createTable('companies')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('owner_id', ID, (c) => c.notNull().unique().references('users.id').onDelete('cascade'))
        .addColumn('name', 'text', (c) => c.notNull())
        .addColumn('nipc', 'text')
        .addColumn('city', 'text', (c) => c.notNull())
        .addColumn('about', 'text', (c) => c.notNull().defaultTo(''))
        .addColumn('verified_at', TS)
        .addColumn('created_at', TS, (c) => c.notNull())
        .addColumn('updated_at', TS, (c) => c.notNull())
        .execute();

      await s
        .createTable('jobs')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('company_id', ID, (c) => c.notNull().references('companies.id').onDelete('cascade'))
        .addColumn('title', 'text', (c) => c.notNull())
        .addColumn('city', 'text', (c) => c.notNull())
        .addColumn('location', 'text', (c) => c.notNull().defaultTo(''))
        .addColumn('category', 'text', (c) => c.notNull())
        .addColumn('salary', 'text', (c) => c.notNull())
        .addColumn('accommodation', 'text', (c) => c.notNull())
        .addColumn('perks', 'text', (c) => c.notNull().defaultTo('[]'))
        .addColumn('language', 'text', (c) => c.notNull().defaultTo(''))
        .addColumn('status', 'text', (c) => c.notNull().defaultTo('active'))
        .addColumn('created_at', TS, (c) => c.notNull())
        .addColumn('updated_at', TS, (c) => c.notNull())
        .addCheckConstraint('ck_jobs_status', sql`status in ('active','closed','hidden')`)
        .addCheckConstraint('ck_jobs_category', sql`category in ('agriculture','restaurant','construction','delivery')`)
        .addCheckConstraint('ck_jobs_accommodation', sql`accommodation in ('provided','shared','none')`)
        .execute();
      await s.createIndex('idx_jobs_status').on('jobs').columns(['status', 'id']).execute();
      await s.createIndex('idx_jobs_company').on('jobs').columns(['company_id', 'id']).execute();

      await s
        .createTable('job_applications')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('job_id', ID, (c) => c.notNull().references('jobs.id').onDelete('cascade'))
        .addColumn('applicant_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('status', 'text', (c) => c.notNull().defaultTo('new'))
        .addColumn('note', 'text', (c) => c.notNull().defaultTo(''))
        .addColumn('cv', 'text', (c) => c.notNull())
        .addColumn('created_at', TS, (c) => c.notNull())
        .addColumn('updated_at', TS, (c) => c.notNull())
        .addUniqueConstraint('uq_job_applications_once', ['job_id', 'applicant_id'])
        .addCheckConstraint('ck_job_applications_status', sql`status in ('new','shortlisted','interview','hired','rejected')`)
        .execute();
      await s.createIndex('idx_job_applications_applicant').on('job_applications').column('applicant_id').execute();
      await s.createIndex('idx_job_applications_job').on('job_applications').columns(['job_id', 'id']).execute();

      await s
        .createTable('job_questions')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('job_id', ID, (c) => c.notNull().references('jobs.id').onDelete('cascade'))
        .addColumn('author_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('text', 'text', (c) => c.notNull())
        .addColumn('answer', 'text')
        .addColumn('answered_at', TS)
        .addColumn('status', 'text', (c) => c.notNull().defaultTo('visible'))
        .addColumn('created_at', TS, (c) => c.notNull())
        .addCheckConstraint('ck_job_questions_status', sql`status in ('visible','hidden')`)
        .execute();
      await s.createIndex('idx_job_questions_job').on('job_questions').columns(['job_id', 'id']).execute();

      await s
        .createTable('job_views')
        .addColumn('job_id', ID, (c) => c.notNull().references('jobs.id').onDelete('cascade'))
        .addColumn('user_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('created_at', TS, (c) => c.notNull())
        .addPrimaryKeyConstraint('pk_job_views', ['job_id', 'user_id'])
        .execute();

      await s
        .createTable('services')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('owner_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('title', 'text', (c) => c.notNull())
        .addColumn('category', 'text', (c) => c.notNull())
        .addColumn('rate', 'text', (c) => c.notNull())
        .addColumn('area', 'text', (c) => c.notNull())
        .addColumn('bio', 'text', (c) => c.notNull().defaultTo(''))
        .addColumn('status', 'text', (c) => c.notNull().defaultTo('active'))
        .addColumn('created_at', TS, (c) => c.notNull())
        .addColumn('updated_at', TS, (c) => c.notNull())
        .addCheckConstraint('ck_services_status', sql`status in ('active','paused','hidden')`)
        .addCheckConstraint('ck_services_category', sql`category in ('electrician','plumber','laundry','legal','shifting')`)
        .execute();
      await s.createIndex('idx_services_status').on('services').columns(['status', 'id']).execute();
      await s.createIndex('idx_services_owner').on('services').columns(['owner_id', 'id']).execute();

      await s
        .createTable('bookings')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('service_id', ID, (c) => c.notNull().references('services.id').onDelete('cascade'))
        .addColumn('customer_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('provider_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        // The day is plain text (YYYY-MM-DD) so both databases return the same value.
        .addColumn('day', 'text', (c) => c.notNull())
        .addColumn('slot', 'text', (c) => c.notNull())
        .addColumn('address', 'text', (c) => c.notNull())
        .addColumn('status', 'text', (c) => c.notNull().defaultTo('requested'))
        .addColumn('rating', 'integer')
        .addColumn('created_at', TS, (c) => c.notNull())
        .addColumn('updated_at', TS, (c) => c.notNull())
        .addCheckConstraint('ck_bookings_status', sql`status in ('requested','accepted','declined','completed','cancelled')`)
        .addCheckConstraint('ck_bookings_slot', sql`slot in ('morning','afternoon','evening')`)
        .addCheckConstraint('ck_bookings_rating', sql`rating is null or (rating >= 1 and rating <= 5)`)
        .execute();
      await s.createIndex('idx_bookings_customer').on('bookings').columns(['customer_id', 'id']).execute();
      await s.createIndex('idx_bookings_provider').on('bookings').columns(['provider_id', 'id']).execute();
      await s.createIndex('idx_bookings_service').on('bookings').columns(['service_id', 'status']).execute();
      // One open request per person and service, enforced by the database (two quick taps cannot book twice).
      await s
        .createIndex('uq_bookings_open')
        .on('bookings')
        .columns(['customer_id', 'service_id'])
        .unique()
        .where(sql<boolean>`status in ('requested','accepted')`)
        .execute();

      await s
        .createTable('cvs')
        .addColumn('user_id', ID, (c) => c.primaryKey().references('users.id').onDelete('cascade'))
        .addColumn('full_name', 'text', (c) => c.notNull())
        .addColumn('phone', 'text', (c) => c.notNull())
        .addColumn('legal_status', 'text', (c) => c.notNull().defaultTo(''))
        .addColumn('city', 'text', (c) => c.notNull())
        .addColumn('skills', 'text', (c) => c.notNull())
        .addColumn('updated_at', TS, (c) => c.notNull())
        .execute();
    },
    async down(db: Kysely<any>) {
      for (const t of ['cvs', 'bookings', 'services', 'job_views', 'job_questions', 'job_applications', 'jobs', 'companies']) {
        await db.schema.dropTable(t).ifExists().execute();
      }
      await db.schema.alterTable('conversations').dropColumn('context').execute();
    },
  };

  /**
   * 004: many pictures per post, and comments that can branch.
   *  - post_media holds the pictures (or the one video) of a post. Old single pictures are copied over, then the three old
   *    columns on posts are removed, so there is only ever one place that says what a post shows.
   *  - uploads remember the size of the picture, so a post can say how big each picture is.
   *  - replies get parent_id and depth. parent_id has no foreign key on purpose (same as posts.solved_reply_id): the service
   *    checks that the parent is on the same post, and a reply whose parent is gone is simply not shown.
   */
  const m004: Migration = {
    async up(db: Kysely<any>) {
      const s = db.schema;

      await s
        .createTable('post_media')
        .addColumn('post_id', ID, (c) => c.notNull().references('posts.id').onDelete('cascade'))
        .addColumn('position', 'integer', (c) => c.notNull())
        .addColumn('type', 'text', (c) => c.notNull())
        .addColumn('url', 'text', (c) => c.notNull())
        .addColumn('duration_sec', 'integer')
        .addColumn('width', 'integer')
        .addColumn('height', 'integer')
        .addPrimaryKeyConstraint('pk_post_media', ['post_id', 'position'])
        .addCheckConstraint('ck_post_media_type', sql`type in ('image','video')`)
        .addCheckConstraint('ck_post_media_position', sql`position >= 0 and position < 10`)
        .execute();
      await sql`
        insert into post_media (post_id, position, type, url, duration_sec)
        select id, 0, media_type, media_url, media_duration_sec from posts where media_type is not null and media_url is not null
      `.execute(db);
      await s.alterTable('posts').dropColumn('media_type').execute();
      await s.alterTable('posts').dropColumn('media_url').execute();
      await s.alterTable('posts').dropColumn('media_duration_sec').execute();

      await s.alterTable('uploads').addColumn('width', 'integer').execute();
      await s.alterTable('uploads').addColumn('height', 'integer').execute();

      await s.alterTable('replies').addColumn('parent_id', ID).execute();
      await s.alterTable('replies').addColumn('depth', 'integer', (c) => c.notNull().defaultTo(0)).execute();
      await s.createIndex('idx_replies_parent').on('replies').column('parent_id').execute();
    },
    async down(db: Kysely<any>) {
      const s = db.schema;
      await s.dropIndex('idx_replies_parent').execute();
      await s.alterTable('replies').dropColumn('depth').execute();
      await s.alterTable('replies').dropColumn('parent_id').execute();
      await s.alterTable('uploads').dropColumn('height').execute();
      await s.alterTable('uploads').dropColumn('width').execute();

      await s.alterTable('posts').addColumn('media_type', 'text').execute();
      await s.alterTable('posts').addColumn('media_url', 'text').execute();
      await s.alterTable('posts').addColumn('media_duration_sec', 'integer').execute();
      // The old design had room for one picture: keep the first one of each post.
      await sql`
        update posts set
          media_type = (select type from post_media pm where pm.post_id = posts.id and pm.position = 0),
          media_url = (select url from post_media pm where pm.post_id = posts.id and pm.position = 0),
          media_duration_sec = (select duration_sec from post_media pm where pm.post_id = posts.id and pm.position = 0)
      `.execute(db);
      await s.dropTable('post_media').execute();
    },
  };

  /**
   * Change 3 (videos): the server now measures every new video, so the uploads table keeps the length too.
   * Only adds a column. Old rows stay empty until the one-time script `npm run staff:backfill-videos` fills them.
   */
  const m005: Migration = {
    async up(db: Kysely<any>) {
      await db.schema.alterTable('uploads').addColumn('duration_sec', 'integer').execute();
    },
    async down(db: Kysely<any>) {
      await db.schema.alterTable('uploads').dropColumn('duration_sec').execute();
    },
  };

  /**
   * Change 4 (comments): @mentions. Only adds a table and a column.
   *  - reply_mentions says which people a comment mentions and where "@Name" sits in its text. The server writes a row only for
   *    a mention it has checked itself (the person exists, may see the post, has no block with the writer, and the text at that
   *    place really is "@" and the person's name). Places count UTF-16 units on the trimmed text, like JavaScript's String.slice.
   *  - users.mention_alerts is the setting "Alerts when someone mentions me": everyone, friends (only), or off.
   */
  const m006: Migration = {
    async up(db: Kysely<any>) {
      const s = db.schema;
      await s
        .createTable('reply_mentions')
        .addColumn('reply_id', ID, (c) => c.notNull().references('replies.id').onDelete('cascade'))
        .addColumn('user_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('place_start', 'integer', (c) => c.notNull())
        .addColumn('place_length', 'integer', (c) => c.notNull())
        .addPrimaryKeyConstraint('pk_reply_mentions', ['reply_id', 'place_start'])
        .addCheckConstraint('ck_reply_mentions_place', sql`place_start >= 0 and place_length >= 3`)
        .execute();
      await s.createIndex('idx_reply_mentions_user').on('reply_mentions').column('user_id').execute();
      await s
        .alterTable('users')
        .addColumn('mention_alerts', 'text', (c) => c.notNull().defaultTo('everyone').check(sql`mention_alerts in ('everyone','friends','off')`))
        .execute();
    },
    async down(db: Kysely<any>) {
      await db.schema.alterTable('users').dropColumn('mention_alerts').execute();
      await db.schema.dropTable('reply_mentions').execute();
    },
  };

  /**
   * Change 5 (hashtags and search). Only adds tables and columns.
   *  - tags and post_tags replace the six fixed topics. Every old topic becomes a tag with the same word, and every post that had a topic
   *    gets its tag, so old links like ?topic=housing keep working. posts.topic stays for now; a final release removes it.
   *  - posts.search_text is the text in the form search compares (lower case, no accents on Latin letters). Old posts are filled in here.
   *  - jobs.pay_month is the monthly pay read from the salary text, for the "Pay per month" filter. Old jobs are filled in here.
   */
  const m007: Migration = {
    async up(db: Kysely<any>) {
      const s = db.schema;
      await s
        .createTable('tags')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('name', 'text', (c) => c.notNull().unique())
        .addColumn('label', 'text', (c) => c.notNull())
        .addColumn('hidden', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('created_at', TS, (c) => c.notNull())
        .addCheckConstraint('ck_tags_hidden', sql`hidden in (0,1)`)
        .execute();
      await s
        .createTable('post_tags')
        .addColumn('post_id', ID, (c) => c.notNull().references('posts.id').onDelete('cascade'))
        .addColumn('tag_id', ID, (c) => c.notNull().references('tags.id').onDelete('cascade'))
        .addColumn('position', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('created_at', TS, (c) => c.notNull())
        .addPrimaryKeyConstraint('pk_post_tags', ['post_id', 'tag_id'])
        .execute();
      await s.createIndex('idx_post_tags_tag_created').on('post_tags').columns(['tag_id', 'created_at']).execute();

      await s.alterTable('posts').addColumn('search_text', 'text', (c) => c.notNull().defaultTo('')).execute();
      await s.alterTable('jobs').addColumn('pay_month', 'integer').execute();

      // The old topics become tags, and each post that had a topic gets that tag.
      const topics = await sql<{ topic: string }>`select distinct topic from posts where topic is not null`.execute(db);
      const at = nowIso();
      for (const { topic } of topics.rows) {
        await sql`insert into tags (id, name, label, hidden, created_at) values (${newId()}, ${topic}, ${topic}, 0, ${at})`.execute(db);
      }
      await sql`
        insert into post_tags (post_id, tag_id, position, created_at)
        select p.id, t.id, 0, p.created_at from posts p join tags t on t.name = p.topic where p.topic is not null
      `.execute(db);

      // The search text of old posts, a page at a time (the work is done in JavaScript, so both databases give the same answer).
      for (;;) {
        const page = await sql<{ id: string; text: string }>`select id, text from posts where search_text = '' and text <> '' order by id limit 500`.execute(db);
        if (page.rows.length === 0) break;
        for (const row of page.rows) {
          const folded = foldForSearch(row.text);
          // A text that folds to nothing would be picked up again and again: store a single space so the loop ends.
          await sql`update posts set search_text = ${folded === '' ? ' ' : folded} where id = ${row.id}`.execute(db);
        }
      }

      const jobs = await sql<{ id: string; salary: string }>`select id, salary from jobs`.execute(db);
      for (const job of jobs.rows) {
        const pay = parseMonthlyPay(job.salary);
        if (pay !== null) await sql`update jobs set pay_month = ${pay} where id = ${job.id}`.execute(db);
      }
    },
    async down(db: Kysely<any>) {
      await db.schema.alterTable('jobs').dropColumn('pay_month').execute();
      await db.schema.alterTable('posts').dropColumn('search_text').execute();
      await db.schema.dropIndex('idx_post_tags_tag_created').execute();
      await db.schema.dropTable('post_tags').execute();
      await db.schema.dropTable('tags').execute();
    },
  };

  const m008: Migration = {
    async up(db: Kysely<any>) {
      const s = db.schema;
      // The work card. Every column is new and has a default, so old rows stay valid.
      await s.alterTable('users').addColumn('trade', 'text').execute();
      await s.alterTable('users').addColumn('skills', 'text', (c) => c.notNull().defaultTo('[]')).execute();
      await s.alterTable('users').addColumn('languages', 'text', (c) => c.notNull().defaultTo('[]')).execute();
      await s.alterTable('users').addColumn('open_to_work', 'integer', (c) => c.notNull().defaultTo(0).check(sql`open_to_work in (0,1)`)).execute();
      await s.alterTable('users').addColumn('open_from', 'text').execute();
      await s
        .alterTable('users')
        .addColumn('open_audience', 'text', (c) => c.notNull().defaultTo('employers').check(sql`open_audience in ('everyone','employers','nobody')`))
        .execute();
      await s
        .alterTable('users')
        .addColumn('work_visibility', 'text', (c) => c.notNull().defaultTo('friends').check(sql`work_visibility in ('friends','everyone')`))
        .execute();

      await s
        .createTable('work_history')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('user_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('title', 'text', (c) => c.notNull())
        .addColumn('employer', 'text', (c) => c.notNull())
        .addColumn('city', 'text', (c) => c.notNull().defaultTo(''))
        .addColumn('start_month', 'text', (c) => c.notNull())
        .addColumn('end_month', 'text')
        .addColumn('confirmed_at', TS)
        .addColumn('created_at', TS, (c) => c.notNull())
        .addColumn('updated_at', TS, (c) => c.notNull())
        .execute();
      await s.createIndex('idx_work_history_user').on('work_history').column('user_id').execute();

      await s
        .createTable('trainings')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('user_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('kind', 'text', (c) => c.notNull().check(sql`kind in ('training','licence')`))
        .addColumn('title', 'text', (c) => c.notNull())
        .addColumn('issuer', 'text', (c) => c.notNull().defaultTo(''))
        .addColumn('year', 'integer')
        .addColumn('valid_until', 'text')
        .addColumn('created_at', TS, (c) => c.notNull())
        .addColumn('updated_at', TS, (c) => c.notNull())
        .execute();
      await s.createIndex('idx_trainings_user').on('trainings').column('user_id').execute();

      await s
        .createTable('cv_links')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('user_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('token_hash', 'text', (c) => c.notNull().unique())
        .addColumn('lang', 'text', (c) => c.notNull().check(sql`lang in ('pt','en','bn')`))
        .addColumn('show_photo', 'integer', (c) => c.notNull().defaultTo(0).check(sql`show_photo in (0,1)`))
        .addColumn('show_tick', 'integer', (c) => c.notNull().defaultTo(1).check(sql`show_tick in (0,1)`))
        .addColumn('phone', 'text')
        .addColumn('created_at', TS, (c) => c.notNull())
        .addColumn('expires_at', TS, (c) => c.notNull())
        .addColumn('opens', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('stopped_at', TS)
        .execute();
      await s.createIndex('idx_cv_links_user').on('cv_links').column('user_id').execute();

      await s
        .createTable('trust_pages')
        .addColumn('user_id', ID, (c) => c.primaryKey().references('users.id').onDelete('cascade'))
        .addColumn('code', 'text', (c) => c.notNull().unique())
        .addColumn('created_at', TS, (c) => c.notNull())
        .execute();
    },
    async down(db: Kysely<any>) {
      await db.schema.dropTable('trust_pages').execute();
      await db.schema.dropIndex('idx_cv_links_user').execute();
      await db.schema.dropTable('cv_links').execute();
      await db.schema.dropIndex('idx_trainings_user').execute();
      await db.schema.dropTable('trainings').execute();
      await db.schema.dropIndex('idx_work_history_user').execute();
      await db.schema.dropTable('work_history').execute();
      for (const c of ['work_visibility', 'open_audience', 'open_from', 'open_to_work', 'languages', 'skills', 'trade']) {
        await db.schema.alterTable('users').dropColumn(c).execute();
      }
    },
  };

  /**
   * 009: private papers, ID and company checks, references, the staff screen.
   * Everything here is new (add-only). Nothing is used until the matching FEATURE_ switch is on.
   *  - private_files: one row for each locked file. The bytes are in PRIVATE_DIR, never in the public uploads folder.
   *  - verifications: level 2 (ID) and level 3 (Work-ready), one row for each person and level.
   *  - documents / document_requests / document_shares / document_views: the vault and the "can I see your papers?" flow.
   *  - work_references: a person who worked with you confirms the job (level 4). The table is not called "references"
   *    because that is a reserved word in SQL.
   *  - company_checks, companies.kind / suspended_at: the checklist of a company or an agency.
   *  - job_requirements: the papers and the Portuguese level a job needs.
   *  - staff_users / staff_sessions / staff_audit: the people who check papers, their login and a log of every look.
   * Phone numbers and paper numbers are never stored here in the clear: only a keyed hash (to find a number used twice),
   * the last 3 characters (to show), and for NIF/NISS a locked copy (so the person can choose "show the number").
   */
  const m009: Migration = {
    async up(db: Kysely<any>) {
      const s = db.schema;

      await s
        .createTable('private_files')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('owner_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('purpose', 'text', (c) => c.notNull().check(sql`purpose in ('vault','check')`))
        .addColumn('wrapped_key', 'text', (c) => c.notNull())
        .addColumn('key_version', 'integer', (c) => c.notNull().defaultTo(1))
        .addColumn('size', 'integer', (c) => c.notNull())
        .addColumn('mime', 'text', (c) => c.notNull())
        .addColumn('created_at', TS, (c) => c.notNull())
        // Set when the file is attached to a paper, a check or a company check. A file nobody claims is deleted after a day.
        .addColumn('claimed_at', TS)
        // For the check box: the day the file must be deleted (30 days after the decision).
        .addColumn('delete_after', TS)
        .execute();
      await s.createIndex('idx_private_files_owner').on('private_files').column('owner_id').execute();
      await s.createIndex('idx_private_files_claimed').on('private_files').columns(['claimed_at', 'created_at']).execute();
      await s.createIndex('idx_private_files_delete').on('private_files').column('delete_after').execute();

      await s
        .createTable('staff_users')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('username', 'text', (c) => c.notNull().unique())
        .addColumn('password_hash', 'text', (c) => c.notNull())
        .addColumn('totp_sealed', 'text', (c) => c.notNull())
        // The last 30-second step of the authenticator app that was used. A code can be used only once.
        .addColumn('last_totp_step', 'integer')
        .addColumn('role', 'text', (c) => c.notNull().check(sql`role in ('checker','admin')`))
        .addColumn('failed_logins', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('locked_until', TS)
        .addColumn('disabled_at', TS)
        .addColumn('last_login_at', TS)
        .addColumn('created_at', TS, (c) => c.notNull())
        .execute();

      await s
        .createTable('staff_sessions')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('staff_id', ID, (c) => c.notNull().references('staff_users.id').onDelete('cascade'))
        .addColumn('token_hash', 'text', (c) => c.notNull().unique())
        .addColumn('created_at', TS, (c) => c.notNull())
        .addColumn('expires_at', TS, (c) => c.notNull())
        .execute();
      await s.createIndex('idx_staff_sessions_staff').on('staff_sessions').column('staff_id').execute();

      await s
        .createTable('staff_audit')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('staff_id', ID, (c) => c.notNull().references('staff_users.id'))
        .addColumn('action', 'text', (c) => c.notNull())
        .addColumn('subject_type', 'text', (c) => c.notNull())
        .addColumn('subject_id', 'text', (c) => c.notNull())
        .addColumn('created_at', TS, (c) => c.notNull())
        .execute();
      await s.createIndex('idx_staff_audit_created').on('staff_audit').column('created_at').execute();

      await s
        .createTable('verifications')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('user_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('level', 'text', (c) => c.notNull().check(sql`level in ('id','work_ready')`))
        .addColumn('status', 'text', (c) => c.notNull().check(sql`status in ('pending','approved','rejected','expired','revoked')`))
        .addColumn('paper', 'text', (c) => c.check(sql`paper is null or paper in ('passport','residence_permit','id_card')`))
        // A keyed hash of the number on the ID paper. It finds the same paper used on two accounts. The number itself is not kept.
        .addColumn('number_hash', 'text')
        .addColumn('last3', 'text')
        .addColumn('selfie_file_id', ID, (c) => c.references('private_files.id').onDelete('set null'))
        .addColumn('id_file_id', ID, (c) => c.references('private_files.id').onDelete('set null'))
        .addColumn('submitted_at', TS, (c) => c.notNull())
        .addColumn('decided_at', TS)
        .addColumn('decided_by', ID, (c) => c.references('staff_users.id').onDelete('set null'))
        .addColumn('expires_at', TS)
        // The day the "ends soon" reminder was sent, so it is sent only once.
        .addColumn('reminded_at', TS)
        .addColumn('note', 'text', (c) => c.notNull().defaultTo(''))
        .addColumn('created_at', TS, (c) => c.notNull())
        .addColumn('updated_at', TS, (c) => c.notNull())
        .execute();
      // One request waits at a time for each level. A good tick may stay while a renewal waits, so the tick never disappears.
      await s.createIndex('uq_verifications_pending').on('verifications').columns(['user_id', 'level']).unique().where(sql<boolean>`status = 'pending'`).execute();
      await s.createIndex('idx_verifications_user').on('verifications').columns(['user_id', 'level']).execute();
      await s.createIndex('idx_verifications_queue').on('verifications').columns(['status', 'submitted_at']).execute();
      await s.createIndex('idx_verifications_hash').on('verifications').column('number_hash').execute();

      await s
        .createTable('documents')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('user_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('kind', 'text', (c) => c.notNull().check(sql`kind in ('passport','residence_permit','nif','niss','driving_licence','training')`))
        .addColumn('status', 'text', (c) => c.notNull().defaultTo('added').check(sql`status in ('added','checked','rejected','expired')`))
        .addColumn('file_id', ID, (c) => c.references('private_files.id').onDelete('set null'))
        .addColumn('number_sealed', 'text')
        .addColumn('number_hash', 'text')
        .addColumn('last3', 'text')
        .addColumn('valid_until', 'text')
        .addColumn('checked_at', TS)
        .addColumn('checked_by', ID, (c) => c.references('staff_users.id').onDelete('set null'))
        .addColumn('created_at', TS, (c) => c.notNull())
        .addColumn('updated_at', TS, (c) => c.notNull())
        .execute();
      await s.createIndex('idx_documents_user').on('documents').column('user_id').execute();
      // One passport, one permit, one NIF ... for each person. Training papers can be several.
      await s
        .createIndex('uq_documents_kind')
        .on('documents')
        .columns(['user_id', 'kind'])
        .unique()
        .where(sql<boolean>`kind <> 'training'`)
        .execute();

      await s
        .createTable('document_requests')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('company_id', ID, (c) => c.notNull().references('companies.id').onDelete('cascade'))
        .addColumn('job_id', ID, (c) => c.notNull().references('jobs.id').onDelete('cascade'))
        .addColumn('worker_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('kinds', 'text', (c) => c.notNull())
        .addColumn('status', 'text', (c) => c.notNull().defaultTo('pending').check(sql`status in ('pending','allowed','declined','withdrawn')`))
        .addColumn('created_at', TS, (c) => c.notNull())
        .addColumn('answered_at', TS)
        .execute();
      await s.createIndex('idx_document_requests_worker').on('document_requests').columns(['worker_id', 'created_at']).execute();
      await s.createIndex('idx_document_requests_company').on('document_requests').columns(['company_id', 'created_at']).execute();
      // Two quick taps cannot send two open requests for the same job and person.
      await s
        .createIndex('uq_document_requests_open')
        .on('document_requests')
        .columns(['job_id', 'worker_id'])
        .unique()
        .where(sql<boolean>`status = 'pending'`)
        .execute();

      await s
        .createTable('document_shares')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('request_id', ID, (c) => c.notNull().references('document_requests.id').onDelete('cascade'))
        .addColumn('document_id', ID, (c) => c.notNull().references('documents.id').onDelete('cascade'))
        .addColumn('show_number', 'integer', (c) => c.notNull().defaultTo(0).check(sql`show_number in (0,1)`))
        .addColumn('expires_at', TS, (c) => c.notNull())
        .addColumn('stopped_at', TS)
        .addColumn('created_at', TS, (c) => c.notNull())
        .addUniqueConstraint('uq_document_shares_once', ['request_id', 'document_id'])
        .execute();
      await s.createIndex('idx_document_shares_document').on('document_shares').column('document_id').execute();

      await s
        .createTable('document_views')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('share_id', ID, (c) => c.notNull().references('document_shares.id').onDelete('cascade'))
        .addColumn('viewer_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('token_hash', 'text', (c) => c.notNull().unique())
        .addColumn('expires_at', TS, (c) => c.notNull())
        .addColumn('used_at', TS)
        .addColumn('created_at', TS, (c) => c.notNull())
        .execute();
      await s.createIndex('idx_document_views_share').on('document_views').columns(['share_id', 'used_at']).execute();

      await s
        .createTable('work_references')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('user_id', ID, (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('work_id', ID, (c) => c.notNull().references('work_history.id').onDelete('cascade'))
        .addColumn('referee_name', 'text', (c) => c.notNull())
        // A keyed hash of the phone of the referee. The number itself is used once to send the SMS and is not kept.
        .addColumn('referee_hash', 'text', (c) => c.notNull())
        .addColumn('token_hash', 'text', (c) => c.notNull().unique())
        .addColumn('status', 'text', (c) => c.notNull().check(sql`status in ('sent','confirmed','declined','expired')`))
        .addColumn('relation', 'text', (c) => c.check(sql`relation is null or relation in ('manager','colleague','client')`))
        .addColumn('created_at', TS, (c) => c.notNull())
        .addColumn('expires_at', TS, (c) => c.notNull())
        .addColumn('answered_at', TS)
        .execute();
      await s.createIndex('idx_work_references_user').on('work_references').column('user_id').execute();
      await s
        .createIndex('uq_work_references_live')
        .on('work_references')
        .columns(['user_id', 'work_id'])
        .unique()
        .where(sql<boolean>`status in ('sent','confirmed')`)
        .execute();

      await s.alterTable('companies').addColumn('kind', 'text', (c) => c.notNull().defaultTo('company').check(sql`kind in ('company','agency')`)).execute();
      await s.alterTable('companies').addColumn('suspended_at', TS).execute();

      await s
        .createTable('company_checks')
        .addColumn('id', ID, (c) => c.primaryKey())
        .addColumn('company_id', ID, (c) => c.notNull().references('companies.id').onDelete('cascade'))
        .addColumn('kind', 'text', (c) => c.notNull().check(sql`kind in ('nipc','registry','tax','social_security','contact_person','licence')`))
        .addColumn('status', 'text', (c) => c.notNull().check(sql`status in ('pending','ok','failed','expired','revoked')`))
        // The access code of the registry certificate is locked like a paper number. The licence number is public.
        .addColumn('code_sealed', 'text')
        .addColumn('licence_no', 'text')
        .addColumn('file_id', ID, (c) => c.references('private_files.id').onDelete('set null'))
        .addColumn('selfie_file_id', ID, (c) => c.references('private_files.id').onDelete('set null'))
        .addColumn('id_file_id', ID, (c) => c.references('private_files.id').onDelete('set null'))
        .addColumn('valid_until', 'text')
        .addColumn('submitted_at', TS, (c) => c.notNull())
        .addColumn('checked_at', TS)
        .addColumn('checked_by', ID, (c) => c.references('staff_users.id').onDelete('set null'))
        .addColumn('expires_at', TS)
        .addColumn('reminded_at', TS)
        .addColumn('note', 'text', (c) => c.notNull().defaultTo(''))
        .addColumn('created_at', TS, (c) => c.notNull())
        .addColumn('updated_at', TS, (c) => c.notNull())
        .execute();
      await s.createIndex('idx_company_checks_queue').on('company_checks').columns(['status', 'submitted_at']).execute();
      await s.createIndex('idx_company_checks_company').on('company_checks').columns(['company_id', 'kind']).execute();
      // A company may send a newer check while the old good one still counts (so it never loses its mark while it waits),
      // but only one check of each kind can wait for a person at a time.
      await s
        .createIndex('uq_company_checks_pending')
        .on('company_checks')
        .columns(['company_id', 'kind'])
        .unique()
        .where(sql<boolean>`status = 'pending'`)
        .execute();

      await s
        .createTable('job_requirements')
        .addColumn('job_id', ID, (c) => c.primaryKey().references('jobs.id').onDelete('cascade'))
        .addColumn('docs', 'text', (c) => c.notNull().defaultTo('[]'))
        .addColumn('portuguese', 'text', (c) => c.check(sql`portuguese is null or portuguese in ('basic','good')`))
        .addColumn('updated_at', TS, (c) => c.notNull())
        .execute();
    },
    async down(db: Kysely<any>) {
      const s = db.schema;
      await s.dropTable('job_requirements').execute();
      await s.dropIndex('uq_company_checks_pending').execute();
      await s.dropIndex('idx_company_checks_company').execute();
      await s.dropIndex('idx_company_checks_queue').execute();
      await s.dropTable('company_checks').execute();
      await s.alterTable('companies').dropColumn('suspended_at').execute();
      await s.alterTable('companies').dropColumn('kind').execute();
      await s.dropIndex('uq_work_references_live').execute();
      await s.dropIndex('idx_work_references_user').execute();
      await s.dropTable('work_references').execute();
      await s.dropIndex('idx_document_views_share').execute();
      await s.dropTable('document_views').execute();
      await s.dropIndex('idx_document_shares_document').execute();
      await s.dropTable('document_shares').execute();
      await s.dropIndex('uq_document_requests_open').execute();
      await s.dropIndex('idx_document_requests_company').execute();
      await s.dropIndex('idx_document_requests_worker').execute();
      await s.dropTable('document_requests').execute();
      await s.dropIndex('uq_documents_kind').execute();
      await s.dropIndex('idx_documents_user').execute();
      await s.dropTable('documents').execute();
      await s.dropIndex('idx_verifications_hash').execute();
      await s.dropIndex('idx_verifications_queue').execute();
      await s.dropTable('verifications').execute();
      await s.dropIndex('idx_staff_audit_created').execute();
      await s.dropTable('staff_audit').execute();
      await s.dropIndex('idx_staff_sessions_staff').execute();
      await s.dropTable('staff_sessions').execute();
      await s.dropTable('staff_users').execute();
      await s.dropIndex('idx_private_files_delete').execute();
      await s.dropIndex('idx_private_files_claimed').execute();
      await s.dropIndex('idx_private_files_owner').execute();
      await s.dropTable('private_files').execute();
    },
  };

  return {
    async getMigrations() {
      return {
        '001_init': m001,
        '002_seed_groups': m002,
        '003_jobs_services': m003,
        '004_media_and_branching': m004,
        '005_video_size': m005,
        '006_mentions': m006,
        '007_tags_and_search': m007,
        '008_profile_and_cv': m008,
        '009_trust_and_papers': m009,
      };
    },
  };
}
