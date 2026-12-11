import type { Post, UserProfile } from '@banglarmokh/contracts';
import { Ellipsis, Flag, Lock, Play, ShieldBan, UserCheck, UserMinus, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { brand } from '@/brand';
import { Screen } from '@/components/layout/Screen';
import { Avatar } from '@/components/ui/Avatar';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Fa } from '@/components/ui/Fa';
import { BackButton, IconButton, IconLink } from '@/components/ui/IconButton';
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
import { postImages, postVideo } from '@/lib/media';
import { paths } from '@/lib/paths';
import { useSession } from '@/lib/session';
import { languageLine, openToWorkText } from '@/lib/work';
import { AccountSwitch } from './AccountSwitch';
import { TrustEntry } from '@/screens/trust/TrustEntry';
import { TrustStrip } from './TrustStrip';
import { WorkPanel } from './WorkPanel';

type TabId = 'overview' | 'work' | 'posts' | 'photos';

/** The quiet buttons of the profile page are a step darker grey than elsewhere (the design uses #E3E7E5 here). */
const GREY = 'bg-slate-200 font-extrabold hover:bg-slate-300';
/** The 44px square button with only an icon (settings, "more"). */
const SQUARE = 'h-11 w-11 rounded-xl bg-slate-200 text-slate-900 hover:bg-slate-300';

/** A bar with only a back button, for the moments when there is no profile to show yet (loading, error). */
function PlainBack() {
  return (
    <header className="flex h-[68px] flex-none items-center pl-2 pr-3 pt-3">
      <BackButton fallback="/" />
    </header>
  );
}

/** Another person's profile (/u/:id). A full screen with a back button. */
export function Profile() {
  const { id } = useParams();
  const me = useSession((s) => s.me);
  const profile = useProfile(id);

  // Your own profile has one address, so there is never a second, different-looking copy.
  if (id && me && id === me.id) return <Navigate to={paths.profile(me.id, me.id)} replace />;

  if (profile.isPending || profile.isError) {
    return (
      <Screen className="bg-page">
        <PlainBack />
        {profile.isPending ? <Loading /> : <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />}
      </Screen>
    );
  }
  return (
    <Screen className="bg-page">
      <ProfileView profile={profile.data} />
    </Screen>
  );
}

/** My own profile (/profile): it opens from the round photo at the top of the home screen. */
export function MyProfile() {
  const me = useSession((s) => s.me);
  const profile = useProfile(me?.id);
  return (
    <Screen className="bg-page">
      {profile.isPending && (
        <>
          <PlainBack />
          <div role="status" aria-busy="true" className="flex flex-col gap-2.5">
            <Skeleton className="h-36 rounded-none" />
            <Skeleton className="h-64 rounded-none" />
          </div>
        </>
      )}
      {profile.isError && (
        <>
          <PlainBack />
          <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />
        </>
      )}
      {profile.data && <ProfileView profile={profile.data} />}
    </Screen>
  );
}

