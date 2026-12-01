import type { CreateStoryBody } from '@banglarmokh/contracts';
import { storyColors } from '@banglarmokh/contracts/constants';
import { Globe, ImageIcon, Link as LinkIcon, Users, X } from 'lucide-react';
import { useId, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { LinkCard, STORY_COLOR_CLASS } from '@/components/story/parts';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { toast } from '@/components/ui/Toast';
import { useCreateStory } from '@/lib/api/hooks/stories';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { parseStoryLink } from '@/lib/links';
import { useGoBack } from '@/lib/navigation';
import { paths } from '@/lib/paths';
import { ACCEPT, checkFile, uploadFile, useObjectUrl } from '@/lib/upload';

type Color = (typeof storyColors)[number];
type Mode = 'photo' | Color;
type Audience = 'friends' | 'public';

const MAX_CAPTION = 140;

interface SavedLink {
  url: string;
  title: string;
  host: string;
}

/**
 * Screen 20: make a story. A photo or a colour, one line of text, one safe link, and who may see it.
 * Dark screen with the faint pattern, like the Culture bg design.
 */
export function CreateStory() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const back = useGoBack(paths.home);
  const create = useCreateStory();
  const uid = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const uploaded = useRef<{ blob: Blob; url: string } | null>(null);

  const [picked, setPicked] = useState<File | null>(null);
  const preview = useObjectUrl(picked);
  const [mode, setMode] = useState<Mode>('green');
  const [caption, setCaption] = useState('');
  const [audience, setAudience] = useState<Audience>('friends');
  const [link, setLink] = useState<SavedLink | null>(null);
  const [panel, setPanel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clean = caption.trim();
  const showingPhoto = mode === 'photo' && !!preview;
  const valid = showingPhoto || clean.length > 0;
  const sending = busy || create.isPending;

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const problem = checkFile('image', file);
    if (problem) {
      setError(t(`common.media.${problem}`));
      return;
    }
    setError(null);
    setPicked(file);
    setMode('photo');
  };

  const share = async () => {
    if (!valid || sending) return;
    setError(null);
    setBusy(true);
    try {
      let mediaUrl: string | undefined;
      if (showingPhoto && picked) {
        const cached = uploaded.current;
        mediaUrl = cached && cached.blob === picked ? cached.url : await uploadFile('image', picked, picked.name);
        uploaded.current = { blob: picked, url: mediaUrl };
      }
      const body: CreateStoryBody = {
        ...(mediaUrl ? { mediaUrl } : { bgColor: mode === 'photo' ? 'green' : mode }),
        caption: clean,
        audience,
        ...(link ? { link: { url: link.url, title: link.title } } : {}),
      };
      await create.mutateAsync(body);
      toast.show(t('stories.create.shared'));
      navigate(paths.home, { replace: true });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const who = t(`stories.create.audience.${audience}`);

  return (
    <Screen tone="dark" className="on-dark bg-night text-white">
      {/* The design header is 64px high plus 12px of space above the buttons. */}
      <header className="flex h-[76px] flex-none items-center gap-2 px-3 pt-3">
        <IconButton label={t('common.close')} onClick={back} className="bg-white/[0.12] text-white">
          <X size={22} strokeWidth={2.4} aria-hidden="true" />
        </IconButton>
        <h1 className="m-0 flex-1 text-[17px] font-extrabold">{t('stories.create.title')}</h1>
        <button
          type="button"
          aria-pressed={panel}
          onClick={() => setPanel((p) => !p)}
          className={cn('flex h-11 items-center gap-1.5 rounded-full px-3.5 text-[14px] font-extrabold', link ? 'bg-white text-brand' : 'bg-white/[0.12] text-white')}
        >
          <LinkIcon size={18} strokeWidth={2.4} aria-hidden="true" />
          {t('stories.create.link')}
        </button>
      </header>

      <div className={cn('relative mx-3 mt-2.5 min-h-0 flex-1 overflow-hidden rounded-[22px]', mode === 'photo' ? 'bg-night-2' : STORY_COLOR_CLASS[mode])}>
        {showingPhoto && <img src={preview} alt="" className="absolute inset-0 h-full w-full object-cover" />}

        {/* While the link panel is open the picture is dimmed and the text box cannot be reached (it sits behind the panel). */}
        <div inert={panel} className={cn('absolute inset-x-4 top-[44%] flex flex-col items-center gap-3.5', panel && 'invisible')}>
          <label htmlFor={`${uid}-caption`} className="sr-only-label">
            {t('stories.create.textLabel')}
          </label>
          <input
            id={`${uid}-caption`}
            value={caption}
            maxLength={MAX_CAPTION}
            placeholder={t('stories.create.textPlaceholder')}
            onChange={(e) => setCaption(e.target.value)}
            className="h-[52px] w-full rounded-xl bg-white px-3 text-center text-[20px] font-extrabold text-ink outline-none placeholder:font-bold placeholder:text-muted-2 focus-visible:ring-[3px] focus-visible:ring-white/60"
          />
          {link && !panel && <LinkCard title={link.title} host={link.host} />}
        </div>

        {panel && <div aria-hidden="true" className="absolute inset-0 bg-night/55" />}

        {panel && (
          <LinkPanel
            initial={link}
            onClose={() => setPanel(false)}
            onSave={(saved) => {
              setLink(saved);
              setPanel(false);
            }}
            onRemove={() => {
              setLink(null);
              setPanel(false);
            }}
          />
        )}
      </div>

      <div className="flex flex-none flex-col gap-3.5 px-3 pb-[max(22px,env(safe-area-inset-bottom))] pt-3.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label={t('stories.create.addPhoto')}
            onClick={() => fileInput.current?.click()}
            className="flex h-[52px] w-[52px] flex-none items-center justify-center rounded-xl border-[2.5px] border-dashed border-white/35 bg-night-2 text-white"
          >
            <ImageIcon size={20} strokeWidth={2.2} aria-hidden="true" />
          </button>
          <input ref={fileInput} type="file" accept={ACCEPT.image} className="hidden" tabIndex={-1} onChange={onPick} />
          {preview && (
            <button
              type="button"
              aria-label={t('stories.create.yourPhoto')}
              aria-pressed={mode === 'photo'}
              onClick={() => setMode('photo')}
              className={cn('h-[52px] w-[52px] flex-none overflow-hidden rounded-xl border-[2.5px] bg-night-2 p-0', mode === 'photo' ? 'border-white' : 'border-transparent')}
            >
              <img src={preview} alt="" className="block h-full w-full object-cover" />
            </button>
          )}
          <div aria-hidden="true" className="mx-1 h-8 w-px flex-none bg-white/20" />
          {storyColors.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={t(`stories.create.colors.${c}`)}
              aria-pressed={mode === c}
              onClick={() => setMode(c)}
              className={cn('flex h-11 w-11 flex-none items-center justify-center rounded-full border-[3px] text-[13px] font-extrabold text-white', STORY_COLOR_CLASS[c], mode === c ? 'border-white' : 'border-white/25')}
            >
              Aa
            </button>
          ))}
        </div>

        {audience === 'public' && <p className="m-0 text-[12px] leading-[17px] text-white/75">{t('stories.create.publicNote')}</p>}
        {error && (
          <p role="alert" className="m-0 text-[13px] font-semibold leading-[19px] text-heart">
            {error}
          </p>
        )}

        <div className="flex gap-2.5">
          <button
            type="button"
            aria-label={t('stories.create.audienceLabel', { who })}
            onClick={() => setAudience((a) => (a === 'friends' ? 'public' : 'friends'))}
            className="flex h-[52px] flex-none items-center gap-2 rounded-2xl border-[1.5px] border-white/35 bg-transparent px-4 text-[14px] font-extrabold text-white"
          >
            {audience === 'friends' ? <Users size={18} strokeWidth={2.2} aria-hidden="true" /> : <Globe size={18} strokeWidth={2.2} aria-hidden="true" />}
            {who}
          </button>
          <Button variant="light" size="lg" className="h-[52px] flex-1 font-extrabold" disabled={!valid} loading={sending} onClick={() => void share()}>
            {sending ? t('stories.create.sharing') : t('stories.create.share')}
          </Button>
        </div>
        {!valid && <p className="sr-only-label">{t('stories.create.needContent')}</p>}
      </div>
    </Screen>
  );
}

