import type { storyColors } from '@banglarmokh/contracts/constants';
import { Link as LinkIcon } from 'lucide-react';

type Color = (typeof storyColors)[number];

/** Fill colour of each text story (and of its round button when making one). */
export const STORY_COLOR_CLASS: Record<Color, string> = { green: 'bg-brand', coral: 'bg-accent-dark', blue: 'bg-tone-4-fg' };

/** The round green icon at the left of a link pill. */
export function LinkBubble() {
  return (
    <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-brand-tint text-brand">
      <LinkIcon size={17} strokeWidth={2.4} aria-hidden="true" />
    </span>
  );
}

/** Link name on top, address below. */
export function LinkText({ title, host }: { title: string; host: string }) {
  return (
    <span className="flex min-w-0 flex-col items-start">
      <span className="max-w-full truncate text-[14px] font-extrabold">{title}</span>
      <span className="max-w-full truncate text-[12px] text-muted">{host}</span>
    </span>
  );
}

/** The white pill that shows where a story link goes. In the viewer the same look is a button. */
export function LinkCard({ title, host }: { title: string; host: string }) {
  return (
    <div className="flex h-[52px] max-w-full items-center gap-2.5 rounded-[26px] bg-white pl-3 pr-[18px] text-ink shadow-float">
      <LinkBubble />
      <LinkText title={title} host={host} />
    </div>
  );
}
