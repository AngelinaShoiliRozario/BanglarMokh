import type { Post, Reply } from '@banglarmokh/contracts';
import { SendHorizontal, ThumbsUp } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Avatar } from '@/components/ui/Avatar';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { toast } from '@/components/ui/Toast';
import { useCreateReply, useMarkSolution, useReplies, useToggleHelpful } from '@/lib/api/hooks/posts';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { relativeTime } from '@/lib/format';
import { paths } from '@/lib/paths';
import { useReducedMotion } from '@/lib/motion';
import { ancestorIds, buildThreads, replyCount, type Thread } from '@/lib/replies';
import { useSession } from '@/lib/session';

/** Who the next comment is an answer to. `prefill` is the "@Name " that starts a reply to a last-level reply. */
export interface ReplyTarget {
  id: string;
  name: string;
  prefill: string;
}

/** Which threads are open ("View 3 replies" was tapped). A thread that just got a reply is opened by the screen. */
export function useOpenThreads() {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = useCallback((id: string) => setOpen((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  }), []);
  const reveal = useCallback((ids: readonly string[]) => setOpen((prev) => new Set([...prev, ...ids])), []);
  return { open, toggle, reveal };
}

const NO_REPLIES: Reply[] = [];

/** Everything a comments screen needs: the threads, which ones are open, who is being answered, and what to do after sending. */
export function useComments(post: Post) {
  const replies = useReplies(post.id);
  const items = replies.data?.items ?? NO_REPLIES;
  const help = post.kind === 'help';
  const threads = useMemo(() => buildThreads(items, help), [items, help]);
  const { open, toggle, reveal } = useOpenThreads();
  const [target, setTarget] = useState<ReplyTarget | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const onSent = useCallback(
    (reply: Reply) => {
      // Open the thread the new reply lives in, so the person sees it at once.
      reveal(ancestorIds([...items, reply], reply.id));
      setFocusId(reply.id);
    },
    [items, reveal],
  );
  const clearTarget = useCallback(() => setTarget(null), []);
  return { replies, items, threads, open, toggle, target, setTarget, clearTarget, onSent, focusId };
}

/** Facebook's comment sizes: a 32px picture for a comment, 24px for a reply, a grey bubble with round corners. */
const AVATAR = [32, 24, 24] as const;
const INDENT = ['ml-10', 'ml-8', 'ml-8'] as const;

interface ListProps {
  post: Post;
  threads: readonly Thread[];
  meId: string;
  open: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onReply: (target: ReplyTarget) => void;
  /** The comment that was just written: it scrolls into view. */
  focusId?: string | null;
  className?: string;
}

/** The comments of a post as Facebook draws them: a bubble per comment, "Helpful · Reply" under it, replies indented below. */
export function CommentList({ post, threads, meId, open, onToggle, onReply, focusId, className }: ListProps) {
  return (
    <ul className={cn('m-0 flex list-none flex-col gap-3 p-0', className)}>
      {threads.map((thread) => (
        <CommentRow key={thread.reply.id} thread={thread} post={post} meId={meId} level={0} open={open} onToggle={onToggle} onReply={onReply} focusId={focusId} />
      ))}
    </ul>
  );
}

interface RowProps extends Omit<ListProps, 'threads' | 'className'> {
  thread: Thread;
  level: number;
}

