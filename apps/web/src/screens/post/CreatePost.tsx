import type { CreatePostBody, TagInfo } from '@banglarmokh/contracts';
import { maxPostImages } from '@banglarmokh/contracts/constants';
import { blockedTagsIn } from '@banglarmokh/contracts/tags';
import type { TFunction } from 'i18next';
import { Check, ChevronDown, Eye, Globe, ImageIcon, Plus, ShieldAlert, Users, UsersRound, Video as VideoIcon, X } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { MediaGrid } from '@/components/post/MediaGrid';
import { PostPreview, buildPreviewPost } from '@/components/post/PostPreview';
import type { PreviewMedia } from '@/components/post/PostCard';
import { TagInput } from '@/components/post/TagInput';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Chip';
import { IconButton } from '@/components/ui/IconButton';
import { Sheet } from '@/components/ui/Sheet';
import { InlineError } from '@/components/ui/States';
import { TopBar } from '@/components/ui/TopBar';
import { useGroups } from '@/lib/api/hooks/groups';
import { useCreatePost } from '@/lib/api/hooks/posts';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { useGoBack } from '@/lib/navigation';
import { paths } from '@/lib/paths';
import { GRID_MAX_TILES } from '@/lib/media';
import { PhotoQueue, type NewPhoto, type PhotoItem } from '@/lib/photo-uploads';
import { useSession } from '@/lib/session';
import { joinTags, maxTags, tagForOldTopic, tagFromParam } from '@/lib/tags';
import { ACCEPT, checkFile, readImageSize, readVideoDuration, shrinkImage, uploadFile, useObjectUrl, type FileProblem } from '@/lib/upload';
import { firstName } from '@/lib/people';

type Mode = 'post' | 'help';
type Audience = { type: 'public' } | { type: 'friends' } | { type: 'group'; id: string; name: string };
/** The chosen video and its length. */
interface PickedVideo {
  file: File;
  duration: number | null;
}

const MAX_TEXT = 2000;

