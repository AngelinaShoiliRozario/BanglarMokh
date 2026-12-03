import type { Post } from '@banglarmokh/contracts';
import { reportReasons } from '@banglarmokh/contracts/constants';
import { useMutation } from '@tanstack/react-query';
import { Check, Shield, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { Screen } from '@/components/layout/Screen';
import { usePostMeta } from '@/components/post/parts';
import { Avatar } from '@/components/ui/Avatar';
import { Button, ButtonLink } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { EmptyState, InlineError, Skeleton } from '@/components/ui/States';
import { Switch } from '@/components/ui/Switch';
import { TopBar } from '@/components/ui/TopBar';
import { reportsApi } from '@/lib/api/endpoints';
import { useChat } from '@/lib/api/hooks/chats';
import { usePost } from '@/lib/api/hooks/posts';
import { useProfile } from '@/lib/api/hooks/users';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { cityLabel } from '@/lib/format';
import { useGoBack } from '@/lib/navigation';
import { firstName } from '@/lib/people';
import { useSession } from '@/lib/session';

type Target = 'post' | 'reply' | 'user' | 'story' | 'message' | 'chat' | 'job' | 'service';
const TARGETS: readonly Target[] = ['post', 'reply', 'user', 'story', 'message', 'chat', 'job', 'service'];
type Reason = (typeof reportReasons)[number];

/** Reasons that are about money or fake offers: for these the "also block" switch starts switched on. */
const MONEY_REASONS: readonly Reason[] = ['job', 'fee', 'scam'];

/**
 * Report a post, answer, person, story, message, chat, job offer or service.
 * The address is /report?type=post&id=... and the screen refuses anything that is not a known type.
 *
 * Look (Culture bg design): a dimmed copy of the thing being reported at the top, and a white sheet at the bottom.
 * It is still a normal page with its own address, so the back button, a reload and a shared link all work.
 */
export function Report() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const type = TARGETS.find((x) => x === params.get('type'));
  const id = params.get('id') ?? '';

  if (!type || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
    return (
      <Screen className="bg-white">
        <TopBar title={t('report.title.post')} fallback="/" />
        <EmptyState body={t('report.invalid')} />
      </Screen>
    );
  }
  return <ReportForm type={type} id={id} />;
}

/** What we know about the thing being reported: a short card and, when possible, the author's name. */
interface Subject {
  card: ReactNode;
  /** Name of the person who would be blocked, if we know it from the server. */
  name: string | null;
  /** false when blocking does not make sense (a group chat has no single author). */
  canBlock: boolean;
}

function useSubject(type: Target, id: string): Subject {
  const { t } = useTranslation();
  const post = usePost(type === 'post' ? id : undefined);
  const user = useProfile(type === 'user' ? id : undefined);
  const chat = useChat(type === 'chat' ? id : undefined);

  if (type === 'post') {
    return { card: post.data ? <PostCard post={post.data} /> : post.isError ? null : <Skeleton className="h-24" />, name: post.data?.author.name ?? null, canBlock: true };
  }
  if (type === 'user') {
    const p = user.data;
    return {
      card: p ? (
        <div className="flex items-center gap-2.5">
          <Avatar user={p} size={42} />
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-slate-900">{p.name}</div>
            {p.city && <div className="truncate text-[11px] text-slate-500">{cityLabel(t, p.city)}</div>}
          </div>
        </div>
      ) : user.isError ? null : (
        <Skeleton className="h-[42px]" />
      ),
      name: p?.name ?? null,
      canBlock: true,
    };
  }
  if (type === 'chat') {
    const c = chat.data;
    const direct = c?.kind === 'direct';
    return {
      card: <p className="m-0 text-sm leading-snug text-slate-800">{c ? c.title : t('report.what.chat')}</p>,
      name: direct ? (c.peer?.name ?? null) : null,
      // We only know it is safe to offer blocking once we know this is a one-to-one chat.
      canBlock: direct,
    };
  }
  return { card: <p className="m-0 text-sm leading-snug text-slate-800">{t(`report.what.${type}`)}</p>, name: null, canBlock: true };
}

function PostCard({ post }: { post: Post }) {
  const meta = usePostMeta(post);
  return (
    <article>
      <div className="flex items-center gap-2.5">
        <Avatar user={post.author} size={42} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-bold text-slate-900">{post.author.name}</div>
          <div className="truncate text-[11px] text-slate-500">{meta}</div>
        </div>
      </div>
      {post.text && <p className="m-0 mt-3 line-clamp-4 break-words text-sm leading-snug text-slate-800">{post.text}</p>}
    </article>
  );
}

