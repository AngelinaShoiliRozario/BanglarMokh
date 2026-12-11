import type { TagInfo } from '@banglarmokh/contracts';
import { checkTag, maxTags, normalizeTag, tagPlaces, type TagProblem } from '@banglarmokh/contracts/tags';

/**
 * Tags in the app (Change 5). "What is a tag" is decided in ONE place, packages/contracts/src/tags.ts, which the API uses too.
 * This file only adds what a screen needs on top: reading tags from a text, joining the tags of the Tags box with the tags written in the
 * text, and the words to show when a tag is not usable. The server checks every tag again; nothing here is trusted.
 */
export { maxTags, normalizeTag };

/** Why a typed word was not added. Same reasons as the shared rule, plus two that only the box can know. */
export type TagReason = TagProblem | 'duplicate' | 'full';

export type TypedTag = { ok: true; tag: TagInfo } | { ok: false; reason: TagReason };

/** Checks one word typed or pasted in the Tags box. `taken` = the standard names of all tags the post has already (box + text). */
export function readTypedTag(raw: string, taken: ReadonlySet<string>): TypedTag {
  const found = checkTag(raw);
  if (!found.ok) return { ok: false, reason: found.reason };
  if (taken.has(found.name)) return { ok: false, reason: 'duplicate' };
  if (taken.size >= maxTags) return { ok: false, reason: 'full' };
  return { ok: true, tag: { name: found.name, label: found.label } };
}

/** The tags written inside a text ("#room"), each once, in the order they first appear. The label is the word as it was first written. */
export function tagsInText(text: string): TagInfo[] {
  if (!text.includes('#')) return [];
  const seen = new Set<string>();
  const out: TagInfo[] = [];
  for (const p of tagPlaces(text)) {
    if (seen.has(p.name)) continue;
    seen.add(p.name);
    out.push({ name: p.name, label: p.label });
  }
  return out;
}

export interface PostTags {
  /** The tags of the Tags box (the person can remove these). */
  chosen: TagInfo[];
  /** Tags that are only in the text (the person removes them by changing the text). */
  fromText: TagInfo[];
  /** Everything the post will have: the Tags box first, then the text. This is what counts against the limit of 5. */
  all: TagInfo[];
  /** The standard names of `all`. */
  names: Set<string>;
}

/** The Tags box and the text together, each tag once. */
export function joinTags(chosen: readonly TagInfo[], text: string): PostTags {
  const names = new Set(chosen.map((t) => t.name));
  const fromText = tagsInText(text).filter((t) => !names.has(t.name));
  const all = [...chosen, ...fromText];
  return { chosen: [...chosen], fromText, all, names: new Set(all.map((t) => t.name)) };
}

/**
 * The old six topics and the tag each one became (migration 007 does the same for old posts).
 * "other" has no tag. An old link such as /post/new?topic=housing opens with #room already chosen.
 */
const OLD_TOPIC_TAG: Readonly<Record<string, string | null>> = {
  papers: 'papers',
  housing: 'room',
  health: 'health',
  work: 'job',
  language: 'language',
  other: null,
};

export function tagForOldTopic(topic: string | null | undefined): string | null {
  if (!topic || !Object.hasOwn(OLD_TOPIC_TAG, topic)) return null;
  return OLD_TOPIC_TAG[topic] ?? null;
}

/** A tag word from an address (?tag=nif) as a tag, or null when it is not usable. */
export function tagFromParam(raw: string | null): TagInfo | null {
  if (!raw) return null;
  const found = checkTag(raw);
  return found.ok ? { name: found.name, label: found.label } : null;
}

/** Text to show for a tag: "#room". The label is the word as it was first written ("#Room"). */
export const hashLabel = (tag: Pick<TagInfo, 'label'>): string => `#${tag.label}`;

/** The text for a search box when a tag is opened ("#room"). Always the standard name, so every link to one tag is the same address. */
export const tagQuery = (name: string): string => `#${name}`;
