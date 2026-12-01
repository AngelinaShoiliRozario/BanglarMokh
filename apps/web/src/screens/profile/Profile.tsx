import type { Post, UserProfile } from '@banglarmokh/contracts';
import { Ellipsis, Flag, House, Lock, MapPin, MessageCircle, Play, Settings as SettingsIcon, ShieldBan, UserCheck, UserMinus, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { brand } from '@/brand';
import { Screen } from '@/components/layout/Screen';
import { Avatar } from '@/components/ui/Avatar';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { BackButton, IconButton, IconLink } from '@/components/ui/IconButton';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState, ErrorState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { mediaSrc } from '@/lib/api/http';
import { useOpenDirectChat } from '@/lib/api/hooks/chats';
import { useAcceptRequest, useCancelRequest, useDeclineRequest, useSendFriendRequest, useUnfriend } from '@/lib/api/hooks/friends';
import { useProfile, useToggleBlock, useUserPhotos, useUserPosts } from '@/lib/api/hooks/users';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { cityLabel, clock, districtLabel, relativeTime } from '@/lib/format';
import { paths } from '@/lib/paths';
import { useSession } from '@/lib/session';

type TabId = 'posts' | 'photos' | 'about';

/** Screens 17: your own profile (/profile) and other people's profiles (/u/:id). */
export function Profile() {
  const { id } = useParams();
  const me = useSession((s) => s.me);
  const userId = id ?? me?.id;
  const profile = useProfile(userId);

  // Your own profile has one address, so there is never a second, different-looking copy.
  if (id && me && id === me.id) return <Navigate to="/profile" replace />;

  if (profile.isPending || profile.isError) {
    return (
      <Screen className="bg-page">
        <header className="flex h-14 flex-none items-center px-2">
          <BackButton fallback="/" />
        </header>
        {profile.isPending ? <Loading /> : <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />}
      </Screen>
    );
  }
  return <ProfileView profile={profile.data} />;
}

function ProfileView({ profile }: { profile: UserProfile }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<TabId>('posts');
  const [sheet, setSheet] = useState<'menu' | 'block' | 'unfriend' | null>(null);
  const own = profile.relation === 'self';
  const full = own || profile.relation === 'friends';
  const cover = mediaSrc(profile.coverUrl);
  const city = cityLabel(t, profile.city);
  const district = districtLabel(t, profile.district);

  return (
    <Screen className="bg-page">
      <main className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pb-4 [&>*]:flex-none">
        <div className="bg-white pb-4">
          <div className="relative h-[168px]">
            {cover ? (
              <img src={cover} alt={t('profile.coverAlt', { name: profile.name })} className="block h-full w-full object-cover" />
            ) : (
              <div aria-hidden="true" className="h-full w-full bg-gradient-to-br from-brand to-brand-dark" />
            )}
            <div className="absolute left-3 top-3.5">
              <BackButton tone="glass" fallback="/" />
            </div>
            {own && (
              <div className="absolute right-3 top-3.5">
                <IconLink to="/settings" label={t('profile.settings')} tone="glass">
                  <SettingsIcon size={20} aria-hidden="true" />
                </IconLink>
              </div>
            )}
            <span className="absolute -bottom-12 left-4 rounded-full border-4 border-white bg-white">
              <Avatar user={profile} size={96} />
            </span>
          </div>

          <div className="flex flex-col gap-2.5 px-4 pt-[58px]">
            <div className="flex flex-col">
              <h1 className="m-0 break-words text-[24px] font-extrabold leading-8 tracking-[-0.4px]">{profile.name}</h1>
              {profile.nameBn && (
                <p lang="bn" className="m-0 font-['Hind_Siliguri'] text-[15px] font-semibold text-muted">
                  {profile.nameBn}
                </p>
              )}
            </div>
            {full && profile.bio && <p className="m-0 whitespace-pre-line break-words text-[14px] leading-[21px]">{profile.bio}</p>}

            {(city || (full && district)) && (
              <ul className="m-0 flex list-none flex-wrap gap-x-3.5 gap-y-1.5 p-0 text-[13px] font-semibold text-muted">
                {city && <Fact icon={MapPin}>{t('profile.livesIn', { place: city })}</Fact>}
                {full && district && <Fact icon={House}>{t('profile.from', { district })}</Fact>}
              </ul>
            )}

            {full ? (
              <ul className="m-0 mt-1 flex list-none gap-2 p-0">
                <Stat value={profile.friendCount} label={t('profile.stats.friends')} />
                <Stat value={profile.groupCount} label={t('profile.stats.groups')} />
                <Stat value={profile.helpedCount} label={t('profile.stats.helped')} highlight />
              </ul>
            ) : (
              !profile.blockedByViewer && <p className="m-0 rounded-2xl bg-page px-3.5 py-3 text-[13px] leading-[18px] text-muted">{t('profile.limited', { name: profile.name })}</p>
            )}

            {own ? <OwnActions profile={profile} /> : <VisitorActions profile={profile} onMore={() => setSheet('menu')} />}
          </div>
        </div>

        {profile.blockedByViewer ? (
          <BlockedCard profile={profile} />
        ) : (
          <div className="flex flex-col gap-3 bg-white px-3 pb-3.5 pt-2.5">
            <div role="group" aria-label={t('profile.tabsLabel')} className="flex gap-1.5">
              {(['posts', 'photos', 'about'] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={tab === id}
                  onClick={() => setTab(id)}
                  className={cn('h-[42px] flex-1 rounded-xl text-[14px] font-extrabold', tab === id ? 'bg-brand text-white' : 'bg-page text-ink')}
                >
                  {t(`profile.tabs.${id}`)}
                </button>
              ))}
            </div>
            {tab === 'posts' && <PostsPanel profile={profile} own={own} />}
            {tab === 'photos' && <PhotosPanel profile={profile} />}
            {tab === 'about' && <AboutPanel profile={profile} full={full} />}
          </div>
        )}
      </main>

      {!own && <ProfileSheets profile={profile} sheet={sheet} setSheet={setSheet} />}
    </Screen>
  );
}

