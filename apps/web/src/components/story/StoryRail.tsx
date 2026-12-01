import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Avatar } from '@/components/ui/Avatar';
import { useStoryRail } from '@/lib/api/hooks/stories';
import { cn } from '@/lib/cn';
import { paths } from '@/lib/paths';
import { firstName } from '@/lib/people';
import { useSession } from '@/lib/session';

/** The row of round stories at the top of the feed. The first one is "Your story". */
export function StoryRail() {
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const { data } = useStoryRail();
  if (!me) return null;

  const items = data?.items ?? [];
  const mine = items.find((i) => i.author.id === me.id);
  const others = items.filter((i) => i.author.id !== me.id);

  return (
    <section aria-label={t('feed.storiesLabel')} className="bg-white pb-3 pt-3.5">
      <ul className="no-scrollbar m-0 flex list-none gap-3 overflow-x-auto px-4">
        <li className="flex-none">
          <Link to={mine ? paths.stories(me.id) : paths.newStory} aria-label={mine ? t('feed.yourStory') : t('feed.addStory')} className="flex w-[66px] flex-col items-center gap-1.5">
            {mine ? (
              <Ring unseen={mine.hasUnseen}>
                <Avatar user={me} size={53} />
              </Ring>
            ) : (
              <span className="relative flex">
                <Avatar user={me} size={64} />
                <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full border-[3px] border-white bg-brand text-white">
                  <Plus size={12} strokeWidth={3.2} />
                </span>
              </span>
            )}
            <span className="w-full truncate text-center text-[12px] font-semibold">{t('feed.yourStory')}</span>
          </Link>
        </li>
        {others.map((item) => (
          <li key={item.author.id} className="flex-none">
            <Link to={paths.stories(item.author.id)} aria-label={t('feed.storyOf', { name: item.author.name })} className="flex w-[66px] flex-col items-center gap-1.5">
              <Ring unseen={item.hasUnseen}>
                <Avatar user={item.author} size={53} />
              </Ring>
              <span className="w-full truncate text-center text-[12px] font-semibold">{firstName(item.author.name)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The ring around a story picture: green while there is something new, grey once everything was seen. */
function Ring({ unseen, children }: { unseen: boolean; children: ReactNode }) {
  return <span className={cn('flex h-16 w-16 items-center justify-center rounded-full border-[2.5px]', unseen ? 'border-brand' : 'border-ring')}>{children}</span>;
}
