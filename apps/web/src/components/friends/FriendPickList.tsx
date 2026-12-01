import type { Friend } from '@banglarmokh/contracts';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Avatar } from '@/components/ui/Avatar';
import { cn } from '@/lib/cn';
import { cityLabel } from '@/lib/format';

interface FriendPickListProps {
  friends: readonly Friend[];
  /** Give this to allow picking many people (checkboxes). Leave it out to pick one person. */
  selected?: ReadonlySet<string>;
  /** People who cannot be picked (for example already in the group). */
  disabled?: ReadonlySet<string>;
  onPick: (friend: Friend) => void;
  label: string;
  className?: string;
}

/** A list of friends to choose from: used for "New group", "Add members" and "New message". */
export function FriendPickList({ friends, selected, disabled, onPick, label, className }: FriendPickListProps) {
  const { t } = useTranslation();
  const multi = selected !== undefined;
  return (
    <ul role={multi ? 'group' : undefined} aria-label={label} className={cn('m-0 list-none p-0', className)}>
      {friends.map((f) => {
        const on = selected?.has(f.user.id) ?? false;
        const off = disabled?.has(f.user.id) ?? false;
        return (
          <li key={f.user.id}>
            <button
              type="button"
              role={multi ? 'checkbox' : undefined}
              aria-checked={multi ? on : undefined}
              disabled={off}
              onClick={() => onPick(f)}
              className="flex w-full items-center gap-3 rounded-[14px] p-2 text-left active:bg-page disabled:opacity-50"
            >
              <Avatar user={f.user} size={48} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-[15px] font-bold">{f.user.name}</span>
                {f.user.city && <span className="truncate text-[13px] text-muted">{cityLabel(t, f.user.city)}</span>}
              </span>
              {multi && (
                <span
                  aria-hidden="true"
                  className={cn('flex h-[26px] w-[26px] flex-none items-center justify-center rounded-full border-2', on ? 'border-brand bg-brand' : 'border-ring bg-white')}
                >
                  {on && <Check size={14} strokeWidth={3} className="text-white" />}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
