import { sql, type RawBuilder } from 'kysely';

/**
 * Safe building blocks for "this text contains that word" searches.
 *
 * What a person types in the search box is NEVER put into the SQL text: it travels as a parameter. On top of that, the signs that
 * have a meaning inside LIKE ("%", "_" and "\") are escaped, so a search for "100%" looks for the letters "100%" and a search for "%"
 * cannot match everything. Always used together with ESCAPE '\'. The column names are fixed names in our own code, never user input.
 */
export const likeEscape = (s: string): string => s.replace(/[\\%_]/g, '\\$&');

/** The column contains the word (the column is compared as it is stored). */
export const contains = (column: string, word: string): RawBuilder<boolean> =>
  sql<boolean>`${sql.ref(column)} LIKE ${`%${likeEscape(word)}%`} ESCAPE '\\'`;

/** The column contains the word, without caring about capital letters. `word` must already be lower case. */
export const lowerContains = (column: string, word: string): RawBuilder<boolean> =>
  sql<boolean>`lower(${sql.ref(column)}) LIKE ${`%${likeEscape(word)}%`} ESCAPE '\\'`;

/** The column starts with the prefix. */
export const startsWith = (column: string, prefix: string): RawBuilder<boolean> =>
  sql<boolean>`${sql.ref(column)} LIKE ${`${likeEscape(prefix)}%`} ESCAPE '\\'`;

/** The column has a word that starts with the prefix ("ahmed" finds "Rafi Ahmed"). The column must be stored lower case. */
export const hasWordStartingWith = (column: string, prefix: string): RawBuilder<boolean> =>
  sql<boolean>`(${sql.ref(column)} LIKE ${`${likeEscape(prefix)}%`} ESCAPE '\\' OR ${sql.ref(column)} LIKE ${`% ${likeEscape(prefix)}%`} ESCAPE '\\')`;