interface LinkPanelProps {
  initial: SavedLink | null;
  onClose: () => void;
  onSave: (link: SavedLink) => void;
  onRemove: () => void;
}

/** "Add a link" panel inside the picture. Only full https addresses are accepted (the server checks again). */
function LinkPanel({ initial, onClose, onSave, onRemove }: LinkPanelProps) {
  const { t } = useTranslation();
  const uid = useId();
  const [address, setAddress] = useState(initial?.url ?? '');
  const [name, setName] = useState(initial && initial.title !== initial.host ? initial.title : '');
  const [problem, setProblem] = useState<string | null>(null);

  const save = () => {
    const result = parseStoryLink(address);
    if (!result.ok) {
      setProblem(t(`stories.create.linkPanel.problems.${result.problem}`));
      return;
    }
    onSave({ url: result.url, host: result.host, title: name.trim().slice(0, 60) || result.host });
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    }
  };

  return (
    <div
      role="group"
      aria-labelledby={`${uid}-title`}
      onKeyDown={onKey}
      className="absolute inset-x-0 bottom-0 flex flex-col gap-2.5 rounded-t-[20px] bg-white px-4 py-[18px] text-ink"
    >
      <h2 id={`${uid}-title`} className="m-0 text-[16px] font-extrabold">
        {t('stories.create.linkPanel.title')}
      </h2>
      <label htmlFor={`${uid}-url`} className="text-[12px] font-bold text-muted">
        {t('stories.create.linkPanel.address')}
      </label>
      <input
        id={`${uid}-url`}
        type="url"
        inputMode="url"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        autoFocus
        value={address}
        maxLength={300}
        placeholder={t('stories.create.linkPanel.placeholder')}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? `${uid}-problem` : undefined}
        onChange={(e) => {
          setAddress(e.target.value);
          setProblem(null);
        }}
        className="h-12 rounded-xl border-[1.5px] border-brand px-3.5 text-[15px] outline-none"
      />
      {problem && (
        <p id={`${uid}-problem`} role="alert" className="m-0 text-[13px] font-semibold leading-[18px] text-danger">
          {problem}
        </p>
      )}
      <label htmlFor={`${uid}-name`} className="text-[12px] font-bold text-muted">
        {t('stories.create.linkPanel.name')}
      </label>
      <input
        id={`${uid}-name`}
        value={name}
        maxLength={60}
        placeholder={t('stories.create.linkPanel.namePlaceholder')}
        onChange={(e) => setName(e.target.value)}
        className="h-12 rounded-xl border-[1.5px] border-line-2 px-3.5 text-[15px] outline-none focus:border-brand"
      />
      <p className="m-0 text-[12px] leading-[18px] text-muted">{t('stories.create.linkPanel.help')}</p>
      <div className="flex gap-2">
        <button type="button" onClick={onRemove} className="h-[46px] flex-1 rounded-xl border-[1.5px] border-line-2 bg-white text-[14px] font-extrabold text-ink">
          {t('stories.create.linkPanel.remove')}
        </button>
        <button type="button" onClick={save} className="h-[46px] flex-1 rounded-xl bg-brand text-[14px] font-extrabold text-white">
          {t('stories.create.linkPanel.add')}
        </button>
      </div>
    </div>
  );
}
