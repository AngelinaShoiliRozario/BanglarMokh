import { z } from 'zod';
import { citySchema, idSchema, pageQuerySchema, tagInfoSchema } from './common.js';
import { postSearchSorts, postSearchTypes, postSearchWhens, searchTabs, searchTotalCap } from './constants.js';
import { jobCategorySchema, jobSchema, serviceCategorySchema, serviceSchema } from './marketplace.js';
import { postSchema } from './content.js';
import { groupSchema } from './social.js';
import { userBriefSchema } from './users.js';

/* ============================================================================================
 * Tags and the search page (Change 5).
 * Posts have no title, so search looks in the post text and in the tags. Every answer about posts uses the same
 * "who can see this post" rule as the feed: never a private group, never a friends-only post of a stranger.
 * ========================================================================================== */

/** What the person typed in the search box. "#room" is a tag search; "room" looks in words and tags. */
const searchTextSchema = z.string().trim().min(1).max(60);

/* ---------- tags ---------- */

export const tagSuggestQuerySchema = z.object({ q: z.string().trim().max(31).default('') });
export const tagSuggestionSchema = tagInfoSchema.extend({ posts: z.number().int() });
export const tagSuggestionsSchema = z.object({ items: z.array(tagSuggestionSchema) });

/** "Trending" counts different people, not posts: one person who writes #job ten times counts once. `posts` is for show only. */
export const trendingTagSchema = tagInfoSchema.extend({ people: z.number().int(), posts: z.number().int() });
export const trendingTagsSchema = z.object({ items: z.array(trendingTagSchema) });

export const tagLookupQuerySchema = z.object({ name: z.string().trim().min(1).max(31) });
/** The page of one tag. `hidden` means staff or enough reports hid it: it then shows no posts. null = nobody has used this tag yet. */
export const tagPageSchema = z.object({
  tag: z.object({ id: idSchema, name: z.string(), label: z.string(), hidden: z.boolean(), posts: z.number().int() }).nullable(),
});
export type TagPage = z.infer<typeof tagPageSchema>;

/* ---------- the search tabs ---------- */

export { postSearchSorts, postSearchTypes, postSearchWhens, searchTabs, searchTotalCap };
export const searchTabSchema = z.enum(searchTabs);
export type SearchTab = z.infer<typeof searchTabSchema>;

export const searchPostsQuerySchema = pageQuerySchema.extend({
  q: searchTextSchema,
  city: citySchema.optional(),
  type: z.enum(postSearchTypes).default('all'),
  when: z.enum(postSearchWhens).default('any'),
  sort: z.enum(postSearchSorts).default('newest'),
});
export type SearchPostsQuery = z.infer<typeof searchPostsQuerySchema>;

export const searchPostsResultSchema = z.object({
  items: z.array(postSchema),
  nextCursor: z.string().nullable(),
  total: z.number().int(),
  /** When the search was "#room": the page of that tag (so the screen can show its name, its Report button and "hidden"). */
  tag: tagPageSchema.shape.tag,
});

export const searchPeopleQuerySchema = z.object({ q: searchTextSchema, city: citySchema.optional() });
export const searchPeopleResultSchema = z.object({ items: z.array(userBriefSchema), total: z.number().int() });

export const searchGroupsQuerySchema = z.object({ q: searchTextSchema });
export const searchGroupsResultSchema = z.object({ items: z.array(groupSchema), total: z.number().int() });

export const searchJobsQuerySchema = pageQuerySchema.extend({
  q: searchTextSchema,
  city: citySchema.optional(),
  category: jobCategorySchema.optional(),
  /** Only jobs where the employer gives housing. */
  housing: z.enum(['true']).optional(),
  /** At least this much money a month, in euros. Read from the pay the employer wrote, so a job without a clear monthly pay is not found by this filter. */
  payMin: z.coerce.number().int().min(0).max(20000).optional(),
});
export const searchJobsResultSchema = z.object({ items: z.array(jobSchema), nextCursor: z.string().nullable(), total: z.number().int() });

export const searchServicesQuerySchema = pageQuerySchema.extend({
  q: searchTextSchema,
  city: citySchema.optional(),
  category: serviceCategorySchema.optional(),
});
export const searchServicesResultSchema = z.object({ items: z.array(serviceSchema), nextCursor: z.string().nullable(), total: z.number().int() });

/** "Top": a few of each kind, so one search shows the best of everything. */
export const searchTopQuerySchema = z.object({ q: searchTextSchema });
export const searchTopResultSchema = z.object({
  tag: tagPageSchema.shape.tag,
  posts: z.array(postSchema),
  people: z.array(userBriefSchema),
  groups: z.array(groupSchema),
  jobs: z.array(jobSchema),
  services: z.array(serviceSchema),
});
export type SearchTopResult = z.infer<typeof searchTopResultSchema>;

export type TagSuggestion = z.infer<typeof tagSuggestionSchema>;
export type TrendingTag = z.infer<typeof trendingTagSchema>;
export type SearchPostsResult = z.infer<typeof searchPostsResultSchema>;
export type SearchPeopleResult = z.infer<typeof searchPeopleResultSchema>;
export type SearchGroupsResult = z.infer<typeof searchGroupsResultSchema>;
export type SearchJobsResult = z.infer<typeof searchJobsResultSchema>;
export type SearchServicesResult = z.infer<typeof searchServicesResultSchema>;
export type PostSearchType = (typeof postSearchTypes)[number];
export type PostSearchWhen = (typeof postSearchWhens)[number];
export type PostSearchSort = (typeof postSearchSorts)[number];
