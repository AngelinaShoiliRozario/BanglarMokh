import type { Story } from '@banglarmokh/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Ellipsis, Heart, Send, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { LinkBubble, LinkText, STORY_COLOR_CLASS } from '@/components/story/parts';
import { Avatar } from '@/components/ui/Avatar';
import { Button, buttonClass } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { IconButton } from '@/components/ui/IconButton';
import { Sheet } from '@/components/ui/Sheet';
import { Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { chatsApi } from '@/lib/api/endpoints';
import { useOpenDirectChat } from '@/lib/api/hooks/chats';
import { storyKeys, useDeleteStory, useMarkStorySeen, useToggleStoryLike, useUserStories } from '@/lib/api/hooks/stories';
import { mediaSrc } from '@/lib/api/http';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { relativeTime } from '@/lib/format';
import { safeHttpsUrl } from '@/lib/links';
import { useReducedMotion } from '@/lib/motion';
import { useGoBack } from '@/lib/navigation';
import { paths } from '@/lib/paths';
import { firstName } from '@/lib/people';
import { useSession } from '@/lib/session';

/** How long one story stays on the screen. */
const STORY_MS = 5000;
const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
/** A press longer than this is a "hold to pause", not a tap. */
const HOLD_MS = 350;
/** The click that belongs to a long press comes within a few milliseconds; after this time it is a new click. */
const CLICK_AFTER_HOLD_MS = 400;

/**
 * Screen 21: look at the stories of one person. Tap right for the next, left for the previous one.
 * Hold the screen to pause. Full-screen picture, so no pattern behind it.
 */
export function StoryViewer() {
  const { userId } = useParams();
  const valid = !!userId && ID_RE.test(userId);
  const stories = useUserStories(valid ? userId : undefined);

  if (!valid) return <Message text="notFound" />;
  if (stories.isPending) {
    return (
      <Shell>
        <div className="p-2">
          <CloseButton />
        </div>
        <Loading />
      </Shell>
    );
  }
  if (stories.isError) return <Message error={stories.error} onRetry={() => void stories.refetch()} />;
  if (stories.data.items.length === 0) return <Message text="empty" />;
  return <Viewer key={userId} authorId={userId} items={stories.data.items} />;
}

/** Dark full-screen box. */
function Shell({ children }: { children: React.ReactNode }) {
  return (
    <Screen tone="none" className="on-dark overflow-hidden bg-night text-white">
      {children}
    </Screen>
  );
}

function CloseButton() {
  const { t } = useTranslation();
  const close = useGoBack(paths.home);
  return (
    <IconButton label={t('stories.view.close')} tone="glass" onClick={close}>
      <X size={22} strokeWidth={2.4} aria-hidden="true" />
    </IconButton>
  );
}

function Message({ text, error, onRetry }: { text?: 'empty' | 'notFound'; error?: unknown; onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <Shell>
      <div className="p-2">
        <CloseButton />
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
        <p role="alert" className="m-0 text-[15px] leading-[22px] text-white/85">
          {error ? errorText(error) : text === 'notFound' ? t('common.errors.not_found') : t('stories.view.empty')}
        </p>
        {onRetry && (
          <Button variant="light" onClick={onRetry}>
            {t('common.retry')}
          </Button>
        )}
      </div>
    </Shell>
  );
}

interface ViewerProps {
  authorId: string;
  items: Story[];
}

function Viewer({ authorId, items }: ViewerProps) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const me = useSession((s) => s.me);
  const close = useGoBack(paths.home);
  const reduceMotion = useReducedMotion();
  const like = useToggleStoryLike(authorId);
  const markSeen = useMarkStorySeen();
  const remove = useDeleteStory();
  const openChat = useOpenDirectChat();

  // Start at the first story you have not seen yet.
  const [index, setIndex] = useState(() => Math.max(0, items.findIndex((s) => !s.viewer.seen)));
  const [round, setRound] = useState(0);
  const [holding, setHolding] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [typing, setTyping] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [replying, setReplying] = useState(false);
  const pressedAt = useRef(0);
  /** Set when a long press ends: the click that comes right after it must not change the story. */
  const heldUntil = useRef(0);
  const seenIds = useRef(new Set<string>());

  const last = items.length - 1;
  const at = Math.min(index, last);
  const story = items[at];
  const mine = !!me && authorId === me.id;
  const author = story?.author;
  const sheetOpen = linkOpen || deleteOpen;
  const paused = holding || hidden || typing || sheetOpen;

  const next = useCallback(() => {
    if (at >= last) close();
    else setIndex(at + 1);
  }, [at, last, close]);
  const prev = useCallback(() => {
    if (at > 0) setIndex(at - 1);
    else setRound((r) => r + 1); // first story: start it again
  }, [at]);

  // Tell the server a story was seen (once per story, never your own).
  const storyId = story?.id;
  useEffect(() => {
    if (!storyId || mine || seenIds.current.has(storyId)) return;
    seenIds.current.add(storyId);
    markSeen.mutate(storyId);
    // markSeen is stable enough: only the story id should start a new request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storyId, mine]);

  // When the viewer closes, the green rings in the feed must be refreshed.
  useEffect(
    () => () => {
      void qc.invalidateQueries({ queryKey: storyKeys.rail });
    },
    [qc],
  );

  // Pause while the page is hidden.
  useEffect(() => {
    const onVisibility = () => setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Keyboard: arrows move, Escape closes (a pop-up handles Escape itself).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (sheetOpen || (e.target instanceof HTMLInputElement)) return;
      if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [sheetOpen, next, prev, close]);

  if (!story || !author) return <Message text="empty" />;

  const link = story.link ? safeHttpsUrl(story.link.url) : null;
  const shownAddress = link ? link.href.replace(/^https:\/\//, '').replace(/\/$/, '') : '';
  const photo = mediaSrc(story.mediaUrl);
  const name = firstName(author.name);

  const hold = {
    onPointerDown: () => {
      pressedAt.current = Date.now();
      setHolding(true);
    },
    onPointerUp: () => {
      // A long press only pauses. The click that follows the lift must not also change the story.
      if (pressedAt.current && Date.now() - pressedAt.current > HOLD_MS) heldUntil.current = Date.now() + CLICK_AFTER_HOLD_MS;
      pressedAt.current = 0;
      setHolding(false);
    },
    onPointerCancel: () => {
      pressedAt.current = 0;
      setHolding(false);
    },
    onPointerLeave: () => {
      pressedAt.current = 0;
      setHolding(false);
    },
  };
  // A click from the keyboard or a screen reader has no press before it, so it always works.
  const tap = (go: () => void) => () => {
    if (Date.now() < heldUntil.current) return;
    go();
  };

  const sendReply = async (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || replying) return;
    setReplying(true);
    try {
      const chat = await openChat.mutateAsync(author.id);
      await chatsApi.send(chat.id, { type: 'text', text });
      void qc.invalidateQueries({ queryKey: ['chats'] });
      setDraft('');
      toast.show(t('stories.view.replySent'));
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setReplying(false);
    }
  };

  const confirmDelete = () => {
    remove.mutate(story.id, {
      onSuccess: () => {
        setDeleteOpen(false);
        toast.show(t('stories.view.deleted'));
        if (items.length <= 1) close();
        else setIndex(Math.max(0, at - 1));
      },
      onError: (error) => toast.error(errorText(error)),
    });
  };

  return (
    <Shell>
      {photo ? (
        <img src={photo} alt={t('stories.view.photoAlt', { name: author.name })} className="absolute inset-x-0 top-0 h-[calc(100%-84px)] w-full rounded-b-[22px] object-cover" />
      ) : (
        <div aria-hidden="true" className={cn('absolute inset-x-0 top-0 h-[calc(100%-84px)] rounded-b-[22px]', story.bgColor ? STORY_COLOR_CLASS[story.bgColor] : 'bg-night-2')} />
      )}

      {/* Big invisible buttons: left third goes back, the rest goes on. */}
      <button type="button" aria-label={t('stories.view.prev')} onClick={tap(prev)} {...hold} className="absolute bottom-[174px] left-0 top-[110px] w-[130px] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/70" />
      <button type="button" aria-label={t('stories.view.next')} onClick={tap(next)} {...hold} className="absolute bottom-[174px] right-0 top-[110px] w-[260px] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/70" />

      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col gap-3 px-3 pt-3.5">
        <div role="img" aria-label={t('stories.view.progress', { n: at + 1, total: items.length })} className="flex gap-1">
          {items.map((s, i) => {
            const current = i === at;
            return (
              <div key={s.id} aria-hidden="true" className="relative h-[3px] flex-1 overflow-hidden rounded-[2px] bg-white/40">
                <div
                  key={current ? `${s.id}-${round}` : s.id}
                  className="absolute inset-0 origin-left bg-white"
                  style={
                    i < at || (current && reduceMotion)
                      ? undefined
                      : current
                        ? { animation: `bm-story-bar ${STORY_MS}ms linear forwards`, animationPlayState: paused ? 'paused' : 'running' }
                        : { transform: 'scaleX(0)' }
                  }
                  onAnimationEnd={current ? next : undefined}
                />
              </div>
            );
          })}
        </div>

        <div className="pointer-events-auto flex items-center gap-2.5 rounded-[26px] bg-night/55 py-1.5 pl-1.5 pr-2">
          <Avatar user={author} size={36} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px] font-extrabold">{mine ? t('feed.yourStory') : author.name}</div>
            <div className="text-[12px] text-[#e0e7e3]">{relativeTime(story.createdAt, t, i18n.language)}</div>
          </div>
          {mine ? (
            <button type="button" aria-label={t('stories.view.options')} onClick={() => setDeleteOpen(true)} className="flex h-10 w-10 items-center justify-center">
              <Ellipsis size={20} strokeWidth={2.6} aria-hidden="true" />
            </button>
          ) : (
            <Link to={paths.report('story', story.id)} aria-label={t('stories.view.options')} className="flex h-10 w-10 items-center justify-center">
              <Ellipsis size={20} strokeWidth={2.6} aria-hidden="true" />
            </Link>
          )}
          <button type="button" aria-label={t('stories.view.close')} onClick={close} className="flex h-10 w-10 items-center justify-center">
            <X size={22} strokeWidth={2.4} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-5 top-[55.7%] flex flex-col items-center gap-[49px]">
        {story.caption && <p className="m-0 max-w-full break-words rounded-xl bg-white px-3.5 py-2 text-center text-[20px] font-extrabold text-ink">{story.caption}</p>}
        {link && story.link && (
          <button
            type="button"
            onClick={() => setLinkOpen(true)}
            className="pointer-events-auto flex h-[52px] max-w-full items-center gap-2.5 whitespace-nowrap rounded-[26px] bg-white pl-3 pr-[18px] text-ink shadow-float"
          >
            <LinkBubble />
            <LinkText title={story.link.title || link.host} host={shownAddress} />
          </button>
        )}
      </div>

      {!mine && (
        <form onSubmit={(e) => void sendReply(e)} className="absolute inset-x-0 bottom-0 flex h-[84px] items-center gap-2 px-3 pb-3">
          <label htmlFor="story-reply" className="sr-only-label">
            {t('stories.view.reply', { name })}
          </label>
          <input
            id="story-reply"
            value={draft}
            maxLength={500}
            autoComplete="off"
            placeholder={t('stories.view.replyPlaceholder', { name })}
            onChange={(e) => setDraft(e.target.value)}
            onFocus={() => setTyping(true)}
            onBlur={() => setTyping(false)}
            className="h-12 min-w-0 flex-1 rounded-3xl border-[1.5px] border-white/50 bg-transparent px-[18px] text-[14px] text-white outline-none placeholder:text-white/70 focus:border-white"
          />
          <button
            type="button"
            aria-pressed={story.viewer.liked}
            aria-label={story.viewer.liked ? t('stories.view.unlike') : t('stories.view.like')}
            onClick={() => like.mutate({ id: story.id, liked: story.viewer.liked })}
            className="flex h-12 w-12 flex-none items-center justify-center"
          >
            <Heart size={26} strokeWidth={2} aria-hidden="true" className={cn(story.viewer.liked && 'fill-heart text-heart')} />
          </button>
          <button type="submit" aria-label={t('stories.view.send')} disabled={!draft.trim() || replying} className="flex h-12 w-12 flex-none items-center justify-center disabled:opacity-60">
            <Send size={24} strokeWidth={2} aria-hidden="true" />
          </button>
        </form>
      )}

      <Sheet open={linkOpen && !!link} onClose={() => setLinkOpen(false)} title={t('stories.view.openLink.title')}>
        {link && (
          <div className="flex flex-col gap-3.5">
            <h2 className="m-0 text-[19px] font-extrabold" aria-hidden="true">
              {t('stories.view.openLink.title')}
            </h2>
            <p className="m-0 break-all rounded-[14px] bg-page px-3.5 py-3 text-[14px] font-bold">{shownAddress}</p>
            <p className="m-0 text-[14px] leading-5 text-muted">{t('stories.view.openLink.warning', { name })}</p>
            <div className="flex gap-2.5">
              <Button variant="soft" size="lg" className="flex-1" onClick={() => setLinkOpen(false)}>
                {t('common.cancel')}
              </Button>
              <a
                href={link.href}
                target="_blank"
                rel="noopener noreferrer nofollow"
                onClick={() => setLinkOpen(false)}
                className={buttonClass({ size: 'lg' }, 'flex-1')}
              >
                {t('stories.view.openLink.open')}
              </a>
            </div>
          </div>
        )}
      </Sheet>

      <ConfirmSheet
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={t('stories.view.deleteTitle')}
        body={t('stories.view.deleteBody')}
        confirm={t('stories.view.delete')}
        danger
        busy={remove.isPending}
        onConfirm={confirmDelete}
      />
    </Shell>
  );
}
