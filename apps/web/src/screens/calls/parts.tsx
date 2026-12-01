import type { UserProfile } from '@banglarmokh/contracts';
import { ChevronLeft, Info, Loader2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { toast } from '@/components/ui/Toast';
import { useOpenDirectChat } from '@/lib/api/hooks/chats';
import { useProfile } from '@/lib/api/hooks/users';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { useGoBack } from '@/lib/navigation';
import { paths } from '@/lib/paths';
import { useSession } from '@/lib/session';

/*
 * Shared pieces of the four call screens.
 *
 * IMPORTANT: calling is NOT connected yet. These screens are a preview of the design:
 *  - they never ask for the camera or the microphone (no getUserMedia),
 *  - they never send anything to the server,
 *  - the buttons only change the picture on the screen,
 *  - every call screen shows a visible "Preview only" note, so nobody thinks a real call is running.
 * When real calling is built (WebRTC), only the places that use these parts change.
 */

export const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

/** green = voice and incoming call (with pattern), night = video and group call (plain). */
export type CallLook = 'green' | 'night';
const LOOK_BG: Record<CallLook, string> = { green: 'bg-brand-deep', night: 'bg-night' };

/** Dark box for the states that have no call picture: loading and errors. */
function CallFrame({ look, children }: { look: CallLook; children: ReactNode }) {
  return (
    <Screen tone="none" className={cn('on-dark overflow-hidden text-white', LOOK_BG[look])}>
      {children}
    </Screen>
  );
}

/** The round back button at the top left of a call screen. */
export function BackCircle({ label, fallback, className }: { label: string; fallback: string; className?: string }) {
  const back = useGoBack(fallback);
  return (
    <IconButton label={label} onClick={back} className={cn('bg-white/10 text-white', className)}>
      <ChevronLeft size={22} strokeWidth={2.2} aria-hidden="true" />
    </IconButton>
  );
}

export function CallMessage({ look, text, error, onRetry }: { look: CallLook; text?: string; error?: unknown; onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <CallFrame look={look}>
      <div className="p-3">
        <BackCircle label={t('common.back')} fallback={paths.chats} />
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
        <p role="alert" className="m-0 text-[15px] leading-[22px] text-white/85">
          {error ? errorText(error) : text}
        </p>
        {onRetry && (
          <Button variant="light" onClick={onRetry}>
            {t('common.retry')}
          </Button>
        )}
      </div>
    </CallFrame>
  );
}

export function CallLoading({ look }: { look: CallLook }) {
  const { t } = useTranslation();
  return (
    <CallFrame look={look}>
      <div className="p-3">
        <BackCircle label={t('common.back')} fallback={paths.chats} />
      </div>
      <div role="status" className="flex flex-1 items-center justify-center">
        <Loader2 size={28} className="bm-spin text-white" aria-hidden="true" />
        <span className="sr-only-label">{t('common.loading')}</span>
      </div>
    </CallFrame>
  );
}

/**
 * Checks the address and loads the other person. Shows loading, errors and "not valid" by itself,
 * and only draws the call when there is a real person to show.
 */
export function WithPeer({ userId, look, children }: { userId: string | undefined; look: CallLook; children: (peer: UserProfile) => ReactNode }) {
  const { t } = useTranslation();
  const meId = useSession((s) => s.me?.id);
  const valid = !!userId && ID_RE.test(userId) && userId !== meId;
  const profile = useProfile(valid ? userId : undefined);

  if (!valid) return <CallMessage look={look} text={t('calls.invalid')} />;
  if (profile.isPending) return <CallLoading look={look} />;
  if (profile.isError) return <CallMessage look={look} error={profile.error} onRetry={() => void profile.refetch()} />;
  // You blocked this person: never show a call screen for them.
  if (profile.data.blockedByViewer) return <CallMessage look={look} text={t('calls.invalid')} />;
  return <>{children(profile.data)}</>;
}

/** Seconds since this screen opened, as "02:18". It only shows how long the preview has been open. */
export function useStopwatch(): string {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const id = window.setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, []);
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

/** "Preview only" note. Every call screen shows it. */
export function PreviewNote({ className }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <p role="note" className={cn('m-0 flex items-start gap-2 rounded-xl bg-white/10 px-3 py-2 text-left text-[12px] leading-4 text-[#d5ebe1]', className)}>
      <Info size={14} strokeWidth={2.2} aria-hidden="true" className="mt-px flex-none" />
      <span>{t('calls.preview')}</span>
    </p>
  );
}