function Fact({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <li className="flex items-center gap-[5px]">
      <Icon size={15} strokeWidth={2.2} className="flex-none" aria-hidden="true" />
      {children}
    </li>
  );
}

function Stat({ value, label, highlight = false }: { value: number; label: string; highlight?: boolean }) {
  return (
    <li className={cn('flex-1 rounded-[14px] px-2 py-2.5 text-center', highlight ? 'bg-brand-tint' : 'bg-field')}>
      <span className={cn('block text-[18px] font-extrabold', highlight && 'text-brand')}>{value}</span>
      <span className={cn('block text-[12px]', highlight ? 'font-bold text-brand' : 'font-semibold text-muted')}>{label}</span>
    </li>
  );
}

/* ---------- actions ---------- */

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
    <div className="flex gap-2">
      <ButtonLink to="/profile/edit" className="flex-1 font-extrabold">
        {t('profile.editButton')}
      </ButtonLink>
      <Button variant="soft" className="flex-1 bg-line font-extrabold" onClick={() => void share()}>
        {t('profile.share')}
      </Button>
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
      <div className="flex gap-2.5">
        <IconButton label={t('profile.more')} className="ml-auto h-11 w-11 rounded-xl bg-line text-ink" onClick={onMore}>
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
          className="flex-1 bg-line font-extrabold"
          loading={open.isPending}
          icon={<MessageCircle size={16} aria-hidden="true" />}
          onClick={() => open.mutate(profile.id, { onSuccess: (chat) => navigate(paths.chat(chat.id)), onError: fail })}
        >
          {t('profile.message')}
        </Button>
      )}
      <IconButton label={t('profile.more')} onClick={onMore} className="h-11 w-11 rounded-xl bg-line text-ink">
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
            <MenuItem icon={ShieldBan} onClick={() => block.mutate({ userId: profile.id, blocked: true }, { onSuccess: () => { close(); toast.show(t('profile.blocked.unblocked', { name })); }, onError: (e) => toast.error(errorText(e)) })}>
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
      <button type="button" onClick={onClick} className={cn('flex min-h-[56px] w-full items-center gap-3.5 rounded-2xl px-1 text-left text-[16px] font-bold active:bg-page', danger ? 'text-danger' : 'text-ink')}>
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
    <section className="mx-3 rounded-2xl bg-white px-4 py-5 text-center">
      <h2 className="m-0 text-[16px] font-extrabold">{t('profile.blocked.title', { name: profile.name })}</h2>
      <p className="m-0 mb-4 mt-1.5 text-[14px] leading-5 text-muted">{t('profile.blocked.body', { name: profile.name })}</p>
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
      {posts.isPending && <Loading />}
      {posts.isError && <ErrorState error={posts.error} onRetry={() => void posts.refetch()} />}
      {posts.isSuccess && items.length === 0 && <EmptyState body={own ? t('profile.noPostsOwn') : t('profile.noPosts')} />}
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
  const thumb = post.media?.type === 'image' ? mediaSrc(post.media.url) : null;
  const topic = post.topic ? t(`common.topics.${post.topic}`) : '';
  const text = post.text.trim() || (post.media ? t(post.media.type === 'video' ? 'common.media.video' : 'common.media.photo') : '');
  const footer = help
    ? t(post.solved ? 'post.answersSolved' : 'post.answersOpen', { count: post.replyCount })
    : `${t('common.count.likes', { count: post.likeCount })} · ${t('common.count.comments', { count: post.replyCount })}`;

  return (
    <li>
      <Link to={post.media?.type === 'video' ? paths.video(post.id) : paths.post(post.id)} className="flex gap-3 rounded-2xl border border-line p-3.5 active:bg-page">
        <span className="flex min-w-0 flex-1 flex-col gap-2">
          {help ? (
            <span className="flex gap-1.5">
              <span className="flex h-[26px] items-center rounded-[13px] bg-tone-4-bg px-2.5 text-[12px] font-extrabold text-tone-4-fg">{t('post.askBadge')}</span>
              <span className="flex h-[26px] min-w-0 items-center truncate rounded-[13px] bg-page px-2.5 text-[12px] font-bold text-muted">{[topic, time].filter(Boolean).join(' · ')}</span>
            </span>
          ) : (
            <span className="text-[12px] font-bold text-muted-2">{`${time} · ${t(`common.audience.${post.audience}`)}`}</span>
          )}
          <span className="line-clamp-3 block break-words text-[15px] leading-[22px]">{text}</span>
          <span className={cn('block text-[13px] font-bold', help && post.solved ? 'text-brand' : 'text-muted')}>{footer}</span>
        </span>
        {thumb && <img src={thumb} alt="" loading="lazy" className="h-16 w-16 flex-none rounded-xl bg-page object-cover" />}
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
      {photos.isPending && <Loading />}
      {photos.isError && <ErrorState error={photos.error} onRetry={() => void photos.refetch()} />}
      {photos.isSuccess && items.length === 0 && <EmptyState body={t('profile.noPhotos')} />}
      <ul className="m-0 grid list-none grid-cols-3 gap-1 overflow-hidden rounded-[14px] p-0">
        {items.map((p) => {
          const media = p.media;
          if (!media) return null;
          const video = media.type === 'video';
          return (
            <li key={p.id}>
              <Link to={video ? paths.video(p.id) : paths.post(p.id)} className="relative block h-[114px] bg-night">
                {video ? (
                  <span className="flex h-full w-full flex-col items-center justify-center gap-1 text-white">
                    <Play size={24} fill="currentColor" aria-hidden="true" />
                    {media.durationSec ? <span className="text-[12px] font-bold">{clock(media.durationSec)}</span> : null}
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
          <span className="inline-flex items-center gap-1.5 text-muted">
            <Lock size={14} aria-hidden="true" />
            {t('profile.about.private')}
          </span>
        </AboutRow>
      </dl>
    </section>
  );
}

function AboutRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line-3 px-1 py-3 last:border-b-0">
      <dt className="flex-none text-[14px] font-semibold text-muted">{label}</dt>
      <dd className="m-0 min-w-0 break-words text-right text-[14px] font-bold">{children}</dd>
    </div>
  );
}
