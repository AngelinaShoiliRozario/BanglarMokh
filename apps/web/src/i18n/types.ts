/**
 * Turns every text in the English file into a plain `string`.
 * The Bangla and Portuguese files are typed with this, so a missing or extra key is a compile error
 * and nobody can ship a screen that is half translated by accident.
 */
export type Widen<T> = T extends string ? string : { [K in keyof T]: Widen<T[K]> };
