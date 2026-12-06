import type { Post } from '@banglarmokh/contracts';
import { Check, CircleHelp } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Avatar } from '@/components/ui/Avatar';
import { cityLabel, relativeTime } from '@/lib/format';
import { paths } from '@/lib/paths';
import { useSession } from '@/lib/session';

/** Text of "Lisbon · 2 h · Public". */
export function usePostMeta(post: Post): string {
  const { t, i18n } = useTranslation();
  const time = relativeTime(post.createdAt, t, i18n.language);
  const audience = t(`common.audience.${post.audience}`);
  if (!post.city) return t('post.metaNoCity', { time, audience });
  return t('post.meta', { where: cityLabel(t, post.city), time, audience });
}

/** Picture, name, group and "Lisbon · 2 h · Public" at the top of a post. `trailing` is the small button on the right. */
export function PostAuthorRow({ post, trailing, flush = false }: { post: Post; trailing?: ReactNode; /** No padding of its own: the card around it has the padding (post page). */ flush?: boolean }) {
  const { t } = useTranslation();
  const meId = useSession((s) => s.me?.id);
  const meta = usePostMeta(post);
  return (
    <div className={flush ? 'flex items-center gap-2.5' : 'flex items-center gap-2.5 py-3 pl-3.5 pr-1.5'}>
      <Link to={paths.profile(post.author.id, meId)} aria-label={t('post.openProfile', { name: post.author.name })} className="flex-none">
        <Avatar user={post.author} size={42} />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-bold">
          <Link to={paths.profile(post.author.id, meId)}>{post.author.name}</Link>
          {post.group && (
            <>
              {' '}
              <span className="font-medium text-muted-2">{t('post.in')}</span> <Link to={paths.group(post.group.id)}>{post.group.name}</Link>
            </>
          )}
        </div>
        <div className="text-[12px] text-muted-2">{meta}</div>
      </div>
      {trailing ?? (flush ? null : <span className="w-3" aria-hidden="true" />)}
    </div>
  );
}

/**
 * "Ask for help" (blue), the topic (grey) and "Solved" (green). Nothing is drawn for a normal post.
 * On the feed (`feed`) the chips follow the home design: a solved question shows "Solved" first and no "Ask for help".
 */
export function PostBadges({ post, flush = false, feed = false }: { post: Post; flush?: boolean; /** The look of the home feed. */ feed?: boolean }) {
  const { t } = useTranslation();
  const isHelp = post.kind === 'help';
  const topic = post.topic ? t(`common.topics.${post.topic}`) : null;
  if (feed) {
    const ask = isHelp && !post.solved;
    if (!ask && !post.solved && !topic) return null;
    return (
      <div className="flex flex-wrap gap-1.5 px-3.5 pb-2.5">
        {post.solved && (
          <span className="flex h-7 items-center gap-[5px] rounded-chip bg-brand px-2.5 text-[12px] font-extrabold text-white">
            <Check size={14} strokeWidth={3} aria-hidden="true" />
            {t('post.solved')}
          </span>
        )}
        {ask && (
          <span className="flex h-7 items-center gap-[5px] rounded-chip bg-tone-4-bg px-2.5 text-[12px] font-extrabold text-tone-4-fg">
            <CircleHelp size={14} strokeWidth={2.4} aria-hidden="true" />
            {t('post.askBadge')}
          </span>
        )}
        {topic && <span className="flex h-7 items-center rounded-chip bg-page px-2.5 text-[12px] font-bold text-muted">{topic}</span>}
      </div>
    );
  }
  if (!isHelp && !post.solved) return null;
  return (
    <div className={flush ? 'mt-3 flex flex-wrap gap-1.5' : 'flex flex-wrap gap-1.5 px-3.5 pb-2.5'}>
      {isHelp && (
        <span className="flex h-7 items-center gap-[5px] rounded-chip bg-tone-4-bg px-2.5 text-[12px] font-extrabold text-tone-4-fg">
          <CircleHelp size={14} strokeWidth={2.4} aria-hidden="true" />
          {t('post.askBadge')}
        </span>
      )}
      {topic && <span className="flex h-7 items-center rounded-chip bg-page px-2.5 text-[12px] font-bold text-muted">{topic}</span>}
      {post.solved && (
        <span className="flex h-7 items-center gap-[5px] rounded-chip bg-brand px-2.5 text-[12px] font-extrabold text-white">
          <Check size={14} strokeWidth={3} aria-hidden="true" />
          {t('post.solved')}
        </span>
      )}
    </div>
  );
}