function ProfileView({ profile }: { profile: UserProfile }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<TabId>('overview');
  const [sheet, setSheet] = useState<'menu' | 'block' | 'unfriend' | null>(null);
  // "View as others": a look at the page the way a visitor sees it. Nothing is sent anywhere.
  const [preview, setPreview] = useState(false);
  const own = profile.relation === 'self';
  const full = own || profile.relation === 'friends';
  /** My own page as I see it: only then are the edit buttons and the "add a job" buttons drawn. */
  const mine = own && !preview;
  /** A visitor gets the "Work & CV" tab only when there is something the server let them see (the work card is for friends unless the person chose "everyone"). */
  const hasWork = full || !!profile.trade || profile.skills.length > 0 || profile.languages.length > 0;
  const tabs: TabId[] = hasWork ? ['overview', 'work', 'posts', 'photos'] : ['overview', 'posts', 'photos'];

  return (
    <>
      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pb-4">
        <Header
          profile={profile}
          own={own}
          mine={mine}
          full={full}
          preview={preview}
          onPreview={() => setPreview((p) => !p)}
          onMore={() => setSheet('menu')}
        />

        {profile.blockedByViewer ? (
          <BlockedCard profile={profile} />
        ) : (
          <section className="flex flex-none flex-col gap-3 bg-white px-3 pb-3.5 pt-2.5">
            <div role="group" aria-label={t('profile.tabsLabel')} className="flex gap-1.5">
              {tabs.map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={tab === id}
                  onClick={() => setTab(id)}
                  className={cn('min-h-11 flex-1 rounded-xl px-1 text-[13px] font-extrabold leading-tight transition-colors', tab === id ? 'bg-ptGreen-600 text-white' : 'bg-slate-100 text-slate-900 hover:bg-slate-200')}
                >
                  {t(`profile.tabs.${id}`)}
                </button>
              ))}
            </div>
            {tab === 'overview' && <OverviewPanel profile={profile} full={full} mine={mine} />}
            {tab === 'work' && <WorkPanel profile={profile} own={mine} />}
            {tab === 'posts' && <PostsPanel profile={profile} own={mine} />}
            {tab === 'photos' && <PhotosPanel profile={profile} />}
          </section>
        )}
      </main>

      {!own && <ProfileSheets profile={profile} sheet={sheet} setSheet={setSheet} />}
    </>
  );
}

/* ---------- top of the page ---------- */

interface HeaderProps {
  profile: UserProfile;
  /** This is my own page (also while I look at it as others). */
  own: boolean;
  /** My own page, as I see it. */
  mine: boolean;
  full: boolean;
  preview: boolean;
  onPreview: () => void;
  onMore: () => void;
}

/** Cover photo, round picture, name, trade, "open to work", the trust strip, short text, the place lines, a quiet line of counts and the buttons. */
function Header({ profile, own, mine, full, preview, onPreview, onMore }: HeaderProps) {
  const { t, i18n } = useTranslation();
  const cover = mediaSrc(profile.coverUrl);
  const city = cityLabel(t, profile.city);
  const district = districtLabel(t, profile.district);
  const place = 'flex items-center gap-[5px]';
  const open = openToWorkText(t, profile.openToWork, i18n.language);

  return (
    <section className="flex-none bg-white pb-4">
      <div className="relative h-[168px] bg-linear-to-br from-ptGreen-700 to-ptGreen-600">
        {cover && <img src={cover} alt={t('profile.coverAlt', { name: profile.name })} className="absolute inset-0 block h-full w-full object-cover" />}
        <div className="absolute left-3 top-3.5">
          <BackButton tone="glass" fallback="/" />
        </div>
        {own && (
          <button
            type="button"
            onClick={onPreview}
            className="absolute right-3 top-3.5 h-10 rounded-full bg-night/65 px-3.5 text-[13px] font-extrabold text-white transition active:opacity-70"
          >
            {t(preview ? 'profile.viewingAsOthers' : 'profile.viewAsOthers')}
          </button>
        )}
        <Avatar user={profile} size={104} className="absolute -bottom-12 left-4 box-content rounded-full border-4 border-white bg-white" />
      </div>

      <div className="flex flex-col gap-2.5 px-4 pt-[58px]">
        <div className="flex flex-col">
          <h1 className="m-0 break-words text-2xl font-extrabold leading-[normal] tracking-[-0.4px] text-ink">{profile.name}</h1>
          {profile.nameBn && (
            <p lang="bn" className="m-0 text-[15px] font-semibold leading-[normal] text-muted">
              {profile.nameBn}
            </p>
          )}
        </div>

        {profile.trade && <p className="m-0 break-words text-[15px] font-extrabold leading-snug text-ptGreen-700">{profile.trade}</p>}

        {open && (
          <p className="m-0 inline-flex w-fit items-center gap-2 rounded-full bg-brand-tint px-3 py-1.5 text-xs font-extrabold text-ptGreen-700">
            <span aria-hidden="true" className="h-2 w-2 flex-none rounded-full bg-ptGreen-600" />
            {open}
          </p>
        )}

        <TrustStrip ticks={profile.trust} />

        {full && profile.bio && <p className="m-0 whitespace-pre-line break-words text-sm leading-[21px] text-ink">{profile.bio}</p>}

        {(city || (full && district)) && (
          <ul className="m-0 flex list-none flex-wrap gap-x-3.5 gap-y-1.5 p-0 text-[13px] font-semibold text-muted">
            {city && (
              <li className={place}>
                <Fa name="location-dot" strokeWidth={2.2} className="text-[15px]" />
                {t('profile.livesInCity', { city })}
              </li>
            )}
            {full && district && (
              <li className={place}>
                <Fa name="house" strokeWidth={2.2} className="text-[15px]" />
                {t('profile.from', { district })}
              </li>
            )}
          </ul>
        )}

        {full ? (
          <Counts profile={profile} linked={mine} />
        ) : (
          !profile.blockedByViewer && <p className="m-0 rounded-[14px] bg-field p-3.5 text-[13px] leading-5 text-muted">{t('profile.limited', { name: profile.name })}</p>
        )}

        {mine ? <OwnActions profile={profile} /> : own ? <PreviewActions /> : <VisitorActions profile={profile} onMore={onMore} />}
      </div>
    </section>
  );
}

