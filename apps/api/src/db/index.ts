import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import { connect, migrateToLatest } from './sql/connection.js';
import type { DB } from './sql/schema.js';
import { createAuthRepo } from './sql/repos/auth.js';
import { createBlocksRepo } from './sql/repos/blocks.js';
import { createChatsRepo } from './sql/repos/chats.js';
import { createChecksRepo } from './sql/repos/checks.js';
import { createCompaniesRepo } from './sql/repos/companies.js';
import { createCvRepo } from './sql/repos/cv.js';
import { createJobsRepo } from './sql/repos/jobs.js';
import { createMentionsRepo } from './sql/repos/mentions.js';
import { createMarketplaceRepo } from './sql/repos/marketplace.js';
import { createServicesRepo } from './sql/repos/services.js';
import { createFriendsRepo } from './sql/repos/friends.js';
import { createGroupsRepo } from './sql/repos/groups.js';
import { createNotificationsRepo } from './sql/repos/notifications.js';
import { createPapersRepo } from './sql/repos/papers.js';
import { createPostsRepo } from './sql/repos/posts.js';
import { createPrivateFilesRepo } from './sql/repos/private-files.js';
import { createProfileRepo } from './sql/repos/profile.js';
import { createReactionsRepo } from './sql/repos/reactions.js';
import { createRepliesRepo } from './sql/repos/replies.js';
import { createReportsRepo } from './sql/repos/reports.js';
import { createStaffRepo } from './sql/repos/staff.js';
import { createStoriesRepo } from './sql/repos/stories.js';
import { createTagsRepo } from './sql/repos/tags.js';
import { createUploadsRepo } from './sql/repos/uploads.js';
import { createUsersRepo } from './sql/repos/users.js';
import { createVerificationRepo } from './sql/repos/verification.js';

export type { UserRow } from './sql/repos/users.js';
export type { PostMediaRow, PostRow } from './sql/repos/posts.js';
export type { ReplyRow } from './sql/repos/replies.js';
export type { MentionCandidate, MentionRow } from './sql/repos/mentions.js';
export type { TagRow, TagUsage, TrendingRow } from './sql/repos/tags.js';
export type { PostSearch } from './sql/repos/posts.js';
export type { StoryRow } from './sql/repos/stories.js';
export type { GroupRow } from './sql/repos/groups.js';
export type { ConversationRow, ListRow, MemberRow, MessageRow, PreviewRow } from './sql/repos/chats.js';
export type { NotificationRow } from './sql/repos/notifications.js';
export type { ApplicantRow, ApplicationDetail, JobRow, QuestionRow } from './sql/repos/jobs.js';
export type { BookingRow, ServiceRow } from './sql/repos/services.js';
export type { CompanyRow } from './sql/repos/companies.js';
export type { CvRow } from './sql/repos/cv.js';
export type { CvLinkRow, TrainingRow, WorkRow } from './sql/repos/profile.js';
export type { PrivateFileRow } from './sql/repos/private-files.js';
export type { DocumentRow, RequestRow, ShareRow } from './sql/repos/papers.js';
export type { VerificationRow } from './sql/repos/verification.js';
export type { CompanyCheckRow, JobRequirementsRow, ReferenceRow } from './sql/repos/checks.js';
export type { StaffRow } from './sql/repos/staff.js';
export type { ReactionKind } from './sql/repos/reactions.js';
export { directKey } from './sql/repos/chats.js';

/** All the data access the app needs. Services only ever talk to this. */
export function createRepos(db: Kysely<DB>) {
  return {
    users: createUsersRepo(db),
    auth: createAuthRepo(db),
    uploads: createUploadsRepo(db),
    posts: createPostsRepo(db),
    replies: createRepliesRepo(db),
    mentions: createMentionsRepo(db),
    tags: createTagsRepo(db),
    reactions: createReactionsRepo(db),
    stories: createStoriesRepo(db),
    friends: createFriendsRepo(db),
    blocks: createBlocksRepo(db),
    groups: createGroupsRepo(db),
    chats: createChatsRepo(db),
    notifications: createNotificationsRepo(db),
    reports: createReportsRepo(db),
    companies: createCompaniesRepo(db),
    jobs: createJobsRepo(db),
    services: createServicesRepo(db),
    cvs: createCvRepo(db),
    profile: createProfileRepo(db),
    marketplace: createMarketplaceRepo(db),
    privateFiles: createPrivateFilesRepo(db),
    papers: createPapersRepo(db),
    verification: createVerificationRepo(db),
    checks: createChecksRepo(db),
    staff: createStaffRepo(db),
  };
}
export type Repos = ReturnType<typeof createRepos>;

export type Database = Repos & {
  dialect: 'sqlite' | 'postgres';
  /**
   * Run several writes as ONE all-or-nothing step.
   * Inside the callback use ONLY the `tx` repos you are given, never the outer ones.
   */
  transaction<T>(fn: (tx: Repos) => Promise<T>): Promise<T>;
  /** Cheap health check for /readyz. */
  ping(): Promise<void>;
  migrate(): Promise<string[]>;
  close(): Promise<void>;
};

/**
 * Open the database named by DATABASE_URL.
 * To move from SQLite to PostgreSQL you change the URL. That is the whole switch.
 */
export function createDatabase(databaseUrl: string): Database {
  const conn = connect(databaseUrl);
  return {
    ...createRepos(conn.kysely),
    dialect: conn.dialect,
    transaction: <T>(fn: (tx: Repos) => Promise<T>) => conn.kysely.transaction().execute((trx) => fn(createRepos(trx))),
    ping: async () => {
      await sql`SELECT 1`.execute(conn.kysely);
    },
    migrate: () => migrateToLatest(conn.kysely, conn.dialect),
    close: () => conn.close(),
  };
}