/** Screens 6 and 7: write a post or ask for help. */
export function CreatePost() {
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const navigate = useNavigate();
  const close = useGoBack('/');
  const [params] = useSearchParams();
  const groups = useGroups('mine');
  const create = useCreatePost();

  const [mode, setMode] = useState<Mode>(params.get('kind') === 'help' ? 'help' : 'post');
  const [text, setText] = useState('');
  // "?tag=nif" comes from the shortcuts on the home screen (NIF / Help, Room Share). An old address with "?topic=housing" still works:
  // it becomes the matching tag (#room). Only a usable tag is accepted.
  const [chosen, setChosenTags] = useState<TagInfo[]>(() => {
    const first = tagFromParam(params.get('tag')) ?? tagFromParam(tagForOldTopic(params.get('topic')));
    return first ? [first] : [];
  });
  const [audienceChoice, setChosen] = useState<Audience | null>(null);
  const [picker, setPicker] = useState(false);
  // A post has up to ten photos, or one video. Never both: choosing one kind removes the other (and says so).
  // Photos are sent as soon as they are picked, by this queue (see lib/photo-uploads.ts). Pressing Post only waits for the last ones.
  const [queue] = useState(
    () =>
      new PhotoQueue({
        prepare: shrinkImage,
        send: (file, report, signal) => uploadFile('image', file, file.name, { onProgress: report, signal }),
        describe: errorText,
      }),
  );
  const { items, waitUntil } = useSyncExternalStore(queue.subscribe, queue.getSnapshot);
  const [video, setVideo] = useState<PickedVideo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  /** The small menu of one photo, or the list of all photos (for the ones the grid hides behind "+N"). */
  const [menu, setMenu] = useState<{ kind: 'one'; id: number } | { kind: 'all' } | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  // When a post failed after the video was uploaded, do not upload the same file again. (Photos remember it themselves.)
  const uploaded = useRef(new Map<Blob, string>());
  const videoUrl = useObjectUrl(video?.file ?? null);

  // Leaving the screen stops the sending and gives the temporary picture addresses back. The server removes unused uploads after 24 hours.
  useEffect(() => () => queue.dispose(), [queue]);

  // "?group=<id>" comes from a group page: start with that group chosen, if the person is a member.
  const presetId = params.get('group');
  const preset = presetId ? groups.data?.items.find((g) => g.id === presetId && g.joined) : undefined;
  const audience: Audience = audienceChoice ?? (preset ? { type: 'group', id: preset.id, name: preset.name } : { type: 'public' });

  if (!me) return null;

  const clean = text.trim();
  const hasMedia = items.length > 0 || video !== null;
  const left = MAX_TEXT - text.length;
  // The Tags box and the tags written in the text (#room) are one list: up to five. A blocked word is refused here, and by the server too.
  const joined = joinTags(chosen, text);
  const blocked = blockedTagsIn(text);
  const tooManyTags = joined.all.length > maxTags;
  // Like Facebook: a normal post can be only photos or a video. A question for help always needs words and at least one tag.
  const valid = (mode === 'help' ? clean.length > 0 && joined.all.length > 0 : clean.length > 0 || hasMedia) && blocked.length === 0 && !tooManyTags;
  const sending = busy || create.isPending;

  /** Photos: any number at once, up to the limit. Wrong or too big files are skipped, and the first problem is told. */
  const onPickImages = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    setError(null);
    setNote(null);

    let problem: FileProblem | null = null;
    const same = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;
    const have = queue.getSnapshot().items;
    const fresh: File[] = [];
    for (const file of files) {
      const found = checkFile('image', file);
      if (found) problem ??= found;
      else if (!have.some((m) => same(m.file, file)) && !fresh.some((f) => same(f, file))) fresh.push(file);
    }
    const room = maxPostImages - have.length;
    const take = fresh.slice(0, Math.max(0, room));
    const skipped = fresh.length - take.length;

    const added: NewPhoto[] = await Promise.all(
      take.map(async (file) => {
        const url = URL.createObjectURL(file);
        const size = await readImageSize(url);
        return { file, url, width: size?.width ?? null, height: size?.height ?? null };
      }),
    );
    // Never more than the limit, even if two choices finish at the same time: the room is counted again now.
    const room2 = Math.max(0, maxPostImages - queue.getSnapshot().items.length);
    for (const extra of added.slice(room2)) URL.revokeObjectURL(extra.url);
    queue.add(added.slice(0, room2));
    if (added.length > 0 && video) {
      setVideo(null);
      setNote(t('post.create.replacesVideo'));
    } else if (skipped > 0) {
      setNote(t('post.create.tooMany', { count: skipped, max: maxPostImages }));
    }
    if (problem) setError(t(`common.media.${problem}`));
  };

  /** One video. It takes the place of any photos. */
  const onPickVideo = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const problem = checkFile('video', file);
    if (problem) {
      setError(t(`common.media.${problem}`));
      return;
    }
    setError(null);
    setNote(null);
    const duration = await readVideoDuration(file);
    setVideo({ file, duration });
    if (queue.getSnapshot().items.length > 0) {
      queue.clear();
      setMenu(null);
      setNote(t('post.create.replacesPhotos'));
    }
  };

  /** What the grid's tap button does: the one photo's menu, or (for the "+N" square) the list of all photos. */
  const pickPhoto = (index: number) => {
    const photo = items[index];
    if (!photo) return;
    setMenu(items.length > GRID_MAX_TILES && index === GRID_MAX_TILES - 1 ? { kind: 'all' } : { kind: 'one', id: photo.id });
  };

  const submit = async () => {
    if (!valid || sending) return;
    setError(null);
    setBusy(true);
    try {
      let media: CreatePostBody['media'];
      if (items.length > 0) {
        // The photos have been sending since they were picked: only the unfinished ones are left to wait for.
        await queue.settled();
        const now = queue.getSnapshot().items;
        if (now.length === 0 || now.some((m) => m.state !== 'done' || !m.remote)) {
          setError(t('post.create.photosNotSent'));
          return;
        }
        media = now.map((m) => ({ type: 'image' as const, url: m.remote ?? '' }));
      } else if (video) {
        const url = uploaded.current.get(video.file) ?? (await uploadFile('video', video.file, video.file.name));
        uploaded.current.set(video.file, url);
        media = [{ type: 'video', url, ...(video.duration !== null ? { durationSec: video.duration } : {}) }];
      }
      const body: CreatePostBody = {
        kind: mode,
        text: clean,
        audience: audience.type,
        ...(audience.type === 'group' ? { groupId: audience.id } : {}),
        // The tags of the box; the server reads the tags written in the text with the same rule.
        ...(chosen.length > 0 ? { tags: chosen.map((tag) => tag.label) } : {}),
        ...(media ? { media } : {}),
      };
      const post = await create.mutateAsync(body);
      navigate(mode === 'help' ? paths.post(post.id) : paths.home, { replace: true });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const audienceLabel =
    audience.type === 'public' ? t('post.create.audiencePublic') : audience.type === 'friends' ? t('post.create.audienceFriends') : t('post.create.audienceGroup', { name: audience.name });
  const AudienceIcon = audience.type === 'public' ? Globe : audience.type === 'friends' ? Users : UsersRound;

  const photoOn = items.length > 0;
  const canPreview = clean.length > 0 || hasMedia;
  const pictures = items.map((m) => ({ src: m.url, width: m.width, height: m.height }));
  const stillSending = items.some((m) => m.state === 'waiting' || m.state === 'sending');
  const ready = items.filter((m) => m.state === 'done').length;

  // What the Preview shows: the post as the server would send it, with the pictures and the tags of this screen.
  const previewPost = buildPreviewPost({ me, kind: mode, text: clean, tags: joined.all, audience: audience.type, group: audience.type === 'group' ? { id: audience.id, name: audience.name } : null });
  const previewMedia: PreviewMedia = {
    pictures,
    video: video && videoUrl ? { src: videoUrl, width: null, height: null, durationSec: video.duration } : null,
  };

  return (
    <Screen className="bg-white">
      <TopBar
        title={mode === 'help' ? t('post.create.titleHelp') : t('post.create.titlePost')}
        className="h-[75px] gap-2 bg-transparent px-3 pt-2.5"
        leading={
          <IconButton label={t('common.close')} onClick={close} className="text-ink">
            <X size={22} strokeWidth={2.2} aria-hidden="true" />
          </IconButton>
        }
        right={
          <Button size="sm" className="h-10 flex-none rounded-full px-5 text-[15px]" disabled={!valid} loading={sending} onClick={() => void submit()}>
            {t('post.create.submit')}
          </Button>
        }
      />

      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-3 pt-4">
        <div className="flex flex-none items-center gap-3">
          <Avatar user={me} size={46} />
          <div className="flex min-w-0 flex-col gap-1">
            <div className="truncate text-[15px] font-extrabold">{me.name}</div>
            <button
              type="button"
              onClick={() => setPicker(true)}
              aria-label={`${t('post.create.audience')}: ${audienceLabel}`}
              className="inline-flex h-[30px] max-w-full items-center gap-[5px] self-start rounded-full border-[1.5px] border-line-2 bg-white px-2.5 text-[12px] font-bold text-ink"
            >
              <AudienceIcon size={14} strokeWidth={2.2} aria-hidden="true" />
              <span className="truncate">{audienceLabel}</span>
              <ChevronDown size={12} strokeWidth={3} aria-hidden="true" />
            </button>
          </div>
        </div>

        <Segmented
          label={t('post.create.modes')}
          value={mode}
          onChange={setMode}
          options={[
            { id: 'post', label: t('post.create.modePost') },
            { id: 'help', label: t('post.create.modeHelp') },
          ]}
        />

        <div className="flex-none">
          <label htmlFor="post-text" className="sr-only-label">
            {t('post.create.textLabel')}
          </label>
          <textarea
            id="post-text"
            value={text}
            maxLength={MAX_TEXT}
            onChange={(e) => setText(e.target.value)}
            placeholder={mode === 'help' ? t('post.create.placeholderHelp') : t('post.create.placeholderPost', { name: firstName(me.name) })}
            aria-describedby="post-warn"
            className="block min-h-[130px] w-full resize-none border-0 bg-transparent p-0 text-[19px] leading-7 text-ink outline-none"
          />
          {left <= 200 && <p className="m-0 mt-1 text-right text-[12px] text-muted-2">{t('post.create.left', { count: left })}</p>}
          {blocked.length > 0 && <InlineError>{t('post.tags.blockedInText', { tag: blocked[0] })}</InlineError>}
          {tooManyTags && <InlineError>{t('post.tags.tooMany', { max: maxTags })}</InlineError>}
        </div>

        {items.length > 0 && (
          <section aria-label={t('post.create.photo')} className="-mx-4 flex flex-none flex-col gap-2">
            {/* The same grid, drawn by the same code, as the feed uses: what you see here is what people see. */}
            <MediaGrid
              pictures={pictures}
              author={me.name}
              onPick={pickPhoto}
              pickLabel={(i) => pickLabel(t, items, i)}
              overlay={(i) => <PhotoStatus item={items[i]} />}
            />
            <p className="m-0 px-4 text-[13px] leading-[18px] text-muted">{t('post.create.feedLine')}</p>
            <div className="flex items-center justify-between gap-2 px-4">
              <h2 className="m-0 text-[13px] font-bold text-muted">{t('post.create.photoCount', { count: items.length, max: maxPostImages })}</h2>
              {items.length < maxPostImages && (
                <button
                  type="button"
                  aria-label={t('post.create.addMore')}
                  disabled={sending}
                  onClick={() => photoInput.current?.click()}
                  className="inline-flex h-11 items-center gap-1.5 rounded-full bg-slate-100 px-4 text-[14px] font-bold text-ink transition-colors hover:bg-slate-200 disabled:opacity-50"
                >
                  <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
                  <span aria-hidden="true">{t('post.create.addMoreShort')}</span>
                </button>
              )}
            </div>
            {stillSending && (
              <p role="status" className="m-0 px-4 text-[13px] leading-5 text-muted">
                {waitUntil !== null ? t('post.create.waiting') : t('post.create.photosReady', { done: ready, total: items.length })}
              </p>
            )}
            <p className="m-0 mx-4 flex items-start gap-2 rounded-[14px] bg-[#fbf1e1] px-3.5 py-3 text-[13px] leading-[19px] text-[#5c3d00]">
              <ShieldAlert size={18} className="mt-px flex-none" aria-hidden="true" />
              {t('post.create.docWarn')}
            </p>
          </section>
        )}

        {video && videoUrl && (
          <div className="relative h-[200px] flex-none overflow-hidden rounded-2xl bg-night">
            <video src={videoUrl} controls playsInline preload="metadata" aria-label={t('post.create.selectedVideo')} className="block h-full w-full object-cover" />
            <button
              type="button"
              aria-label={t('post.create.removeMedia')}
              disabled={sending}
              onClick={() => setVideo(null)}
              className="on-dark absolute right-2.5 top-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-ink/70 text-white disabled:opacity-50"
            >
              <X size={16} strokeWidth={3} aria-hidden="true" />
            </button>
          </div>
        )}

        {note && (
          <p role="status" className="m-0 flex-none text-[13px] leading-5 text-muted">
            {note}
          </p>
        )}

        <TagInput chosen={chosen} onChange={setChosenTags} fromText={joined.fromText} required={mode === 'help'} disabled={sending} />
        {mode === 'help' && (
          <p className="m-0 flex-none rounded-[14px] bg-tone-4-bg px-3.5 py-3 text-[13px] leading-[19px] text-[#1b3d5e]">
            <Trans i18nKey="post.create.helpNote" components={{ b: <strong /> }} />
          </p>
        )}

        {/* Safety reminder: shown for every post, because public posts are visible to everyone. */}
        <p id="post-warn" className="m-0 flex flex-none items-start gap-2 rounded-[14px] bg-[#fbf1e1] px-3.5 py-3 text-[13px] leading-[19px] text-[#5c3d00]">
          <ShieldAlert size={18} className="mt-px flex-none" aria-hidden="true" />
          {t('post.create.warn')}
        </p>

        {error && (
          <div className="flex-none">
            <InlineError>{error}</InlineError>
          </div>
        )}
        {busy && video && (
          <p role="status" className="m-0 flex-none text-[13px] text-muted">
            {t('post.create.uploading')}
          </p>
        )}
      </main>

      <section className="flex flex-none flex-col gap-2 border-t border-line px-3 pb-[max(22px,env(safe-area-inset-bottom))] pt-2.5" aria-label={t('post.create.addToPost')}>
        <h2 className="m-0 pl-1 text-[12px] font-bold text-muted-2">{t('post.create.addToPost')}</h2>
        <div className="flex gap-2">
          <AddButton
            label={t('post.create.photo')}
            on={photoOn}
            disabled={sending || items.length >= maxPostImages}
            icon={<ImageIcon size={20} strokeWidth={2.2} className="text-brand" aria-hidden="true" />}
            onClick={() => photoInput.current?.click()}
          />
          <AddButton
            label={t('post.create.video')}
            on={video !== null}
            disabled={sending}
            icon={<VideoIcon size={20} strokeWidth={2.2} className="text-danger" aria-hidden="true" />}
            onClick={() => videoInput.current?.click()}
          />
          <AddButton
            label={t('post.create.preview')}
            on={false}
            popup
            disabled={sending || !canPreview}
            icon={<Eye size={20} strokeWidth={2.2} className="text-tone-4-fg" aria-hidden="true" />}
            onClick={() => setPreviewing(true)}
          />
        </div>
        <input ref={photoInput} type="file" accept={ACCEPT.image} multiple className="hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => void onPickImages(e)} />
        <input ref={videoInput} type="file" accept={ACCEPT.video} className="hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => void onPickVideo(e)} />
      </section>

      <PostPreview
        open={previewing}
        onClose={() => setPreviewing(false)}
        onPost={() => {
          setPreviewing(false);
          void submit();
        }}
        canPost={valid && !sending}
        posting={sending}
        post={previewPost}
        media={previewMedia}
      />

      <PhotosSheet
        menu={menu}
        items={items}
        onClose={() => setMenu(null)}
        onMakeFirst={(id) => {
          queue.makeFirst(id);
          if (menu?.kind === 'one') setMenu(null);
        }}
        onRemove={(id) => {
          queue.remove(id);
          setNote(null);
          if (menu?.kind === 'one' || queue.getSnapshot().items.length === 0) setMenu(null);
        }}
        onRetry={(id) => {
          queue.retry(id);
          setError(null);
          if (menu?.kind === 'one') setMenu(null);
        }}
      />

      <Sheet open={picker} onClose={() => setPicker(false)} title={t('post.create.chooseAudience')}>
        <h3 className="m-0 mb-3 pr-10 text-base font-bold text-slate-900" aria-hidden="true">
          {t('post.create.chooseAudience')}
        </h3>
        <div role="radiogroup" aria-label={t('post.create.audience')} className="flex max-h-[50dvh] flex-col gap-1.5 overflow-y-auto">
          <AudienceOption selected={audience.type === 'public'} icon={<Globe size={20} aria-hidden="true" />} title={t('post.create.audiencePublic')} body={t('post.create.publicDesc')} onSelect={() => { setChosen({ type: 'public' }); setPicker(false); }} />
          <AudienceOption selected={audience.type === 'friends'} icon={<Users size={20} aria-hidden="true" />} title={t('post.create.audienceFriends')} body={t('post.create.friendsDesc')} onSelect={() => { setChosen({ type: 'friends' }); setPicker(false); }} />
          {(groups.data?.items ?? [])
            .filter((g) => g.joined)
            .map((g) => (
              <AudienceOption
                key={g.id}
                selected={audience.type === 'group' && audience.id === g.id}
                icon={<UsersRound size={20} aria-hidden="true" />}
                title={t('post.create.audienceGroup', { name: g.name })}
                body={t('post.create.groupDesc')}
                onSelect={() => { setChosen({ type: 'group', id: g.id, name: g.name }); setPicker(false); }}
              />
            ))}
          {!groups.isPending && !(groups.data?.items ?? []).some((g) => g.joined) && <p className="m-0 px-1 pt-1 text-[13px] text-muted">{t('post.create.noGroups')}</p>}
        </div>
      </Sheet>
    </Screen>
  );
}

/** A square in the "Add to your post" bar: icon above a small label. `popup` marks a button that opens a pop-up (Preview) instead of toggling something. */
function AddButton({ label, icon, on, onClick, disabled = false, popup = false }: { label: string; icon: React.ReactNode; on: boolean; onClick: () => void; disabled?: boolean; popup?: boolean }) {
  return (
    <button
      type="button"
      {...(popup ? { 'aria-haspopup': 'dialog' as const } : { 'aria-pressed': on })}
      disabled={disabled}
      onClick={onClick}
      className={cn('flex h-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-[14px] text-[11px] font-bold text-ink disabled:opacity-50', on ? 'bg-brand-tint' : 'bg-field')}
    >
      {icon}
      {label}
    </button>
  );
}

interface OptionProps {
  selected: boolean;
  icon: React.ReactNode;
  title: string;
  body: string;
  onSelect: () => void;
}

function AudienceOption({ selected, icon, title, body, onSelect }: OptionProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn('flex min-h-[60px] items-center gap-3 rounded-2xl border-[1.5px] px-3.5 py-2.5 text-left', selected ? 'border-brand bg-brand-tint-2' : 'border-line bg-white')}
    >
      <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-page text-brand">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-extrabold">{title}</span>
        <span className="block text-[13px] text-muted">{body}</span>
      </span>
      {selected && <Check size={20} className="flex-none text-brand" aria-hidden="true" />}
    </button>
  );
}