/** Opens the one-to-one chat with the person (only friends can chat, the server says so otherwise). */
export function useMessagePeer(userId: string) {
  const navigate = useNavigate();
  const open = useOpenDirectChat();
  return {
    busy: open.isPending,
    open: () =>
      open.mutate(userId, {
        onSuccess: (chat) => navigate(paths.chat(chat.id)),
        onError: (error) => toast.error(errorText(error)),
      }),
  };
}

/** The "hang up" phone from the design (a phone with a slash). */
export function EndCallIcon({ size = 26, strokeWidth = 2.2 }: { size?: number; strokeWidth?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-3.33-2.67m-2.67-3.34a19.79 19.79 0 0 1-3.07-8.63A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91" />
      <line x1="23" y1="1" x2="1" y2="23" />
    </svg>
  );
}

/* ---------- Round buttons with a label underneath (incoming call and voice call) ---------- */

export type DiscTone = 'glass' | 'glass-strong' | 'danger' | 'go' | 'light';
const DISC: Record<DiscTone, string> = {
  glass: 'bg-white/[0.14] text-white',
  'glass-strong': 'bg-white/[0.16] text-white',
  danger: 'bg-accent text-white',
  go: 'bg-online text-white',
  light: 'bg-white text-ink',
};

const COLUMN = 'flex flex-col items-center gap-2 text-[13px] font-bold text-white';

function Disc({ size, tone, children }: { size: 64 | 72; tone: DiscTone; children: ReactNode }) {
  return (
    <span aria-hidden="true" className={cn('flex flex-none items-center justify-center rounded-full', size === 72 ? 'h-[72px] w-[72px]' : 'h-16 w-16', DISC[tone])}>
      {children}
    </span>
  );
}

interface RoundProps {
  label: string;
  size: 64 | 72;
  tone: DiscTone;
  icon: ReactNode;
}

export function RoundButton({ label, size, tone, icon, pressed, disabled, onClick }: RoundProps & { pressed?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={pressed} disabled={disabled} onClick={onClick} className={cn(COLUMN, 'disabled:opacity-60')}>
      <Disc size={size} tone={tone}>
        {icon}
      </Disc>
      {label}
    </button>
  );
}

export function RoundLink({ label, size, tone, icon, to, replace }: RoundProps & { to: string; replace?: boolean }) {
  return (
    <Link to={to} replace={replace} className={COLUMN}>
      <Disc size={size} tone={tone}>
        {icon}
      </Disc>
      {label}
    </Link>
  );
}

/* ---------- Round buttons without a label (video call and group call) ---------- */

interface CircleProps {
  label: string;
  /** White "switched on" look (for example when the microphone is muted). */
  on?: boolean;
  pressed?: boolean;
  /** Background when it is not "on". */
  idle?: string;
  /** For a button that cannot do anything in the preview (for example "switch camera" when there is no camera picture). */
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
}

export function CircleButton({ label, on = false, pressed, idle = 'bg-white/[0.14]', disabled, onClick, children }: CircleProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn('flex h-14 w-14 flex-none items-center justify-center rounded-full disabled:opacity-45', on ? 'bg-white text-ink' : cn(idle, 'text-white'))}
    >
      {children}
    </button>
  );
}

export function CircleLink({ label, to, idle = 'bg-white/[0.14]', children }: { label: string; to: string; idle?: string; children: ReactNode }) {
  return (
    <Link to={to} aria-label={label} className={cn('flex h-14 w-14 flex-none items-center justify-center rounded-full text-white', idle)}>
      {children}
    </Link>
  );
}

/** Red hang-up button, a little wider than the others (64 x 56). */
export function EndButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="flex h-14 w-16 flex-none items-center justify-center rounded-[28px] bg-accent text-white">
      <EndCallIcon size={26} />
    </button>
  );
}
