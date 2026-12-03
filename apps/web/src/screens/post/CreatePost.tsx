import type { CreatePostBody } from '@banglarmokh/contracts';
import { topics } from '@banglarmokh/contracts/constants';
import { Check, ChevronDown, Globe, ImageIcon, ShieldAlert, Users, UsersRound, Video as VideoIcon, X } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { Screen } from '@/components/layout/Screen';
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
import { ACCEPT, checkFile, readVideoDuration, uploadFile, useObjectUrl } from '@/lib/upload';
import { firstName } from '@/lib/people';

type Topic = (typeof topics)[number];
type Mode = 'post' | 'help';
type Audience = { type: 'public' } | { type: 'friends' } | { type: 'group'; id: string; name: string };
interface Picked {
  kind: 'image' | 'video';
  blob: File;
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
  const [picked, setPicked] = useState<Picked | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  // When a post failed after the file was uploaded, do not upload the same file again.
  const uploaded = useRef<{ blob: Blob; url: string } | null>(null);
  const preview = useObjectUrl(picked?.blob ?? null);

  // "?group=<id>" comes from a group page: start with that group chosen, if the person is a member.
  const presetId = params.get('group');
  const preset = presetId ? groups.data?.items.find((g) => g.id === presetId && g.joined) : undefined;
  const audience: Audience = chosen ?? (preset ? { type: 'group', id: preset.id, name: preset.name } : { type: 'public' });

  if (!me) return null;

  const clean = text.trim();
  const left = MAX_TEXT - text.length;
  const valid = clean.length > 0 && (mode === 'post' || topic !== null);
  const sending = busy || create.isPending;

  const onPick = (kind: 'image' | 'video') => async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const problem = checkFile(kind, file);
    if (problem) {
      setError(t(`common.media.${problem}`));
      return;
    }
    setError(null);
    const duration = kind === 'video' ? await readVideoDuration(file) : null;
    setPicked({ kind, blob: file, duration });
  };

  const submit = async () => {
    if (!valid || sending) return;
    setError(null);
    setBusy(true);
    try {
      let media: CreatePostBody['media'];
      if (picked) {
        const cached = uploaded.current;
        const url = cached && cached.blob === picked.blob ? cached.url : await uploadFile(picked.kind, picked.blob, picked.blob.name);
        uploaded.current = { blob: picked.blob, url };
        media = { type: picked.kind, url, ...(picked.duration !== null ? { durationSec: picked.duration } : {}) };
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
    }
  };

  const audienceLabel =
    audience.type === 'public' ? t('post.create.audiencePublic') : audience.type === 'friends' ? t('post.create.audienceFriends') : t('post.create.audienceGroup', { name: audience.name });
  const AudienceIcon = audience.type === 'public' ? Globe : audience.type === 'friends' ? Users : UsersRound;

  const photoOn = picked?.kind === 'image';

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

        {picked && preview && (
          <div className="relative h-[200px] flex-none overflow-hidden rounded-2xl bg-night">
            {picked.kind === 'image' ? (
              <img src={preview} alt={t('post.create.selectedPhoto')} className="block h-full w-full object-cover" />
            ) : (
              <video src={preview} controls playsInline preload="metadata" aria-label={t('post.create.selectedVideo')} className="block h-full w-full object-cover" />
            )}
            <button
              type="button"
              aria-label={t('post.create.removeMedia')}
              onClick={() => setPicked(null)}
              className="on-dark absolute right-2.5 top-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-ink/70 text-white"
            >
              <X size={16} strokeWidth={3} aria-hidden="true" />
            </button>
          </div>
        )}

        {error && (
          <div className="flex-none">
            <InlineError>{error}</InlineError>
          </div>
        )}
        {busy && picked && <p className="m-0 flex-none text-[13px] text-muted">{t('post.create.uploading')}</p>}
      </main>

      <section className="flex flex-none flex-col gap-2 border-t border-line px-3 pb-[max(22px,env(safe-area-inset-bottom))] pt-2.5" aria-label={t('post.create.addToPost')}>
        <h2 className="m-0 pl-1 text-[12px] font-bold text-muted-2">{t('post.create.addToPost')}</h2>
        <div className="flex gap-2">
          <AddButton label={t('post.create.photo')} on={photoOn} icon={<ImageIcon size={20} strokeWidth={2.2} className="text-brand" aria-hidden="true" />} onClick={() => photoInput.current?.click()} />
          <AddButton
            label={t('post.create.video')}
            on={picked?.kind === 'video'}
            icon={<VideoIcon size={20} strokeWidth={2.2} className="text-danger" aria-hidden="true" />}
            onClick={() => videoInput.current?.click()}
          />
        </div>
        <input ref={photoInput} type="file" accept={ACCEPT.image} className="hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => void onPick('image')(e)} />
        <input ref={videoInput} type="file" accept={ACCEPT.video} className="hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => void onPick('video')(e)} />
      </section>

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

/** A square in the "Add to your post" bar: icon above a small label. */
function AddButton({ label, icon, on, onClick }: { label: string; icon: React.ReactNode; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn('flex h-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-[14px] text-[11px] font-bold text-ink', on ? 'bg-brand-tint' : 'bg-field')}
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