/** The spoken name of the button that covers one picture of the grid. */
function pickLabel(t: TFunction, items: readonly PhotoItem[], index: number): string {
  const number = index + 1;
  const total = items.length;
  if (total > GRID_MAX_TILES && index === GRID_MAX_TILES - 1) return t('post.create.allPhotos', { count: total });
  return items[index]?.state === 'failed' ? t('post.create.photoFailed', { number, total }) : t('post.create.photoActions', { number, total });
}

/** On top of a picture while it is not on the server yet: a circle that fills while it is sent, or a red "!" when it was not sent. */
function PhotoStatus({ item }: { item: PhotoItem | undefined }) {
  const { t } = useTranslation();
  if (!item || item.state === 'done') return null;
  if (item.state === 'failed') {
    return (
      <span aria-hidden="true" className="absolute inset-0 z-[5] flex flex-col items-center justify-center gap-1 bg-black/55 px-2 text-center text-white">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-ptRed-600 text-lg font-extrabold">!</span>
        <span className="text-[12px] font-semibold leading-4">{t('post.create.notSent')}</span>
      </span>
    );
  }
  const RADIUS = 15;
  const LENGTH = 2 * Math.PI * RADIUS;
  // A little is always drawn, so a photo that is still being made smaller already looks busy.
  const shown = item.state === 'sending' ? Math.max(0.08, item.progress) : 0;
  return (
    <span aria-hidden="true" className="absolute left-2 top-2 z-[5] flex h-9 w-9 items-center justify-center rounded-full bg-black/55">
      <svg viewBox="0 0 36 36" className="h-7 w-7 -rotate-90">
        <circle cx="18" cy="18" r={RADIUS} fill="none" stroke="white" strokeOpacity="0.3" strokeWidth="4" />
        <circle cx="18" cy="18" r={RADIUS} fill="none" stroke="white" strokeWidth="4" strokeLinecap="round" strokeDasharray={LENGTH} strokeDashoffset={LENGTH * (1 - shown)} />
      </svg>
    </span>
  );
}

