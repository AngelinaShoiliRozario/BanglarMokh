import type { Post, UserProfile } from '@banglarmokh/contracts';
import { Ellipsis, Flag, Lock, MessageCircle, Play, ShieldBan, UserCheck, UserMinus, type LucideIcon } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { brand } from '@/brand';
import { Screen } from '@/components/layout/Screen';
import { PaymentSheet, type PayItem } from '@/components/market/PaymentSheet';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Fa } from '@/components/ui/Fa';
import { BackButton, IconButton } from '@/components/ui/IconButton';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState, ErrorState, Loading, Skeleton } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { mediaSrc } from '@/lib/api/http';
import { useOpenDirectChat } from '@/lib/api/hooks/chats';
import { useAcceptRequest, useCancelRequest, useDeclineRequest, useSendFriendRequest, useUnfriend } from '@/lib/api/hooks/friends';
import { useProfile, useToggleBlock, useUserPhotos, useUserPosts } from '@/lib/api/hooks/users';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { cityLabel, clock, districtLabel, relativeTime } from '@/lib/format';
import { PRICE } from '@/lib/marketplace';
import { paths } from '@/lib/paths';
import { useSession } from '@/lib/session';
import { CvBuilder } from './CvBuilder';

type TabId = 'posts' | 'photos' | 'about';

/** Another person's profile (/u/:id). A full screen with a back button. */
export function Profile() {
  const { id } = useParams();
  const me = useSession((s) => s.me);
  const profile = useProfile(id);

  // Your own profile has one address, so there is never a second, different-looking copy.
  if (id && me && id === me.id) return <Navigate to={paths.profile(me.id, me.id)} replace />;

  if (profile.isPending || profile.isError) {
    return (
      <Screen className="bg-slate-100">
        <header className="flex flex-none items-center border-b border-slate-200 bg-white p-3">
          <BackButton fallback="/" />
        </header>
        {profile.isPending ? <Loading /> : <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />}
      </Screen>
    );
  }
  return (
    <Screen className="bg-slate-100">
      <ProfileView profile={profile.data} page />
    </Screen>
  );
}

