import type { Group } from '@banglarmokh/contracts';
import type { TFunction } from 'i18next';

/** The eight groups that come with the app. They have translated names; any other group shows the name from the server. */
type Known = 'lisbon' | 'porto' | 'algarve' | 'alentejo' | 'papers' | 'housing' | 'health' | 'portuguese';

export function groupName(t: TFunction, g: Pick<Group, 'slug' | 'name'>): string {
  return t(`groups.names.${g.slug as Known}`, { defaultValue: g.name });
}

export function groupAbout(t: TFunction, g: Pick<Group, 'slug' | 'about'>): string {
  return t(`groups.abouts.${g.slug as Known}`, { defaultValue: g.about });
}

/** "City group · Lisbon" */
export function groupMeta(t: TFunction, g: Pick<Group, 'slug' | 'about' | 'kind'>): string {
  const kind = t(`groups.kind.${g.kind}`);
  const about = groupAbout(t, g);
  return about ? `${kind} · ${about}` : kind;
}

/**
 * The colour of a group badge. The eight groups that come with the app get the colours of the design
 * (Lisbon green, Porto blue, Algarve warm yellow, ...). Any other group keeps the colour number from the server.
 */
const DESIGN_TONE: Record<Known, number> = { lisbon: 5, porto: 4, algarve: 0, alentejo: 2, papers: 1, housing: 3, health: 2, portuguese: 5 };

export function groupTone(g: Pick<Group, 'slug' | 'tone'>): number {
  return DESIGN_TONE[g.slug as Known] ?? g.tone;
}
