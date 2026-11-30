import { v7 } from 'uuid';

/**
 * UUIDv7: random but time-ordered. Sorting by id equals sorting by creation time,
 * so "cursor = id" pagination works the same on SQLite and PostgreSQL.
 */
export const newId = (): string => v7();
