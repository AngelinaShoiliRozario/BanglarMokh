import type { UserBrief } from '@banglarmokh/contracts';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Avatar } from '@/components/ui/Avatar';
import { cn } from '@/lib/cn';

/** The id of one row of the list. The comment box points to the chosen row with it (`aria-activedescendant`). */
export const mentionOptionId = (listId: string, index: number): string => `${listId}-option-${index}`;

interface MentionListProps {
  /** The id the comment box points to with `aria-controls`. */
  id: string;
  people: readonly UserBrief[];
  /** Which row is chosen (the one Enter picks). */
  highlight: number;
  onHover: (index: number) => void;
  onPick: (user: UserBrief) => void;
}

/**
 * The people the writer can mention, as a list above the comment box: a picture, the name and the city. A row is 48px tall (a
 * finger fits). The list is small (up to 8 people) and scrolls inside itself when the screen is short, so it never covers the box.
 * A tap on a row does not take the cursor out of the comment box: the mouse-down is stopped, so the keyboard stays open.
 */
export function MentionList({ id, people, highlight, onHover, onPick }: MentionListProps) {
  const { t } = useTranslation();
  return (
    <ul
      id={id}
      role="listbox"
      aria-label={t('post.mentions.listLabel')}
      onMouseDown={(e) => e.preventDefault()}
      className="m-0 max-h-[200px] list-none overflow-y-auto overscroll-contain rounded-2xl border border-line-2 bg-white p-1 shadow-pop"
    >
      {people.map((person, i) => (
        <li
          key={person.id}
          id={mentionOptionId(id, i)}
          role="option"
          aria-selected={i === highlight}
          onMouseMove={() => onHover(i)}
          onClick={() => onPick(person)}
          className={cn('flex min-h-12 cursor-pointer items-center gap-2.5 rounded-xl px-2', i === highlight && 'bg-brand-tint')}
        >
          <Avatar user={person} size={32} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-semibold leading-5 text-ink">{person.name}</span>
            {person.city && <span className="block truncate text-[12px] leading-4 text-muted-2">{person.city}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** One line of help where the list would be: "No one found", "You can mention up to 5 people". */
export function MentionHint({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="m-0 rounded-2xl border border-line-2 bg-white px-3 py-2.5 text-[13px] leading-[18px] text-muted shadow-pop">
      {children}
    </p>
  );
}
