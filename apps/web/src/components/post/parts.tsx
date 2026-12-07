import type { Post } from '@banglarmokh/contracts';
import { Check, CircleHelp } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Avatar } from '@/components/ui/Avatar';
import { cn } from '@/lib/cn';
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

/**
 * The top of a post, drawn like Facebook's: a 40px picture, the name in semi-bold with the group after it, and a grey line
 * ("Lisbon · 2 h · Public") under it. `trailing` is the round button on the right (the three dots).
 */
export function PostAuthorRow({ post, trailing, className }: { post: Post; trailing?: ReactNode; className?: string }) {
  const { t } = useTranslation();
  const meId = useSession((s) => s.me?.id);
  const meta = usePostMeta(post);
  const profile = paths.profile(post.author.id, meId);
  return (
    <div className={cn('flex items-center gap-2.5 pb-2 pl-3 pr-2 pt-3', className)}>
      <Link to={profile} aria-label={t('post.openProfile', { name: post.author.name })} className="flex-none">
        <Avatar user={post.author} size={40} />
      </Link>
      <div className="min-w-0 flex-1">
        <h4 className="m-0 truncate text-[15px] font-semibold leading-5 text-ink">
          <Link to={profile}>{post.author.name}</Link>
          {post.group && (
            <>
              {' '}
              <span className="font-normal text-muted-2">{t('post.in')}</span> <Link to={paths.group(post.group.id)}>{post.group.name}</Link>
            </>
          )}
        </h4>
        <p className="m-0 truncate text-[13px] leading-[18px] text-muted-2">{meta}</p>
      </div>
      {trailing ?? <span className="w-1" aria-hidden="true" />}
    </div>
  );
}

/** One small label of a post. Round, 28px high, semi-bold 13px: the same shape for every kind, only the colour changes. */
const TAG = 'flex h-7 items-center gap-1 rounded-full px-2.5 text-[13px] font-semibold leading-none';

/**
 * The labels of a post, like the tags of a Facebook group post: "Solved" (green), "Ask for help" (blue) and the topic (grey).
 * Nothing is drawn for a normal post without a topic. A solved question shows "Solved" and no "Ask for help".
 */
export function PostBadges({ post, className }: { post: Post; className?: string }) {
  const { t } = useTranslation();
  const ask = post.kind === 'help' && !post.solved;
  const topic = post.topic ? t(`common.topics.${post.topic}`) : null;
  if (!ask && !post.solved && !topic) return null;
  return (
    <div className={cn('flex flex-wrap gap-1.5 px-3 pb-2', className)}>
      {post.solved && (
        <span className={cn(TAG, 'bg-brand-tint text-ptGreen-700')}>
          <Check size={14} strokeWidth={3} aria-hidden="true" />
          {t('post.solved')}
        </span>
      )}
      {ask && (
        <span className={cn(TAG, 'bg-tone-4-bg text-tone-4-fg')}>
          <CircleHelp size={14} strokeWidth={2.4} aria-hidden="true" />
          {t('post.askBadge')}
        </span>
      )}
      {topic && <span className={cn(TAG, 'bg-slate-200 text-ink')}>{topic}</span>}
    </div>
  );
}
