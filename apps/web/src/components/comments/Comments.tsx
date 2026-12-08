import type { Post, Reply, UserBrief } from '@banglarmokh/contracts';
import { maxMentions } from '@banglarmokh/contracts/mentions';
import { SendHorizontal, ThumbsUp } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Avatar } from '@/components/ui/Avatar';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { toast } from '@/components/ui/Toast';
import { useCreateReply, useMarkSolution, useMentionSuggestions, useReplies, useToggleHelpful } from '@/lib/api/hooks/posts';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { relativeTime } from '@/lib/format';
import { activeMention, insertMention, locateMentions, shiftMentions, type PickedMention } from '@/lib/mentions';
import { paths } from '@/lib/paths';
import { useReducedMotion } from '@/lib/motion';
import { ancestorIds, buildThreads, replyCount, type Thread } from '@/lib/replies';
import { useSession } from '@/lib/session';
import { useDebounced } from '@/lib/use-debounced';
import { MentionText } from './MentionText';
import { MentionHint, MentionList, mentionOptionId } from './MentionPicker';

/**
 * Who the next comment is an answer to. `prefill` is the "@Name " that starts a reply to a last-level reply;
 * that name is a real mention of `authorId`, so the person gets an alert like with any other mention.
 */
export interface ReplyTarget {
  id: string;
  name: string;
  authorId: string;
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

/**
 * Facebook's comment sizes: a 32px picture for a comment, 24px for a reply, a grey bubble with round corners.
 * The rows are tight: a one-line comment is 66px tall (a 52px bubble and a 14px line of "Helpful · Reply"), with 4px between comments.
 * The words on that thin line are small, but each one has an invisible 44px tap area around it (see `TAP`), so a finger still hits it.
 * No two tap areas overlap and none covers another button or link (the browser test checks this on real screens).
 */
const AVATAR = [32, 24, 24] as const;
const INDENT = ['ml-10', 'ml-8', 'ml-8'] as const;

/**
 * An invisible tap area around a small word-button of 12px height: 30px up and 2px down (44px in all), and 8px to each side.
 * The button is at least 28px wide (`min-w-7`), so even a very short word, like "Útil" in Portuguese, gets an area 44px wide (28 + 8 + 8).
 * It reaches up over the last line of the comment, which has nothing to tap (a name inside the text is lifted above it, see MentionText).
 * It reaches only 2px down, because the next thing below ("View 3 replies", 2px under the words) has its own area that starts there:
 * so no two tap areas ever overlap, and a tap always goes to the word that is nearest. The words are 16px apart (and 32px when they wrap onto a second line).
 * The area is drawn by the button itself, so a tap anywhere in it is a tap on the button.
 */
const TAP = "relative min-w-7 after:absolute after:-inset-x-2 after:-top-[30px] after:-bottom-0.5 after:content-['']";
/**
 * The same for the 24px "View 3 replies" row: it starts where the words end and reaches 12px down, to the name of the next comment (36px in all,
 * the most that fits without covering that name). It is as wide as the row, and 8px more to each side.
 * The last 8px lie over the top of the next comment's grey bubble, which comes later on the page and would be painted (and hit) first:
 * `z-10` lifts the row above it. (The list is its own stacking context, so the 10 stays inside the list.)
 */
const TAP_ROW = "relative z-10 after:absolute after:-inset-x-2 after:top-0 after:-bottom-3 after:content-['']";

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
    <ul className={cn('m-0 flex isolate list-none flex-col gap-1 p-0', className)}>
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
  const target: ReplyTarget = { id: reply.id, name: reply.author.name, authorId: reply.author.id, prefill: reply.depth >= 2 ? `@${reply.author.name} ` : '' };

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
            <MentionText text={reply.text} mentions={reply.mentions} meId={meId} className="m-0 whitespace-pre-wrap break-words text-[15px] leading-5 text-ink" />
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
          <div className={cn('flex flex-wrap items-center gap-x-4 gap-y-8 px-3 text-[12px] font-semibold leading-3 text-muted-2', reply.helpfulCount > 0 ? 'mt-2' : 'mt-0.5')}>
            <button
              type="button"
              aria-pressed={reply.viewerHelpful}
              onClick={() => helpful.mutate({ replyId: reply.id, helpful: reply.viewerHelpful })}
              className={cn('flex h-3 items-center', TAP, reply.viewerHelpful && 'text-ptGreen-600')}
            >
              {t('post.helpful')}
            </button>
            <button type="button" aria-label={t('post.comments.replyAria', { name: reply.author.name })} onClick={() => onReply(target)} className={cn('flex h-3 items-center', TAP)}>
              {t('post.comments.reply')}
            </button>
            <span className="font-normal">{relativeTime(reply.createdAt, t, i18n.language)}</span>
            {canMark && (
              <button type="button" onClick={() => setConfirm(true)} className={cn('flex h-3 items-center text-ptGreen-600', TAP)}>
                {t('post.detail.markSolution')}
              </button>
            )}
            {!mine && (
              <Link to={paths.report('reply', reply.id)} className={cn('flex h-3 items-center font-normal', TAP)}>
                {t('post.detail.reportReply')}
              </Link>
            )}
          </div>
        </div>
      </div>