function CommentRow({ thread, post, meId, level, open, onToggle, onReply, focusId }: RowProps) {
  const { t, i18n } = useTranslation();
  const { reply } = thread;
  const helpful = useToggleHelpful(post.id);
  const mark = useMarkSolution(post.id);
  const [confirm, setConfirm] = useState(false);
  const row = useRef<HTMLLIElement>(null);
  const calm = useReducedMotion();
  const isHelp = post.kind === 'help';
  const mine = reply.author.id === meId;
  const canMark = isHelp && post.author.id === meId && !post.solved && !mine && reply.depth === 0;
  const total = replyCount(thread);
  const isOpen = open.has(reply.id);
  const size = AVATAR[Math.min(level, AVATAR.length - 1)]!;
  const indent = INDENT[Math.min(level, INDENT.length - 1)]!;
  const profile = paths.profile(reply.author.id, meId);

  // The comment you just wrote scrolls into view (instantly when the phone asks for less movement).
  const isNew = focusId === reply.id;
  useEffect(() => {
    if (isNew) row.current?.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
  }, [isNew, calm]);

  // A reply to a reply that is already at the last level starts with the name, so everyone can see who is being answered.
  const target: ReplyTarget = { id: reply.id, name: reply.author.name, prefill: reply.depth >= 2 ? `@${reply.author.name} ` : '' };

  return (
    <li ref={row}>
      <div className="flex items-start gap-2">
        <Link to={profile} aria-label={t('post.openProfile', { name: reply.author.name })} className="flex-none">
          <Avatar user={reply.author} size={size} />
        </Link>
        <div className="min-w-0 flex-1">
          {reply.isSolution && (
            <span className="mb-1 flex h-6 w-fit items-center rounded-md bg-brand-tint px-2 text-[12px] font-semibold uppercase text-ptGreen-700">{t('post.detail.solution')}</span>
          )}
          <div className={cn('relative inline-block max-w-full rounded-[18px] px-3 py-2', reply.isSolution ? 'bg-brand-tint' : 'bg-page')}>
            <Link to={profile} className="block text-[13px] font-semibold leading-4 text-ink">
              {reply.author.name}
              {mine && <span className="ml-1 font-normal text-muted-2">{t('post.detail.youTag')}</span>}
            </Link>
            <p className="m-0 whitespace-pre-wrap break-words text-[15px] leading-5 text-ink">{reply.text}</p>
            {reply.helpfulCount > 0 && (
              <span
                role="img"
                aria-label={t('common.count.helpful', { count: reply.helpfulCount })}
                className="absolute -bottom-2 -right-2 flex h-5 items-center gap-1 rounded-full bg-white px-1.5 text-[12px] font-semibold text-muted shadow-pop"
              >
                <span aria-hidden="true" className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-ptGreen-600 text-white">
                  <ThumbsUp size={8} strokeWidth={3} fill="currentColor" />
                </span>
                <span aria-hidden="true">{reply.helpfulCount}</span>
              </span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 px-3 text-[12px] font-semibold text-muted-2">
            <button
              type="button"
              aria-pressed={reply.viewerHelpful}
              onClick={() => helpful.mutate({ replyId: reply.id, helpful: reply.viewerHelpful })}
              className={cn('flex h-7 items-center', reply.viewerHelpful && 'text-ptGreen-600')}
            >
              {t('post.helpful')}
            </button>
            <button type="button" aria-label={t('post.comments.replyAria', { name: reply.author.name })} onClick={() => onReply(target)} className="flex h-7 items-center">
              {t('post.comments.reply')}
            </button>
            <span className="font-normal">{relativeTime(reply.createdAt, t, i18n.language)}</span>
            {canMark && (
              <button type="button" onClick={() => setConfirm(true)} className="flex h-7 items-center text-ptGreen-600">
                {t('post.detail.markSolution')}
              </button>
            )}
            {!mine && (
              <Link to={paths.report('reply', reply.id)} className="flex h-7 items-center font-normal">
                {t('post.detail.reportReply')}
              </Link>
            )}
          </div>
        </div>
      </div>

      {total > 0 && !isOpen && (
        <button type="button" aria-expanded={false} onClick={() => onToggle(reply.id)} className={cn('mt-0.5 flex h-8 items-center gap-2 text-[13px] font-semibold text-muted-2', indent)}>
          <span aria-hidden="true" className="h-px w-6 bg-line-2" />
          {t('post.comments.viewReplies', { count: total })}
        </button>
      )}
      {total > 0 && isOpen && (
        <>
          <ul className={cn('m-0 mt-2 flex list-none flex-col gap-3 p-0', indent)}>
            {thread.children.map((child) => (
              <CommentRow key={child.reply.id} thread={child} post={post} meId={meId} level={level + 1} open={open} onToggle={onToggle} onReply={onReply} focusId={focusId} />
            ))}
          </ul>
          {level === 0 && (
            <button type="button" aria-expanded onClick={() => onToggle(reply.id)} className={cn('mt-0.5 flex h-8 items-center text-[13px] font-semibold text-muted-2', indent)}>
              {t('post.comments.hideReplies')}
            </button>
          )}
        </>
      )}

      <ConfirmSheet
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t('post.detail.confirmTitle')}
        body={t('post.detail.confirmBody', { name: reply.author.name })}
        confirm={t('post.detail.confirmYes')}
        busy={mark.isPending}
        onConfirm={() =>
          mark.mutate(reply, {
            onSuccess: () => setConfirm(false),
            onError: (e) => {
              setConfirm(false);
              toast.error(errorText(e));
            },
          })
        }
      />
    </li>
  );
}

interface ComposerProps {
  post: Post;
  target: ReplyTarget | null;
  onClearTarget: () => void;
  onSent: (reply: Reply) => void;
  /** Put the cursor in the box when it appears (the Comment button of a post). */
  autoFocus?: boolean;
  inputId?: string;
  className?: string;
}

/** Facebook's comment bar: your picture, a round box, and a send button. Under it appears "Replying to Name" when you answer a comment. */
export function CommentComposer({ post, target, onClearTarget, onSent, autoFocus = false, inputId, className }: ComposerProps) {
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const create = useCreateReply(post.id);
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const lastPrefill = useRef('');

  // Tapping "Reply" moves the cursor into the box (and starts it with "@Name " when needed) without losing what was already typed.
  useEffect(() => {
    if (!target) return;
    setText((prev) => (prev.trim() === '' || prev === lastPrefill.current ? target.prefill : prev));
    lastPrefill.current = target.prefill;
    input.current?.focus();
  }, [target]);

  if (!me) return null;
  const clean = text.trim();
  const placeholder = target ? t('post.comments.replyPlaceholder', { name: target.name }) : post.kind === 'help' ? t('post.detail.replyPlaceholder') : t('post.commentPlaceholder');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!clean || create.isPending) return;
    create.mutate(
      { text: clean, ...(target ? { parentId: target.id } : {}) },
      {
        onSuccess: (reply) => {
          setText('');
          lastPrefill.current = '';
          onClearTarget();
          onSent(reply);
        },
        onError: (error) => toast.error(errorText(error)),
      },
    );
  };

  return (
    <form onSubmit={submit} className={cn('flex-none border-t border-line-2 bg-white px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-2', className)}>
      {target && (
        <div className="flex items-center justify-between gap-3 px-1 pb-1.5 text-[13px] text-muted">
          <span className="min-w-0 truncate">{t('post.comments.replying', { name: target.name })}</span>
          <button type="button" onClick={onClearTarget} className="flex h-7 flex-none items-center font-semibold text-ptGreen-600">
            {t('post.comments.cancelReply')}
          </button>
        </div>
      )}
      <div className="flex items-center gap-2">
        <Avatar user={me} size={32} />
        <label htmlFor={inputId ?? `comment-${post.id}`} className="sr-only-label">
          {post.kind === 'help' ? t('post.detail.replyLabel') : t('post.commentLabel')}
        </label>
        <input
          ref={input}
          id={inputId ?? `comment-${post.id}`}
          value={text}
          maxLength={1000}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          autoComplete="off"
          {...(autoFocus ? { 'data-autofocus': '' } : {})}
          className="h-10 min-w-0 flex-1 rounded-full bg-page px-3.5 text-[15px] text-ink outline-hidden placeholder:text-muted-2 focus-visible:ring-2 focus-visible:ring-ptGreen-600"
        />
        <button
          type="submit"
          aria-label={t('post.detail.sendReply')}
          disabled={!clean || create.isPending}
          className="flex h-10 w-10 flex-none items-center justify-center rounded-full text-ptGreen-600 transition hover:bg-slate-100 disabled:text-slate-300 disabled:hover:bg-transparent"
        >
          <SendHorizontal size={22} aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}
