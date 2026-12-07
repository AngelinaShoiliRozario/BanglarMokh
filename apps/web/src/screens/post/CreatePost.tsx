import type { CreatePostBody } from '@banglarmokh/contracts';
import { maxPostImages, topics } from '@banglarmokh/contracts/constants';
import { Check, ChevronDown, Eye, Globe, ImageIcon, Plus, ShieldAlert, Users, UsersRound, Video as VideoIcon, X } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { PostPreview, buildPreviewPost } from '@/components/post/PostPreview';
import type { PreviewMedia } from '@/components/post/PostCard';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Chip, Segmented } from '@/components/ui/Chip';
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
import { useSession } from '@/lib/session';
import { ACCEPT, checkFile, readImageSize, readVideoDuration, uploadFile, useObjectUrl, type FileProblem } from '@/lib/upload';
import { firstName } from '@/lib/people';

type Topic = (typeof topics)[number];
type Mode = 'post' | 'help';
type Audience = { type: 'public' } | { type: 'friends' } | { type: 'group'; id: string; name: string };
/** A chosen photo: the file, a temporary address to show it with, and its size (so the grid can be chosen). */
interface PickedImage {
  id: number;
  file: File;
  url: string;
  width: number | null;
  height: number | null;
}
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
  // "?topic=housing" comes from the shortcuts on the home screen (Room Share, NIF / Help). Only known topics are accepted.
  const [topic, setTopic] = useState<Topic | null>(() => topics.find((id) => id === params.get('topic')) ?? null);
  const [chosen, setChosen] = useState<Audience | null>(null);
  const [picker, setPicker] = useState(false);
  // A post has up to ten photos, or one video. Never both: choosing one kind removes the other (and says so).
  const [images, setImages] = useState<PickedImage[]>([]);
  const [video, setVideo] = useState<PickedVideo | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);
  // When a post failed after some files were uploaded, do not upload the same files again.
  const uploaded = useRef(new Map<Blob, string>());
  const videoUrl = useObjectUrl(video?.file ?? null);

  // Temporary picture addresses are freed when the screen closes.
  const imagesRef = useRef(images);
  imagesRef.current = images;
  useEffect(
    () => () => {
      for (const m of imagesRef.current) URL.revokeObjectURL(m.url);
    },
    [],
  );

  // "?group=<id>" comes from a group page: start with that group chosen, if the person is a member.
  const presetId = params.get('group');
  const preset = presetId ? groups.data?.items.find((g) => g.id === presetId && g.joined) : undefined;
  const audience: Audience = chosen ?? (preset ? { type: 'group', id: preset.id, name: preset.name } : { type: 'public' });

  if (!me) return null;

  const clean = text.trim();
  const hasMedia = images.length > 0 || video !== null;
  const left = MAX_TEXT - text.length;
  // Like Facebook: a normal post can be only photos or a video. A question for help always needs words and a topic.
  const valid = mode === 'help' ? clean.length > 0 && topic !== null : clean.length > 0 || hasMedia;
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
    const fresh: File[] = [];
    for (const file of files) {
      const found = checkFile('image', file);
      if (found) problem ??= found;
      else if (!images.some((m) => same(m.file, file)) && !fresh.some((f) => same(f, file))) fresh.push(file);
    }
    const room = maxPostImages - images.length;
    const take = fresh.slice(0, Math.max(0, room));
    const skipped = fresh.length - take.length;

    const added: PickedImage[] = await Promise.all(
      take.map(async (file) => {
        const url = URL.createObjectURL(file);
        const size = await readImageSize(url);
        return { id: nextId.current++, file, url, width: size?.width ?? null, height: size?.height ?? null };
      }),
    );
    setImages((prev) => {
      // Never more than the limit, even if two choices finish at the same time.
      const room2 = Math.max(0, maxPostImages - prev.length);
      for (const extra of added.slice(room2)) URL.revokeObjectURL(extra.url);
      return [...prev, ...added.slice(0, room2)];
    });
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
    if (images.length > 0) {
      for (const m of images) URL.revokeObjectURL(m.url);
      setImages([]);
      setNote(t('post.create.replacesPhotos'));
    }
  };

  const removeImage = (id: number) => {
    setNote(null);
    setImages((prev) => {
      const gone = prev.find((m) => m.id === id);
      if (gone) URL.revokeObjectURL(gone.url);
      return prev.filter((m) => m.id !== id);
    });
  };

  const submit = async () => {
    if (!valid || sending) return;
    setError(null);
    setBusy(true);
    try {
      let media: CreatePostBody['media'];
      if (images.length > 0) {
        // One file after the other, so the server is not flooded and the person can see "photo 2 of 5".
        const items: NonNullable<CreatePostBody['media']> = [];
        for (const [index, m] of images.entries()) {
          setProgress({ done: index + 1, total: images.length });
          const url = uploaded.current.get(m.file) ?? (await uploadFile('image', m.file, m.file.name));
          uploaded.current.set(m.file, url);
          items.push({ type: 'image', url });
        }
        media = items;
      } else if (video) {
        setProgress(null);
        const url = uploaded.current.get(video.file) ?? (await uploadFile('video', video.file, video.file.name));
        uploaded.current.set(video.file, url);
        media = [{ type: 'video', url, ...(video.duration !== null ? { durationSec: video.duration } : {}) }];
      }
      const body: CreatePostBody = {
        kind: mode,
        text: clean,
        audience: audience.type,
        ...(audience.type === 'group' ? { groupId: audience.id } : {}),
        ...(topic ? { topic } : {}),
        ...(media ? { media } : {}),
      };
      const post = await create.mutateAsync(body);
      navigate(mode === 'help' ? paths.post(post.id) : paths.home, { replace: true });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const audienceLabel =
    audience.type === 'public' ? t('post.create.audiencePublic') : audience.type === 'friends' ? t('post.create.audienceFriends') : t('post.create.audienceGroup', { name: audience.name });
  const AudienceIcon = audience.type === 'public' ? Globe : audience.type === 'friends' ? Users : UsersRound;

  const photoOn = images.length > 0;
  const canPreview = clean.length > 0 || hasMedia;

  // What the Preview shows: the post as the server would send it, with the pictures of this screen.
  const previewPost = buildPreviewPost({ me, kind: mode, text: clean, topic, audience: audience.type, group: audience.type === 'group' ? { id: audience.id, name: audience.name } : null });
  const previewMedia: PreviewMedia = {
    pictures: images.map((m) => ({ src: m.url, width: m.width, height: m.height })),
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
        </div>

        {images.length > 0 && (
          <section aria-label={t('post.create.photo')} className="flex flex-none flex-col gap-2">
            <h2 className="m-0 text-[13px] font-bold text-muted">{t('post.create.photoCount', { count: images.length, max: maxPostImages })}</h2>
            <ul className="m-0 grid list-none grid-cols-3 gap-1.5 p-0">
              {images.map((m, i) => (
                <li key={m.id} className="relative aspect-square overflow-hidden rounded-lg bg-slate-200">
                  <img src={m.url} alt="" decoding="async" className="block h-full w-full object-cover" />
                  <button
                    type="button"
                    aria-label={t('post.create.removePhoto', { number: i + 1 })}
                    disabled={sending}
                    onClick={() => removeImage(m.id)}
                    className="on-dark absolute right-1 top-1 flex h-9 w-9 items-center justify-center rounded-full bg-ink/70 text-white disabled:opacity-50"
                  >
                    <X size={16} strokeWidth={3} aria-hidden="true" />
                  </button>
                </li>
              ))}
              {images.length < maxPostImages && (
                <li>
                  <button
                    type="button"
                    aria-label={t('post.create.addMore')}
                    disabled={sending}
                    onClick={() => photoInput.current?.click()}
                    className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-lg border-[1.5px] border-dashed border-line-2 bg-field px-1 text-center text-[12px] font-semibold leading-4 text-muted transition-colors hover:bg-slate-100 disabled:opacity-50"
                  >
                    <Plus size={22} strokeWidth={2.2} aria-hidden="true" />
                    <span aria-hidden="true">{t('post.create.addMore')}</span>
                  </button>
                </li>
              )}
            </ul>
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

        <section className="flex flex-none flex-col gap-2.5" aria-labelledby="topic-title">
          <h2 id="topic-title" className="m-0 text-[13px] font-bold text-muted">
            {mode === 'help' ? t('post.create.topic') : t('post.create.topicOptional')}
          </h2>
          <div className="flex flex-wrap gap-2">
            {topics.map((id) => (
              // In a normal post the topic is optional, so tapping the chosen topic again removes it. A question needs a topic.
              <Chip key={id} selected={topic === id} onSelect={() => setTopic(topic === id && mode === 'post' ? null : id)} className="h-[38px] px-3.5 text-[13px]">
                {t(`common.topics.${id}`)}
              </Chip>
            ))}
          </div>
          {mode === 'help' && (
            <p className="m-0 rounded-[14px] bg-tone-4-bg px-3.5 py-3 text-[13px] leading-[19px] text-[#1b3d5e]">
              <Trans i18nKey="post.create.helpNote" components={{ b: <strong /> }} />
            </p>
          )}
        </section>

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
        {busy && hasMedia && (
          <p role="status" className="m-0 flex-none text-[13px] text-muted">
            {progress ? t('post.create.uploadingOf', progress) : t('post.create.uploading')}
          </p>
        )}
      </main>

      <section className="flex flex-none flex-col gap-2 border-t border-line px-3 pb-[max(22px,env(safe-area-inset-bottom))] pt-2.5" aria-label={t('post.create.addToPost')}>
        <h2 className="m-0 pl-1 text-[12px] font-bold text-muted-2">{t('post.create.addToPost')}</h2>
        <div className="flex gap-2">
          <AddButton
            label={t('post.create.photo')}
            on={photoOn}
            disabled={sending || images.length >= maxPostImages}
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