      {total > 0 && !isOpen && (
        <button type="button" aria-expanded={false} onClick={() => onToggle(reply.id)} className={cn('mt-0.5 flex h-6 items-center gap-2 text-[13px] font-semibold text-muted-2', TAP_ROW, indent)}>
          <span aria-hidden="true" className="h-px w-6 bg-line-2" />
          {t('post.comments.viewReplies', { count: total })}
        </button>
      )}
      {total > 0 && isOpen && (
        <>
          <ul className={cn('m-0 mt-1 flex list-none flex-col gap-1 p-0', indent)}>
            {thread.children.map((child) => (
              <CommentRow key={child.reply.id} thread={child} post={post} meId={meId} level={level + 1} open={open} onToggle={onToggle} onReply={onReply} focusId={focusId} />
            ))}
          </ul>
          {level === 0 && (
            <button type="button" aria-expanded onClick={() => onToggle(reply.id)} className={cn('mt-0.5 flex h-6 items-center text-[13px] font-semibold text-muted-2', TAP_ROW, indent)}>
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

/** The longest comment the server takes (the box stops the writer at the same number). */
const MAX_COMMENT = 1000;

/**
 * Facebook's comment bar: your picture, a round box, and a send button. Under it appears "Replying to Name" when you answer a comment.
 *
 * Typing "@" opens a list of people above the box (friends first, then people from the thread; only people who can see this post).
 * Tapping a name writes "@Name " into the box and remembers who it is. The box stays a plain text box: nothing is hidden inside it,
 * so what the writer sees is exactly what is sent. The comment goes to the server with the places of the names that are still
 * written exactly; any name the writer changed is just text.
 */
export function CommentComposer({ post, target, onClearTarget, onSent, autoFocus = false, inputId, className }: ComposerProps) {
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const create = useCreateReply(post.id);
  const [text, setText] = useState('');
  const [caret, setCaret] = useState(0);
  const [picked, setPicked] = useState<PickedMention[]>([]);
  const [focused, setFocused] = useState(false);
  /** The "@" the writer closed the list for (Escape). Typing again opens it again. */
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [highlight, setHighlight] = useState(0);
  /** A short help line shown instead of the list ("two people with the same name"). */
  const [note, setNote] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const lastPrefill = useRef('');
  const textRef = useRef(text);
  textRef.current = text;
  const wantedCaret = useRef<number | null>(null);
  const listId = useId();
  const myId = me?.id;

  // Tapping "Reply" moves the cursor into the box (and starts it with "@Name " when needed) without losing what was already typed.
  useEffect(() => {
    if (!target) return;
    const current = textRef.current;
    if (current.trim() === '' || current === lastPrefill.current) {
      setText(target.prefill);
      setCaret(target.prefill.length);
      // The name at the start is a real mention (not of yourself).
      setPicked(target.prefill && target.authorId !== myId ? [{ user: { id: target.authorId, name: target.name }, start: 0, length: target.prefill.trimEnd().length }] : []);
      wantedCaret.current = target.prefill.length;
    }
    lastPrefill.current = target.prefill;
    input.current?.focus();
  }, [target, myId]);

  // After a name is picked, the cursor goes right behind it.
  useLayoutEffect(() => {
    const at = wantedCaret.current;
    if (at === null) return;
    wantedCaret.current = null;
    input.current?.setSelectionRange(at, at);
  });

  const active = useMemo(() => activeMention(text, caret, picked), [text, caret, picked]);
  const listOpen = active !== null && focused && dismissed !== active.start;
  const capReached = picked.length >= maxMentions;
  const query = useDebounced(active?.query ?? '', 120);
  const suggestions = useMentionSuggestions(post.id, query, listOpen && !capReached);
  // A person who is already in the comment is not offered again.
  const people = useMemo<UserBrief[]>(() => (suggestions.data?.items ?? []).filter((u) => !picked.some((p) => p.user.id === u.id)), [suggestions.data, picked]);
  const listShown = listOpen && !capReached && !note && people.length > 0;
  const nobody = listOpen && !capReached && !note && suggestions.isSuccess && !suggestions.isPlaceholderData && people.length === 0 && !active?.query.includes(' ');
  const peopleKey = people.map((u) => u.id).join(',');
  const current = Math.min(highlight, Math.max(0, people.length - 1));

  // A new list (other people, another "@", or the same list opened again) starts with its first row chosen.
  useEffect(() => setHighlight(0), [peopleKey, active?.start, listShown]);
  // The chosen row stays inside the visible part of a scrolling list.
  useEffect(() => {
    if (listShown) document.getElementById(mentionOptionId(listId, current))?.scrollIntoView({ block: 'nearest' });
  }, [listShown, listId, current]);

  if (!me) return null;
  const clean = text.trim();
  const placeholder = target ? t('post.comments.replyPlaceholder', { name: target.name }) : post.kind === 'help' ? t('post.detail.replyPlaceholder') : t('post.commentPlaceholder');

  const change = (e: ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    const at = e.target.selectionStart ?? next.length;
    // The names that were picked move with the text, and a name the writer touched stops being a mention.
    setPicked(shiftMentions(picked, text, next, at));
    setText(next);
    setCaret(at);
    setDismissed(null);
    setNote(null);
  };

  const pick = (user: UserBrief) => {
    if (!active) return;
    // Two different people with the same name would look the same in the text, so only one of them goes into one comment.
    if (picked.some((p) => p.user.id !== user.id && p.user.name === user.name)) {
      setNote(t('post.mentions.sameName', { name: user.name }));
      return;
    }
    const done = insertMention(text, active, caret, { id: user.id, name: user.name }, picked, MAX_COMMENT);
    if (!done) {
      setNote(t('post.mentions.tooLong'));
      return;
    }
    setPicked(done.picked);
    setText(done.text);
    setCaret(done.caret);
    setDismissed(null);
    setNote(null);
    wantedCaret.current = done.caret;
    input.current?.focus();
  };

  const keyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // While a phone keyboard is still building a Bangla letter, Enter and arrows belong to the keyboard.
    if (e.nativeEvent.isComposing) return;
    if (!listShown) {
      if (e.key === 'Escape' && listOpen) {
        e.preventDefault();
        e.stopPropagation();
        setDismissed(active?.start ?? null);
        setNote(null);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlight((current + 1) % people.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight((current - 1 + people.length) % people.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      const choice = people[current];
      if (choice) {
        e.preventDefault();
        pick(choice);
      }
    } else if (e.key === 'Escape') {
      // Closes the list only. The comments panel stays open.
      e.preventDefault();
      e.stopPropagation();
      setDismissed(active?.start ?? null);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!clean || create.isPending) return;
    const mentions = locateMentions(text, picked);
    create.mutate(
      { text: clean, ...(target ? { parentId: target.id } : {}), ...(mentions.length > 0 ? { mentions } : {}) },
      {
        onSuccess: (reply) => {
          setText('');
          setCaret(0);
          setPicked([]);
          setNote(null);
          lastPrefill.current = '';
          onClearTarget();
          onSent(reply);
        },
        onError: (error) => toast.error(errorText(error)),
      },
    );
  };

  return (
    <form onSubmit={submit} className={cn('relative flex-none border-t border-line-2 bg-white px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-2', className)}>
      {(listShown || nobody || (listOpen && capReached) || (listOpen && note)) && (
        <div className="absolute inset-x-3 bottom-full z-20 mb-1">
          {listShown && <MentionList id={listId} people={people} highlight={current} onHover={setHighlight} onPick={pick} />}
          {!listShown && note && <MentionHint>{note}</MentionHint>}
          {!listShown && !note && capReached && <MentionHint>{t('post.mentions.limit', { count: maxMentions })}</MentionHint>}
          {!listShown && !note && !capReached && nobody && <MentionHint>{t('post.mentions.none')}</MentionHint>}
        </div>
      )}
      <span className="sr-only-label" aria-live="polite">
        {listShown ? t('post.mentions.found', { count: people.length }) : ''}
      </span>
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
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={listShown}
          aria-controls={listShown ? listId : undefined}
          aria-activedescendant={listShown ? mentionOptionId(listId, current) : undefined}
          value={text}
          maxLength={MAX_COMMENT}
          onChange={change}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? e.currentTarget.value.length)}
          onKeyDown={keyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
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