/** "12 friends · 3 groups · 4 people helped": one quiet line. Numbers alone tell an employer very little, so they are not tiles any more. */
function Counts({ profile, linked }: { profile: UserProfile; linked: boolean }) {
  const { t } = useTranslation();
  const item = 'inline-flex min-h-11 items-center';
  const friends = t('profile.counts.friends', { count: profile.friendCount });
  const groups = t('profile.counts.groups', { count: profile.groupCount });
  return (
    <ul className="m-0 -my-1 flex list-none flex-wrap items-center gap-x-2 p-0 text-[13px] font-semibold text-muted">
      <li>{linked ? <Link to={paths.friends} className={cn(item, 'underline-offset-2 hover:underline')}>{friends}</Link> : <span className={item}>{friends}</span>}</li>
      <li aria-hidden="true">·</li>
      <li>{linked ? <Link to={paths.groups} className={cn(item, 'underline-offset-2 hover:underline')}>{groups}</Link> : <span className={item}>{groups}</span>}</li>
      <li aria-hidden="true">·</li>
      <li className={item}>{t('profile.counts.helped', { count: profile.helpedCount })}</li>
    </ul>
  );
}

/* ---------- actions ---------- */

/** Edit and share, then settings as a small square button. The account switch (personal profile / company page) sits under them. */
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
    <>
      <div className="flex gap-2">
        <ButtonLink to="/profile/edit" className="flex-1 font-extrabold">
          {t('profile.editButton')}
        </ButtonLink>
        <Button variant="soft" className={cn('flex-1', GREY)} onClick={() => void share()}>
          {t('profile.share')}
        </Button>
        <IconLink to={paths.settings} label={t('profile.settingsLabel')} tone="tile" className={SQUARE}>
          <Fa name="gear" className="text-xl" />
        </IconLink>
      </div>
      <AccountSwitch />
    </>
  );
}