/** My own profile (/profile): the "CV / Profile" tab of the bottom bar. */
export function MyProfile() {
  const me = useSession((s) => s.me);
  const profile = useProfile(me?.id);
  return (
    <Screen className="bg-slate-100">
      {profile.isPending && (
        <div role="status" aria-busy="true" className="space-y-3 p-3">
          <Skeleton className="h-44 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      )}
      {profile.isError && <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />}
      {profile.data && <ProfileView profile={profile.data} />}
    </Screen>
  );
}

function ProfileView({ profile, page = false }: { profile: UserProfile; page?: boolean }) {
  const { t } = useTranslation();
  const { hash } = useLocation();
  const [tab, setTab] = useState<TabId>('posts');
  const [sheet, setSheet] = useState<'menu' | 'block' | 'unfriend' | null>(null);
  const [pay, setPay] = useState<PayItem | null>(null);
  const own = profile.relation === 'self';
  const full = own || profile.relation === 'friends';

  // "Build my CV" links to /profile#cv.
  useEffect(() => {
    if (own && hash === '#cv') document.getElementById('cv')?.scrollIntoView?.({ block: 'start' });
  }, [own, hash]);

  return (
    <>
      <main className="no-scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto pb-4">
        <Header profile={profile} own={own} full={full} page={page} onPay={setPay} onMore={() => setSheet('menu')} />

        {own && (
          <>
            <CvBuilder />
            <ProCard onUpgrade={() => setPay('pro')} />
          </>
        )}

        {profile.blockedByViewer ? (
          <BlockedCard profile={profile} />
        ) : (
          <section className="mx-3 space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div role="group" aria-label={t('profile.tabsLabel')} className="grid grid-cols-3 rounded-xl bg-slate-100 p-1 text-xs font-bold">
              {(['posts', 'photos', 'about'] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={tab === id}
                  onClick={() => setTab(id)}
                  className={cn('rounded-lg py-2 transition', tab === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500')}
                >
                  {t(`profile.tabs.${id}`)}
                </button>
              ))}
            </div>
            {tab === 'posts' && <PostsPanel profile={profile} own={own} />}
            {tab === 'photos' && <PhotosPanel profile={profile} />}
            {tab === 'about' && <AboutPanel profile={profile} full={full} />}
          </section>
        )}
      </main>

      {!own && <ProfileSheets profile={profile} sheet={sheet} setSheet={setSheet} />}
      {own && <PaymentSheet item={pay} onClose={() => setPay(null)} />}
    </>
  );
}

/* ---------- top of the page ---------- */

/** The round 32px buttons of the design (same as the header buttons). */
const ROUND_BTN = 'flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-sm text-slate-700 transition hover:bg-slate-200';

interface HeaderProps {
  profile: UserProfile;
  own: boolean;
  full: boolean;
  /** A visitor's profile is a full screen, so the cover carries a back button. */
  page: boolean;
  onPay: (item: PayItem) => void;
  onMore: () => void;
}

/** Cover, square picture, name and the line "148 friends • Lisbon" (design: tab "CV / Profile"). */
function Header({ profile, own, full, page, onPay, onMore }: HeaderProps) {
  const { t } = useTranslation();
  const cover = mediaSrc(profile.coverUrl);
  const city = cityLabel(t, profile.city);
  const district = districtLabel(t, profile.district);
  const line = [full ? t('common.count.friends', { count: profile.friendCount }) : '', city].filter(Boolean).join(' • ');

  return (
    <section className="border-b border-slate-200 bg-white pb-4">
      <div className="relative h-24 overflow-hidden bg-linear-to-r from-ptGreen-700 via-ptGreen-600 to-ptRed-500">
        {cover && <img src={cover} alt={t('profile.coverAlt', { name: profile.name })} className="absolute inset-0 h-full w-full object-cover" />}
        {page && (
          <div className="absolute left-2 top-2">
            <BackButton tone="glass" fallback="/" />
          </div>
        )}
        {own && (
          <button
            type="button"
            aria-label={t('cv.verifyLabel', { price: PRICE.verify })}
            onClick={() => onPay('verify')}
            className="absolute bottom-2 right-3 rounded-full bg-black/50 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-sm transition hover:bg-black/70"
          >
            <Fa name="shield-halved" className="mr-1 text-emerald-300" />
            {t('cv.verifyPill', { price: PRICE.verify })}
          </button>
        )}
      </div>

      <div className="relative -mt-10 px-4">
        <div className="flex items-end justify-between gap-2">
          <Avatar user={profile} size={80} shape="square" className="overflow-hidden rounded-2xl border-4 border-white bg-white shadow-md" />
          {own && <OwnActions profile={profile} />}
        </div>

        <div className="mt-2">
          <h1 className="m-0 break-words text-lg font-extrabold text-slate-900">{profile.name}</h1>
          {profile.nameBn && (
            <p lang="bn" className="m-0 font-['Hind_Siliguri'] text-xs font-medium text-slate-600">
              {profile.nameBn}
            </p>
          )}
          {line && <p className="m-0 text-xs font-medium text-slate-600">{line}</p>}
        </div>

        {full && profile.bio && <p className="m-0 mt-2 whitespace-pre-line break-words text-xs leading-relaxed text-slate-700">{profile.bio}</p>}
        {full && district && (
          <p className="m-0 mt-1 text-[11px] font-medium text-slate-500">
            <Fa name="house-user" className="mr-1" />
            {t('profile.from', { district })}
          </p>
        )}

        {full ? (
          <ul className="m-0 mt-3 grid list-none grid-cols-3 gap-2 p-0">
            <Stat value={profile.friendCount} label={t('profile.stats.friends')} to={own ? paths.friends : undefined} />
            <Stat value={profile.groupCount} label={t('profile.stats.groups')} to={own ? paths.groups : undefined} />
            <Stat value={profile.helpedCount} label={t('profile.stats.helped')} highlight />
          </ul>
        ) : (
          !profile.blockedByViewer && <p className="m-0 mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">{t('profile.limited', { name: profile.name })}</p>
        )}

        {!own && (
          <div className="mt-3">
            <VisitorActions profile={profile} onMore={onMore} />
          </div>
        )}
      </div>
    </section>
  );
}

function Stat({ value, label, highlight = false, to }: { value: number; label: string; highlight?: boolean; to?: string }) {
  const box = cn('block rounded-xl border p-2.5 text-center', highlight ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-slate-50', to && 'transition hover:bg-slate-100');
  const body = (
    <>
      <span className={cn('block text-lg font-extrabold', highlight ? 'text-ptGreen-700' : 'text-slate-900')}>{value}</span>
      <span className={cn('block text-[10px]', highlight ? 'font-bold text-ptGreen-700' : 'font-semibold text-slate-500')}>{label}</span>
    </>
  );
  return <li>{to ? <Link to={to} className={box}>{body}</Link> : <span className={box}>{body}</span>}</li>;
}

/* ---------- actions ---------- */

/** "Employer Panel", then edit, share and settings as small round buttons. */
function OwnActions({ profile }: { profile: UserProfile }) {
  const { t } = useTranslation();
  const share = async () => {
    const url = `${window.location.origin}${paths.profile(profile.id)}`;
    const title = t('profile.shareTitle', { name: profile.name, app: brand.name });
    // Only a link is shared. It shows the same thing the person already allows others to see.
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast.show(t('profile.linkCopied'));
    } catch (e) {
      // Closing the share sheet is not a problem.
      if (e instanceof DOMException && e.name === 'AbortError') return;
      toast.error(t('common.errors.generic'));
    }
  };
  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      <Link to={paths.company} className="rounded-xl bg-slate-900 px-3 py-2 text-[11px] font-bold text-white shadow-sm transition hover:bg-slate-800">
        <span aria-hidden="true">🏢 </span>
        {t('cv.employer')}
      </Link>
      <Link to="/profile/edit" aria-label={t('cv.edit')} className={ROUND_BTN}>
        <Fa name="pen" />
      </Link>
      <button type="button" aria-label={t('profile.share')} onClick={() => void share()} className={ROUND_BTN}>
        <Fa name="share" />
      </button>
      <Link to={paths.settings} aria-label={t('cv.settings')} className={ROUND_BTN}>
        <Fa name="gear" />
      </Link>
    </div>
  );
}

/** The dark "Pro" card of the design. Payments are not live yet, so the button only opens the "coming soon" pop-up. */
function ProCard({ onUpgrade }: { onUpgrade: () => void }) {
  const { t } = useTranslation();
  return (
    <section className="mx-3 flex items-center justify-between gap-3 rounded-2xl bg-linear-to-r from-slate-900 to-slate-800 p-4 text-white">
      <div className="min-w-0">
        <span className="text-[10px] font-bold uppercase text-amber-400">
          {brand.name} {t('cv.pro.tag')}
        </span>
        <h4 className="m-0 text-sm font-bold">{t('cv.pro.title')}</h4>
        <p className="m-0 mt-0.5 text-[11px] text-slate-300">{t('cv.pro.body')}</p>
      </div>
      <button type="button" onClick={onUpgrade} className="shrink-0 rounded-xl bg-amber-400 px-3 py-2 text-xs font-extrabold text-slate-900 transition hover:bg-amber-300">
        {t('cv.pro.upgrade')}
      </button>
    </section>
  );
}

function VisitorActions({ profile, onMore }: { profile: UserProfile; onMore: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const send = useSendFriendRequest();
  const cancel = useCancelRequest();
  const accept = useAcceptRequest();
  const decline = useDeclineRequest();
  const open = useOpenDirectChat();
  const fail = (e: unknown) => toast.error(errorText(e));
  const busy = send.isPending || cancel.isPending || accept.isPending || decline.isPending;

  if (profile.blockedByViewer) {
    return (
      <div className="flex gap-2.5">
        <IconButton label={t('profile.more')} className="ml-auto h-11 w-11 rounded-xl bg-slate-100 text-slate-800" onClick={onMore}>
          <Ellipsis size={20} aria-hidden="true" />
        </IconButton>
      </div>
    );
  }

  let main: ReactNode;
  switch (profile.relation) {
    case 'request_sent':
      main = (
        <Button
          variant="soft"
          className="flex-1"
          aria-pressed
          aria-label={t('profile.friend.requestedLabel', { name: profile.name })}
          disabled={busy || !profile.requestId}
          onClick={() => profile.requestId && cancel.mutate(profile.requestId, { onError: fail })}
        >
          {t('profile.friend.requested')}
        </Button>
      );
      break;
    case 'request_received':
      main = (
        <>
          <Button className="flex-1" disabled={busy || !profile.requestId} onClick={() => profile.requestId && accept.mutate(profile.requestId, { onError: fail })}>
            {t('profile.friend.confirm')}
          </Button>
          <Button variant="soft" className="flex-1" disabled={busy || !profile.requestId} onClick={() => profile.requestId && decline.mutate(profile.requestId, { onError: fail })}>
            {t('profile.friend.delete')}
          </Button>
        </>
      );
      break;
    case 'friends':
      main = (
        <Button variant="soft" className="flex-1" aria-label={t('profile.friend.friendsLabel', { name: profile.name })} icon={<UserCheck size={16} aria-hidden="true" />} onClick={onMore}>
          {t('profile.friend.friends')}
        </Button>
      );
      break;
    default:
      main = (
        <Button className="flex-1" loading={send.isPending} aria-label={t('profile.friend.addLabel', { name: profile.name })} onClick={() => send.mutate(profile.id, { onError: fail })}>
          {t('profile.friend.add')}
        </Button>
      );
  }

  return (
    <div className="flex gap-2">
      {main}
      {profile.relation === 'friends' && (
        <Button
          variant="soft"
          className="flex-1"
          loading={open.isPending}
          icon={<MessageCircle size={16} aria-hidden="true" />}
          onClick={() => open.mutate(profile.id, { onSuccess: (chat) => navigate(paths.chat(chat.id)), onError: fail })}
        >
          {t('profile.message')}
        </Button>
      )}
      <IconButton label={t('profile.more')} onClick={onMore} className="h-11 w-11 rounded-xl bg-slate-100 text-slate-800">
        <Ellipsis size={20} aria-hidden="true" />
      </IconButton>
    </div>
  );
}

/** The pop-ups of another person's profile: options, block and unfriend. */
function ProfileSheets({ profile, sheet, setSheet }: { profile: UserProfile; sheet: 'menu' | 'block' | 'unfriend' | null; setSheet: (s: 'menu' | 'block' | 'unfriend' | null) => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const block = useToggleBlock();
  const unfriend = useUnfriend();
  const close = () => setSheet(null);
  const name = profile.name;

  return (
    <>
      <Sheet open={sheet === 'menu'} onClose={close} title={t('profile.menu.title', { name })}>
        <h2 className="m-0 pb-2 pr-10 text-base font-bold text-slate-900">{t('profile.menu.title', { name })}</h2>
        <ul className="m-0 list-none p-0">
          {profile.relation === 'friends' && (
            <MenuItem icon={UserMinus} onClick={() => setSheet('unfriend')}>
              {t('profile.menu.unfriend')}
            </MenuItem>
          )}
          <MenuItem icon={Flag} danger onClick={() => navigate(paths.report('user', profile.id))}>
            {t('profile.menu.report', { name })}
          </MenuItem>
          {profile.blockedByViewer ? (
            <MenuItem
              icon={ShieldBan}
              onClick={() =>
                block.mutate(
                  { userId: profile.id, blocked: true },
                  {
                    onSuccess: () => {
                      close();
                      toast.show(t('profile.blocked.unblocked', { name }));
                    },
                    onError: (e) => toast.error(errorText(e)),
                  },
                )
              }
            >
              {t('profile.blocked.unblock')}
            </MenuItem>
          ) : (
            <MenuItem icon={ShieldBan} danger onClick={() => setSheet('block')}>
              {t('profile.menu.block', { name })}
            </MenuItem>
          )}
        </ul>
      </Sheet>

      <ConfirmSheet
        open={sheet === 'block'}
        onClose={close}
        title={t('profile.confirm.blockTitle', { name })}
        body={t('profile.confirm.blockBody', { name })}
        confirm={t('profile.confirm.blockYes')}
        danger
        busy={block.isPending}
        onConfirm={() =>
          block.mutate(
            { userId: profile.id, blocked: false },
            {
              onSuccess: () => {
                close();
                toast.show(t('profile.confirm.blocked', { name }));
              },
              onError: (e) => {
                close();
                toast.error(errorText(e));
              },
            },
          )
        }
      />

      <ConfirmSheet
        open={sheet === 'unfriend'}
        onClose={close}
        title={t('profile.confirm.unfriendTitle', { name })}
        body={t('profile.confirm.unfriendBody')}
        confirm={t('profile.confirm.unfriendYes')}
        danger
        busy={unfriend.isPending}
        onConfirm={() =>
          unfriend.mutate(profile.id, {
            onSuccess: () => {
              close();
              toast.show(t('profile.confirm.unfriended', { name }));
            },
            onError: (e) => {
              close();
              toast.error(errorText(e));
            },
          })
        }
      />
    </>
  );
}

function MenuItem({ icon: Icon, danger = false, onClick, children }: { icon: LucideIcon; danger?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <li>
      <button type="button" onClick={onClick} className={cn('flex min-h-12 w-full items-center gap-3 rounded-xl px-2 text-left text-sm font-bold hover:bg-slate-50', danger ? 'text-ptRed-600' : 'text-slate-800')}>
        <Icon size={20} aria-hidden="true" />
        {children}
      </button>
    </li>
  );
}

function BlockedCard({ profile }: { profile: UserProfile }) {
  const { t } = useTranslation();
  const block = useToggleBlock();
  return (
    <section className="mx-3 rounded-2xl border border-slate-200 bg-white p-4 text-center shadow-xs">
      <h2 className="m-0 text-sm font-extrabold text-slate-900">{t('profile.blocked.title', { name: profile.name })}</h2>
      <p className="m-0 mb-3 mt-1.5 text-xs leading-relaxed text-slate-600">{t('profile.blocked.body', { name: profile.name })}</p>
      <Button
        variant="outline"
        loading={block.isPending}
        onClick={() => block.mutate({ userId: profile.id, blocked: true }, { onSuccess: () => toast.show(t('profile.blocked.unblocked', { name: profile.name })), onError: (e) => toast.error(errorText(e)) })}
      >
        {t('profile.blocked.unblock')}
      </Button>
    </section>
  );
}

/* ---------- tabs ---------- */

function PostsPanel({ profile, own }: { profile: UserProfile; own: boolean }) {
  const { t } = useTranslation();
  const posts = useUserPosts(profile.id);
  const items = posts.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <section aria-label={t('profile.tabs.posts')}>
      {posts.isPending && <Loading className="py-8" />}
      {posts.isError && <ErrorState error={posts.error} onRetry={() => void posts.refetch()} />}
      {posts.isSuccess && items.length === 0 && <EmptyState body={own ? t('profile.noPostsOwn') : t('profile.noPosts')} className="py-8" />}
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
        {items.map((p) => (
          <PostRow key={p.id} post={p} />
        ))}
      </ul>
      {posts.hasNextPage && (
        <div className="pt-3">
          <Button variant="soft" size="lg" full loading={posts.isFetchingNextPage} onClick={() => void posts.fetchNextPage()}>
            {t('profile.showMore')}
          </Button>
        </div>
      )}
    </section>
  );
}

/** A short version of a post: enough to recognise it, tap to open it. */
function PostRow({ post }: { post: Post }) {
  const { t, i18n } = useTranslation();
  const help = post.kind === 'help';
  const time = relativeTime(post.createdAt, t, i18n.language);
  const thumb = post.media?.type === 'image' ? mediaSrc(post.media.url) : null;
  const topic = post.topic ? t(`common.topics.${post.topic}`) : '';
  const text = post.text.trim() || (post.media ? t(post.media.type === 'video' ? 'common.media.video' : 'common.media.photo') : '');
  const footer = help
    ? t(post.solved ? 'post.answersSolved' : 'post.answersOpen', { count: post.replyCount })
    : `${t('common.count.likes', { count: post.likeCount })} · ${t('common.count.comments', { count: post.replyCount })}`;

  return (
    <li>
      <Link to={post.media?.type === 'video' ? paths.video(post.id) : paths.post(post.id)} className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-3 transition hover:bg-slate-50">
        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
          {help ? (
            <span className="flex flex-wrap gap-1.5">
              <span className="rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-bold text-ptRed-600">🆘 {t('post.askBadge')}</span>
              <span className="min-w-0 truncate rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">{[topic, time].filter(Boolean).join(' · ')}</span>
            </span>
          ) : (
            <span className="text-[11px] font-semibold text-slate-500">{`${time} · ${t(`common.audience.${post.audience}`)}`}</span>
          )}
          <span className="line-clamp-3 block break-words text-sm leading-snug text-slate-800">{text}</span>
          <span className={cn('block text-[11px] font-bold', help && post.solved ? 'text-ptGreen-700' : 'text-slate-500')}>{footer}</span>
        </span>
        {thumb && <img src={thumb} alt="" loading="lazy" className="h-16 w-16 flex-none rounded-xl bg-slate-100 object-cover" />}
      </Link>
    </li>
  );
}

function PhotosPanel({ profile }: { profile: UserProfile }) {
  const { t } = useTranslation();
  const photos = useUserPhotos(profile.id);
  const items = photos.data?.pages.flatMap((p) => p.items).filter((p) => p.media) ?? [];

  return (
    <section aria-label={t('profile.tabs.photos')}>
      {photos.isPending && <Loading className="py-8" />}
      {photos.isError && <ErrorState error={photos.error} onRetry={() => void photos.refetch()} />}
      {photos.isSuccess && items.length === 0 && <EmptyState body={t('profile.noPhotos')} className="py-8" />}
      <ul className="m-0 grid list-none grid-cols-3 gap-1 overflow-hidden rounded-xl p-0">
        {items.map((p) => {
          const media = p.media;
          if (!media) return null;
          const video = media.type === 'video';
          return (
            <li key={p.id}>
              <Link to={video ? paths.video(p.id) : paths.post(p.id)} className="relative block aspect-square bg-slate-900">
                {video ? (
                  <span className="flex h-full w-full flex-col items-center justify-center gap-1 text-white">
                    <Play size={24} fill="currentColor" aria-hidden="true" />
                    {media.durationSec ? <span className="text-[11px] font-bold">{clock(media.durationSec)}</span> : null}
                    <span className="sr-only-label">{t('common.media.video')}</span>
                  </span>
                ) : (
                  <img src={mediaSrc(media.url) ?? ''} alt={t('profile.photoAlt', { name: p.author.name })} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      {photos.hasNextPage && (
        <div className="pt-3">
          <Button variant="soft" size="lg" full loading={photos.isFetchingNextPage} onClick={() => void photos.fetchNextPage()}>
            {t('profile.showMore')}
          </Button>
        </div>
      )}
    </section>
  );
}

function AboutPanel({ profile, full }: { profile: UserProfile; full: boolean }) {
  const { t } = useTranslation();
  const city = cityLabel(t, profile.city);
  const district = districtLabel(t, profile.district);
  const place = [city, full ? profile.area : null].filter(Boolean).join(', ');
  const none = t('profile.about.notShared');

  return (
    <section aria-label={t('profile.tabs.about')}>
      <dl className="m-0">
        <AboutRow label={t('profile.about.livesIn')}>{place || none}</AboutRow>
        {full && <AboutRow label={t('profile.about.from')}>{district ? t('profile.about.fromValue', { district }) : none}</AboutRow>}
        {full && <AboutRow label={t('profile.about.speaks')}>{profile.speaks || none}</AboutRow>}
        <AboutRow label={t('profile.about.phone')}>
          <span className="inline-flex items-center gap-1.5 text-slate-500">
            <Lock size={13} aria-hidden="true" />
            {t('profile.about.private')}
          </span>
        </AboutRow>
      </dl>
    </section>
  );
}

function AboutRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 py-2.5 text-xs last:border-b-0">
      <dt className="flex-none font-semibold text-slate-500">{label}</dt>
      <dd className="m-0 min-w-0 break-words text-right font-bold text-slate-900">{children}</dd>
    </div>
  );
}