interface PhotosSheetProps {
  menu: { kind: 'one'; id: number } | { kind: 'all' } | null;
  items: readonly PhotoItem[];
  onClose: () => void;
  onMakeFirst: (id: number) => void;
  onRemove: (id: number) => void;
  onRetry: (id: number) => void;
}

/** Tap a photo: "Make first" (the first photo is the big one) and "Remove". The "+N" square opens the same choices for every photo. */
function PhotosSheet({ menu, items, onClose, onMakeFirst, onRemove, onRetry }: PhotosSheetProps) {
  const { t } = useTranslation();
  const shown = menu === null ? [] : menu.kind === 'all' ? items : items.filter((m) => m.id === menu.id);
  const title = menu?.kind === 'all' ? t('post.create.allPhotosTitle') : t('post.create.menuTitle');
  return (
    <Sheet open={menu !== null && shown.length > 0} onClose={onClose} title={title}>
      <h3 className="m-0 mb-3 pr-12 text-base font-bold text-slate-900" aria-hidden="true">
        {title}
      </h3>
      <ul className="m-0 flex max-h-[60dvh] list-none flex-col gap-3 overflow-y-auto p-0">
        {shown.map((m) => {
          const position = items.findIndex((x) => x.id === m.id);
          return (
            <li key={m.id} className="flex flex-col gap-2 rounded-2xl border border-line p-2.5">
              <div className="flex items-center gap-3">
                <img src={m.url} alt="" decoding="async" className="h-14 w-14 flex-none rounded-lg bg-slate-200 object-cover" />
                <div className="min-w-0">
                  <p className="m-0 text-[15px] font-bold text-ink">{t('post.create.photoNumber', { number: position + 1 })}</p>
                  <p className={cn('m-0 text-[13px] leading-[18px]', m.state === 'failed' ? 'text-ptRed-600' : 'text-muted')}>
                    {m.state === 'done' ? t('post.create.stateDone') : m.state === 'failed' ? (m.problem ?? t('post.create.notSent')) : t('post.create.stateSending')}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {m.state === 'failed' && (
                  <Button variant="soft" size="lg" className="min-w-0 flex-1" onClick={() => onRetry(m.id)}>
                    {t('post.create.retry')}
                  </Button>
                )}
                {position > 0 && (
                  <Button variant="soft" size="lg" className="min-w-0 flex-1" onClick={() => onMakeFirst(m.id)}>
                    {t('post.create.makeFirst')}
                  </Button>
                )}
                <Button variant="soft" size="lg" className="min-w-0 flex-1 text-danger" onClick={() => onRemove(m.id)}>
                  {t('post.create.removeOne')}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
