import type { SendMessageBody } from '@banglarmokh/contracts';
import { FileText, ImageIcon, Mic, Plus, Send, Trash2, Video } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { useSendMessage } from '@/lib/api/hooks/chats';
import { flatPosts } from '@/lib/api/hooks/posts';
import { useUserPosts } from '@/lib/api/hooks/users';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { clock } from '@/lib/format';
import { useSession } from '@/lib/session';
import { ACCEPT, checkFile, readVideoDuration, uploadFile } from '@/lib/upload';
import { voiceSupported, useVoiceRecorder } from '@/lib/voice';

interface ComposerProps {
  chatId: string;
  group: boolean;
}

/** The message box at the bottom of a chat: text, "+" menu (photo, video, post, voice) and the microphone. */
export function Composer({ chatId, group }: ComposerProps) {
  const { t } = useTranslation();
  const send = useSendMessage(chatId);
  // A very long recording stops and is sent by itself.
  const voice = useVoiceRecorder(() => {
    toast.show(t('chats.chat.recordingLimit'));
    void sendVoice();
  });
  const [draft, setDraft] = useState('');
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pickPost, setPickPost] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const text = draft.trim();

  /** Sends one message and shows an error message if it fails. Returns true on success. */
  const deliver = async (body: SendMessageBody): Promise<boolean> => {
    try {
      await send.mutateAsync(body);
      return true;
    } catch (error) {
      toast.error(errorText(error));
      return false;
    }
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!text || send.isPending) return;
    setDraft('');
    if (!(await deliver({ type: 'text', text }))) setDraft(text);
  };

  const onFile = (kind: 'image' | 'video') => async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setMenu(false);
    if (!file) return;
    const problem = checkFile(kind, file);
    if (problem) {
      toast.error(t(`common.media.${problem}`));
      return;
    }
    setBusy(true);
    try {
      const duration = kind === 'video' ? await readVideoDuration(file) : null;
      const mediaUrl = await uploadFile(kind, file, file.name);
      const caption = text;
      const ok = await deliver({
        type: kind === 'image' ? 'photo' : 'video',
        mediaUrl,
        ...(duration !== null ? { durationSec: duration } : {}),
        ...(caption ? { text: caption } : {}),
      });
      if (ok && caption) setDraft('');
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const startVoice = async () => {
    setMenu(false);
    const problem = await voice.start();
    if (problem === 'denied') toast.error(t('chats.chat.micDenied'));
    else if (problem === 'unsupported') toast.error(t('chats.chat.micUnsupported'));
    else if (problem === 'failed') toast.error(t('common.errors.generic'));
  };

  const sendVoice = async () => {
    const result = await voice.stop();
    if (!result) return;
    const problem = checkFile('audio', result.blob);
    if (problem) {
      toast.error(t(`common.media.${problem}`));
      return;
    }
    setBusy(true);
    try {
      const mediaUrl = await uploadFile('audio', result.blob, result.filename);
      await deliver({ type: 'voice', mediaUrl, durationSec: Math.min(600, result.seconds) });
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const shareOwnPost = async (postId: string) => {
    setPickPost(false);
    setMenu(false);
    await deliver({ type: 'post', postId });
  };

  return (
    <div className="flex-none bg-white">
      {menu && !voice.recording && (
        <div role="group" aria-label={t('chats.chat.attach')} className="flex gap-2 border-t border-line px-3 pb-1.5 pt-3.5">
          <AttachTile label={t('chats.chat.attachPhoto')} tone="bg-ptGreen-600" onClick={() => photoInput.current?.click()} icon={<ImageIcon size={18} strokeWidth={2.4} aria-hidden="true" />} />
          <AttachTile label={t('chats.chat.attachVideo')} tone="bg-accent-dark" onClick={() => videoInput.current?.click()} icon={<Video size={18} strokeWidth={2.4} aria-hidden="true" />} />
          <AttachTile label={t('chats.chat.attachPost')} tone="bg-tone-4-fg" onClick={() => setPickPost(true)} icon={<FileText size={18} strokeWidth={2.4} aria-hidden="true" />} />
          {voiceSupported() && <AttachTile label={t('chats.chat.attachVoice')} tone="bg-tone-0-fg" onClick={() => void startVoice()} icon={<Mic size={18} strokeWidth={2.4} aria-hidden="true" />} />}
        </div>
      )}

      {busy && (
        <p role="status" className="m-0 px-4 pt-2 text-xs font-semibold text-muted">
          {t('chats.chat.sending')}
        </p>
      )}

      <div className="px-2.5 pb-[max(22px,env(safe-area-inset-bottom))] pt-2.5">
        {voice.recording ? (
          <div className="flex items-center gap-1.5">
            <button type="button" aria-label={t('chats.chat.cancelRecording')} onClick={voice.cancel} className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-slate-100 text-ptRed-500">
              <Trash2 size={18} aria-hidden="true" />
            </button>
            <div role="status" className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full bg-slate-100 px-4 text-sm font-semibold text-ink">
              <span aria-hidden="true" className="relative flex h-2.5 w-2.5 flex-none">
                <span className="bm-pulse absolute inset-0 rounded-full bg-ptRed-500" />
                <span className="relative h-2.5 w-2.5 rounded-full bg-ptRed-500" />
              </span>
              <span>{t('chats.chat.recording')}</span>
              <span className="tabular-nums text-muted">{clock(voice.seconds)}</span>
            </div>
            <button type="button" aria-label={t('chats.chat.sendVoice')} onClick={() => void sendVoice()} className="on-dark flex h-11 w-11 flex-none items-center justify-center rounded-full bg-ptGreen-600 text-white">
              <Send size={19} strokeWidth={2.4} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void onSubmit(e)} className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label={t('chats.chat.attach')}
              aria-expanded={menu}
              disabled={busy}
              onClick={() => setMenu((v) => !v)}
              className={cn('flex h-11 w-11 flex-none items-center justify-center rounded-full transition-colors', menu ? 'on-dark bg-ptGreen-600 text-white' : 'bg-slate-100 text-ink')}
            >
              <Plus size={22} strokeWidth={2.4} aria-hidden="true" />
            </button>
            <label htmlFor="chat-input" className="sr-only-label">
              {group ? t('chats.chat.labelGroup') : t('chats.chat.label')}
            </label>
            <input
              id="chat-input"
              value={draft}
              maxLength={4000}
              autoComplete="off"
              onChange={(e) => setDraft(e.target.value)}
              placeholder={group ? t('chats.chat.placeholderGroup') : t('chats.chat.placeholder')}
              className="h-11 min-w-0 flex-1 rounded-full bg-slate-100 px-4 text-[15px] text-ink outline-hidden placeholder:text-muted-2 focus:ring-1 focus:ring-ptGreen-600"
            />
            {text ? (
              <button type="submit" aria-label={t('chats.chat.send')} disabled={send.isPending} className="on-dark flex h-11 w-11 flex-none items-center justify-center rounded-full bg-ptGreen-600 text-white disabled:opacity-50">
                <Send size={19} strokeWidth={2.4} aria-hidden="true" />
              </button>
            ) : (
              voiceSupported() && (
                <button type="button" aria-label={t('chats.chat.record')} disabled={busy} onClick={() => void startVoice()} className="on-dark flex h-11 w-11 flex-none items-center justify-center rounded-full bg-ptGreen-600 text-white disabled:opacity-50">
                  <Mic size={20} strokeWidth={2.2} aria-hidden="true" />
                </button>
              )
            )}
          </form>
        )}
      </div>

      <input ref={photoInput} type="file" accept={ACCEPT.image} className="hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => void onFile('image')(e)} />
      <input ref={videoInput} type="file" accept={ACCEPT.video} className="hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => void onFile('video')(e)} />
      <PostPicker open={pickPost} onClose={() => setPickPost(false)} onPick={(id) => void shareOwnPost(id)} />
    </div>
  );
}

/** One square in the attach menu: a coloured round icon above its label (like the design). */
function AttachTile({ label, tone, icon, onClick }: { label: string; tone: string; icon: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex h-[76px] min-w-0 flex-1 flex-col items-center justify-center gap-1.5 rounded-2xl bg-slate-100 text-xs font-extrabold text-ink transition hover:bg-slate-200">
      <span className={cn('flex h-9 w-9 items-center justify-center rounded-full text-white', tone)}>{icon}</span>
      {label}
    </button>
  );
}

/** "Post" in the + menu: choose one of your own posts to send. */
function PostPicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (postId: string) => void }) {
  const { t } = useTranslation();
  const meId = useSession((s) => s.me?.id);
  const posts = useUserPosts(open ? meId : undefined);
  const list = flatPosts(posts.data);
  return (
    <Sheet open={open} onClose={onClose} title={t('chats.chat.pickPost')}>
      <h2 className="m-0 mb-3 pr-12 text-[21px] font-extrabold leading-snug text-slate-900" aria-hidden="true">
        {t('chats.chat.pickPost')}
      </h2>
      <div className="-mx-2 max-h-[46dvh] overflow-y-auto">
        {posts.isPending && <Loading />}
        {posts.isSuccess && list.length === 0 && <EmptyState body={t('chats.chat.noPosts')} />}
        <ul className="m-0 list-none p-0">
          {list.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => onPick(p.id)} className="flex min-h-14 w-full flex-col items-start justify-center rounded-xl px-3 py-2.5 text-left hover:bg-slate-50">
                <span className="line-clamp-2 text-sm font-semibold leading-snug text-ink">{p.text}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  );
}