/** What the buttons look like to a visitor. Only a picture: nothing can be pressed and nothing is sent. */
function PreviewActions() {
  const { t } = useTranslation();
  const base = 'flex h-11 flex-1 items-center justify-center rounded-xl text-sm font-extrabold';
  return (
    <div aria-hidden="true" className="flex gap-2">
      <span className={cn(base, 'bg-ptGreen-600 text-white')}>{t('profile.friend.add')}</span>
      <span className={cn(base, 'bg-slate-200 text-slate-900')}>{t('profile.message')}</span>
      <span className={cn(SQUARE, 'flex flex-none items-center justify-center')}>
        <Ellipsis size={18} aria-hidden="true" />
      </span>
    </div>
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
      <div className="flex gap-2">
        <IconButton label={t('profile.more')} tone="tile" className={cn(SQUARE, 'ml-auto')} onClick={onMore}>
          <Ellipsis size={18} aria-hidden="true" />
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
          className={cn('flex-1', GREY)}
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
          <Button className="flex-1 font-extrabold" disabled={busy || !profile.requestId} onClick={() => profile.requestId && accept.mutate(profile.requestId, { onError: fail })}>
            {t('profile.friend.confirm')}
          </Button>
          <Button variant="soft" className={cn('flex-1', GREY)} disabled={busy || !profile.requestId} onClick={() => profile.requestId && decline.mutate(profile.requestId, { onError: fail })}>
            {t('profile.friend.delete')}
          </Button>
        </>
      );
      break;
    case 'friends':
      main = (
        <Button variant="soft" className={cn('flex-1', GREY)} aria-label={t('profile.friend.friendsLabel', { name: profile.name })} icon={<UserCheck size={16} aria-hidden="true" />} onClick={onMore}>
          {t('profile.friend.friends')}
        </Button>
      );
      break;
    default:
      main = (
        <Button className="flex-1 font-extrabold" loading={send.isPending} aria-label={t('profile.friend.addLabel', { name: profile.name })} onClick={() => send.mutate(profile.id, { onError: fail })}>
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
          className={cn('flex-1', GREY)}
          loading={open.isPending}
          onClick={() => open.mutate(profile.id, { onSuccess: (chat) => navigate(paths.chat(chat.id)), onError: fail })}
        >
          {t('profile.message')}
        </Button>
      )}
      <IconButton label={t('profile.more')} tone="tile" onClick={onMore} className={SQUARE}>
        <Ellipsis size={18} aria-hidden="true" />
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
        <h2 className="m-0 pb-2 pr-12 text-[21px] font-extrabold leading-snug text-slate-900" aria-hidden="true">
          {t('profile.menu.title', { name })}
        </h2>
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
      <button
        type="button"
        onClick={onClick}
        className={cn('flex min-h-14 w-full items-center gap-3.5 rounded-xl px-1 text-left text-[15px] font-bold transition-colors hover:bg-slate-50', danger ? 'text-ptRed-600' : 'text-slate-900')}
      >
        <Icon size={22} aria-hidden="true" />
        {children}
      </button>
    </li>
  );
}

