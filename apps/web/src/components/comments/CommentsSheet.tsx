import type { Post } from '@banglarmokh/contracts';
import { useTranslation } from 'react-i18next';
import { Sheet } from '@/components/ui/Sheet';
import { ErrorState } from '@/components/ui/States';
import { useSession } from '@/lib/session';
import { CommentComposer, CommentList, useComments } from './Comments';
import { CommentSkeleton } from './CommentSkeleton';

interface CommentsSheetProps {
  /** The post whose comments are shown. `null` keeps the panel closed. */
  post: Post | null;
  onClose: () => void;
  /** Put the cursor in the comment box when the panel opens (the "Comment" button). The count line opens it without the keyboard. */
  write?: boolean;
}

/**
 * The comments of one post and nothing else, like Facebook: a panel that rises from the bottom with the comments,
 * "Reply" under each one, and the comment bar at the bottom. The post itself is not repeated here; a tap on its photos opens the post page.
 */
export function CommentsSheet({ post, onClose, write = false }: CommentsSheetProps) {
  const { t } = useTranslation();
  return (
    <Sheet open={post !== null} onClose={onClose} title={t('post.comments.title')} bare>
      {post && <CommentsBody post={post} write={write} />}
    </Sheet>
  );
}

function CommentsBody({ post, write }: { post: Post; write: boolean }) {
  const { t } = useTranslation();
  const meId = useSession((s) => s.me?.id);
  const c = useComments(post);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div aria-hidden="true" className="flex h-11 flex-none items-center border-b border-line-2 pl-4 pr-16 text-[17px] font-bold text-ink">
        {t('post.comments.title')}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-6 pt-3">
        {c.replies.isPending && <CommentSkeleton />}
        {c.replies.isError && <ErrorState error={c.replies.error} onRetry={() => void c.replies.refetch()} />}
        {c.replies.isSuccess && c.threads.length === 0 && <p className="m-0 px-6 py-10 text-center text-[15px] text-muted">{t('post.comments.none')}</p>}
        {c.threads.length > 0 && meId && (
          <CommentList post={post} threads={c.threads} meId={meId} open={c.open} onToggle={c.toggle} onReply={c.setTarget} focusId={c.focusId} />
        )}
      </div>
      <CommentComposer post={post} target={c.target} onClearTarget={c.clearTarget} onSent={c.onSent} autoFocus={write} />
    </div>
  );
}