function ReportForm({ type, id }: { type: Target; id: string }) {
  const { t } = useTranslation();
  const me = useSession((s) => s.me);
  const back = useGoBack('/');
  const uid = useId();
  const titleId = `${uid}-title`;
  const subject = useSubject(type, id);
  const [reason, setReason] = useState<Reason>('fee');
  const [details, setDetails] = useState('');
  // null means "the person has not touched the switch yet": it follows the reason.
  const [blockChoice, setBlockChoice] = useState<boolean | null>(null);
  const thanksRef = useRef<HTMLHeadingElement>(null);

  const alsoBlock = subject.canBlock && (blockChoice ?? MONEY_REASONS.includes(reason));
  const name = subject.name;
  // To keep the sheet short (like the design) the free-text box only appears for "Something else".
  // Text typed there is sent only while that reason is chosen, so nothing hidden is ever sent.
  const wantsDetails = reason === 'other';

  const send = useMutation({
    mutationFn: () =>
      reportsApi.create({ targetType: type, targetId: id, reason, details: wantsDetails ? details.trim() || undefined : undefined, alsoBlock }),
  });

  // The form disappears after sending, so move the keyboard and screen reader focus to the thank-you heading.
  useEffect(() => {
    if (send.isSuccess) thanksRef.current?.focus();
  }, [send.isSuccess]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!send.isPending) send.mutate();
  };

  const blockLabel = name ? t('report.alsoBlock', { name }) : t('report.alsoBlockAnon');
  const bottomPad = 'pb-[max(24px,env(safe-area-inset-bottom))]';

  return (
    <Screen className="overflow-hidden bg-slate-100">
      {subject.card && (
        <div className="px-3 pt-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-sm">{subject.card}</div>
        </div>
      )}
      <div aria-hidden="true" className="absolute inset-0 bg-slate-900/55" />

      <main aria-labelledby={titleId} className="absolute inset-x-0 bottom-0 flex max-h-[min(760px,92%)] flex-col rounded-t-3xl bg-white pt-3">
        <span aria-hidden="true" className="mb-3.5 h-1 w-10 flex-none self-center rounded-full bg-slate-300" />

        {send.isSuccess ? (
          <div className={cn('flex min-h-0 flex-1 flex-col items-center gap-3 overflow-y-auto px-5 pt-4 text-center', bottomPad)}>
            <span className="flex h-16 w-16 flex-none items-center justify-center rounded-full bg-emerald-100 text-ptGreen-700">
              <Check size={30} strokeWidth={2.6} aria-hidden="true" />
            </span>
            <h1 id={titleId} ref={thanksRef} tabIndex={-1} className="m-0 text-lg font-extrabold text-slate-900 outline-none">
              {t('report.thanks', { name: firstName(me?.name ?? '') })}
            </h1>
            <p className="m-0 text-xs leading-relaxed text-slate-600">
              {t('report.sent')}{' '}
              <Trans i18nKey="report.sentReason" values={{ reason: t(`report.reasons.${reason}`) }} components={{ b: <strong className="text-slate-900" /> }} />
            </p>
            {send.data.blocked && (
              <p className="m-0 flex h-9 items-center rounded-full bg-slate-100 px-3.5 text-xs font-extrabold text-slate-800">
                {t('report.blocked', { name: send.data.authorName ?? name ?? t('report.thePerson') })}
              </p>
            )}
            <p className="m-0 mt-1.5 w-full rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-left text-xs leading-relaxed text-amber-900">{t('report.tip')}</p>
            <ButtonLink to="/" replace size="lg" full className="mt-1 text-sm">
              {t('report.back')}
            </ButtonLink>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
            <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-5">
              <div className="flex items-center gap-2">
                <h1 id={titleId} className="m-0 flex-1 text-base font-bold text-slate-900">
                  {t(`report.title.${type}`)}
                </h1>
                <IconButton label={t('common.close')} tone="tile" onClick={back}>
                  <X size={20} strokeWidth={2.4} aria-hidden="true" />
                </IconButton>
              </div>

              <p className="m-0 text-xs leading-relaxed text-slate-600">{name ? t('report.why', { name }) : t('report.whyAnon')}</p>

              <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
                <legend className="sr-only-label">{t('report.reasonsLabel')}</legend>
                {reportReasons.map((r) => {
                  const on = r === reason;
                  return (
                    <label
                      key={r}
                      className={cn(
                        'relative flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3.5 text-xs font-bold text-slate-800 has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-ptGreen-600',
                        on ? 'border-ptGreen-600 bg-emerald-50' : 'border-slate-200 bg-white',
                      )}
                    >
                      <input type="radio" name={`${uid}-reason`} value={r} checked={on} onChange={() => setReason(r)} className="absolute h-0 w-0 opacity-0" />
                      <span aria-hidden="true" className={cn('flex h-5 w-5 flex-none items-center justify-center rounded-full border-2', on ? 'border-ptGreen-600' : 'border-slate-400')}>
                        <span className={cn('h-2.5 w-2.5 rounded-full', on ? 'bg-ptGreen-600' : 'bg-transparent')} />
                      </span>
                      {t(`report.reasons.${r}`)}
                    </label>
                  );
                })}
              </fieldset>

              {wantsDetails && (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`${uid}-details`} className="text-xs font-bold text-slate-600">
                    {t('report.detailsLabel')}
                  </label>
                  <textarea
                    id={`${uid}-details`}
                    value={details}
                    maxLength={500}
                    rows={3}
                    onChange={(e) => setDetails(e.target.value)}
                    className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 outline-hidden focus:border-ptGreen-600 focus:ring-1 focus:ring-ptGreen-600"
                  />
                  <span className="text-[11px] text-slate-500">{t('report.detailsHint')}</span>
                </div>
              )}

              {subject.canBlock && (
                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-xs font-extrabold text-slate-900">{blockLabel}</span>
                    <span className="text-[11px] leading-snug text-slate-600">{t('report.alsoBlockBody')}</span>
                  </div>
                  <Switch label={blockLabel} checked={alsoBlock} onChange={setBlockChoice} />
                </div>
              )}

              <p className="m-0 flex items-start gap-2.5 px-0.5 text-xs leading-relaxed text-slate-700">
                <Shield size={16} strokeWidth={2.2} className="mt-px flex-none text-ptGreen-600" aria-hidden="true" />
                {t('report.note')}
              </p>
            </div>

            <div className={cn('flex flex-none flex-col gap-3 px-5 pt-3.5', bottomPad)}>
              <InlineError>{send.isError ? errorText(send.error) : null}</InlineError>
              <Button type="submit" variant="danger" size="lg" full loading={send.isPending} className="bg-ptRed-600 text-sm">
                {t('report.send')}
              </Button>
            </div>
          </form>
        )}
      </main>
    </Screen>
  );
}