function BlockedCard({ profile }: { profile: UserProfile }) {
  const { t } = useTranslation();
  const block = useToggleBlock();
  return (
    <section className="flex-none bg-white px-4 py-6 text-center">
      <h2 className="m-0 text-[17px] font-extrabold text-ink">{t('profile.blocked.title', { name: profile.name })}</h2>
      <p className="m-0 mb-4 mt-2 text-sm leading-[21px] text-muted">{t('profile.blocked.body', { name: profile.name })}</p>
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
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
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
  const images = postImages(post.media);
  const video = postVideo(post.media);
  const thumb = images[0] ? mediaSrc(images[0].url) : null;
  const topic = post.topic ? t(`common.topics.${post.topic}`) : '';
  const text = post.text.trim() || (video ? t('common.media.video') : images.length > 0 ? t('common.media.photo') : '');
  const footer = help
    ? t(post.solved ? 'post.answersSolved' : 'post.answersOpen', { count: post.replyCount })
    : `${t('common.count.likes', { count: post.likeCount })} · ${t('common.count.comments', { count: post.replyCount })}`;

  return (
    <li>
      <Link to={video ? paths.video(post.id) : paths.post(post.id)} className="flex gap-3 rounded-2xl border border-line p-3.5 transition hover:bg-slate-50">
        <span className="flex min-w-0 flex-1 flex-col gap-2">
          {help ? (
            <span className="flex flex-wrap gap-1.5">
              <span className="block h-[26px] rounded-[13px] bg-tone-4-bg px-2.5 text-xs font-extrabold leading-[26px] text-tone-4-fg">{t('post.askBadge')}</span>
              {(topic || time) && <span className="block h-[26px] min-w-0 truncate rounded-[13px] bg-slate-100 px-2.5 text-xs font-bold leading-[26px] text-muted">{[topic, time].filter(Boolean).join(' · ')}</span>}
            </span>
          ) : (
            <span className="text-xs font-bold text-muted-2">{`${time} · ${t(`common.audience.${post.audience}`)}`}</span>
          )}
          <span className="line-clamp-3 block break-words text-[15px] leading-[22px] text-ink">{text}</span>
          <span className={cn('block text-[13px] font-bold', help && post.solved ? 'text-ptGreen-600' : 'text-muted')}>{footer}</span>
        </span>
        {thumb && (
          <span className="relative h-16 w-16 flex-none">
            <img src={thumb} alt="" loading="lazy" className="h-full w-full rounded-xl bg-slate-100 object-cover" />
            {images.length > 1 && (
              <span aria-hidden="true" className="absolute bottom-1 right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-black/60 px-1 text-[11px] font-bold text-white">
                +{images.length - 1}
              </span>
            )}
          </span>
        )}
      </Link>
    </li>
  );
}

function PhotosPanel({ profile }: { profile: UserProfile }) {
  const { t } = useTranslation();
  const photos = useUserPhotos(profile.id);
  // One tile for each picture (a post can have up to ten), or one tile for a video. Each tile opens its post.
  const tiles = (photos.data?.pages.flatMap((pg) => pg.items) ?? []).flatMap((p) => {
    const video = postVideo(p.media);
    if (video) return [{ key: `${p.id}-v`, post: p, media: video }];
    return postImages(p.media).map((media, i) => ({ key: `${p.id}-${i}`, post: p, media }));
  });

  return (
    <section aria-label={t('profile.tabs.photos')}>
      {photos.isPending && <Loading className="py-8" />}
      {photos.isError && <ErrorState error={photos.error} onRetry={() => void photos.refetch()} />}
      {photos.isSuccess && tiles.length === 0 && <EmptyState body={t('profile.noPhotos')} className="py-8" />}
      <ul className="m-0 grid list-none grid-cols-3 gap-1 overflow-hidden rounded-[14px] p-0">
        {tiles.map(({ key, post: p, media }) => {
          const video = media.type === 'video';
          return (
            <li key={key}>
              <Link to={video ? paths.video(p.id) : paths.post(p.id)} className="relative block h-[114px] bg-night">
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

/** The quick facts: trade, where the person lives and comes from, languages with their level, skills. The phone number is always private. */
function OverviewPanel({ profile, full, mine }: { profile: UserProfile; full: boolean; mine: boolean }) {
  const { t } = useTranslation();
  const city = cityLabel(t, profile.city);
  const district = districtLabel(t, profile.district);
  const place = [city, full ? profile.area : null].filter(Boolean).join(', ');
  const none = t('profile.about.notShared');
  const languages = profile.languages.map((l) => languageLine(t, l));

  return (
    <section aria-label={t('profile.tabs.overview')}>
      {mine && <TrustEntry />}
      <dl className="m-0">
        {profile.trade && <AboutRow label={t('work.overview.trade')}>{profile.trade}</AboutRow>}
        <AboutRow label={t('profile.about.livesIn')}>{place || none}</AboutRow>
        {full && <AboutRow label={t('profile.about.from')}>{district ? t('profile.about.fromValue', { district }) : none}</AboutRow>}
        {languages.length > 0 ? (
          <AboutRow label={t('work.overview.languages')}>
            {languages.map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </AboutRow>
        ) : (
          full && <AboutRow label={t('profile.about.speaks')}>{profile.speaks || none}</AboutRow>
        )}
        {profile.skills.length > 0 && (
          <AboutRow label={t('work.overview.skills')}>
            <span className="flex flex-wrap justify-end gap-1.5">
              {profile.skills.map((skill) => (
                <span key={skill} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-ink">
                  {skill}
                </span>
              ))}
            </span>
          </AboutRow>
        )}
        <AboutRow label={t('profile.about.phone')}>
          <span className="inline-flex items-center gap-1.5">
            <Lock size={14} strokeWidth={2.4} aria-hidden="true" />
            {t('profile.about.private')}
          </span>
        </AboutRow>
      </dl>
    </section>
  );
}

function AboutRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line-3 px-1 py-3 text-sm last:border-b-0">
      <dt className="flex-none font-semibold text-muted">{label}</dt>
      <dd className="m-0 min-w-0 break-words text-right font-bold text-ink">{children}</dd>
    </div>
  );
}
