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

type Target = 'post' | 'reply' | 'user' | 'story' | 'message' | 'chat';
const TARGETS: readonly Target[] = ['post', 'reply', 'user', 'story', 'message', 'chat'];
type Reason = (typeof reportReasons)[number];

/** Reasons that are about money or fake offers: for these the "also block" switch starts switched on. */
const MONEY_REASONS: readonly Reason[] = ['job', 'fee', 'scam'];

/**
 * Screen 18: report a post, answer, person, story, message or chat.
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
            <div className="truncate text-[15px] font-bold">{p.name}</div>
            {p.city && <div className="truncate text-[12px] text-muted-2">{cityLabel(t, p.city)}</div>}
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
      card: <p className="m-0 text-[15px] leading-[22px]">{c ? c.title : t('report.what.chat')}</p>,
      name: direct ? (c.peer?.name ?? null) : null,
      // We only know it is safe to offer blocking once we know this is a one-to-one chat.
      canBlock: direct,
    };
  }
  return { card: <p className="m-0 text-[15px] leading-[22px]">{t(`report.what.${type}`)}</p>, name: null, canBlock: true };
}

function PostCard({ post }: { post: Post }) {
  const meta = usePostMeta(post);
  return (
    <article>
      <div className="flex items-center gap-2.5">
        <Avatar user={post.author} size={42} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-bold">{post.author.name}</div>
          <div className="truncate text-[12px] text-muted-2">{meta}</div>
        </div>
      </div>
      {post.text && <p className="m-0 mt-3 line-clamp-4 break-words text-[15px] leading-[22px]">{post.text}</p>}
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
    <Screen className="overflow-hidden bg-page">
      {subject.card && (
        <div className="px-3 pt-5">
          <div className="rounded-[20px] bg-white p-3.5">{subject.card}</div>
        </div>
      )}
      <div aria-hidden="true" className="absolute inset-0 bg-night/55" />

      <main aria-labelledby={titleId} className="absolute inset-x-0 bottom-0 flex max-h-[min(760px,92%)] flex-col rounded-t-[28px] bg-white pt-3">
        <span aria-hidden="true" className="mb-3.5 h-1 w-10 flex-none self-center rounded-[2px] bg-line-2" />

        {send.isSuccess ? (
          <div className={cn('flex min-h-0 flex-1 flex-col items-center gap-3 overflow-y-auto px-5 pt-4 text-center', bottomPad)}>
            <span className="flex h-[72px] w-[72px] flex-none items-center justify-center rounded-full bg-brand-tint text-brand">
              <Check size={34} strokeWidth={2.6} aria-hidden="true" />
            </span>
            <h1 id={titleId} ref={thanksRef} tabIndex={-1} className="m-0 text-[22px] font-extrabold outline-none">
              {t('report.thanks', { name: firstName(me?.name ?? '') })}
            </h1>
            <p className="m-0 text-[15px] leading-[22px] text-muted">
              {t('report.sent')}{' '}
              <Trans i18nKey="report.sentReason" values={{ reason: t(`report.reasons.${reason}`) }} components={{ b: <strong className="text-ink" /> }} />
            </p>
            {send.data.blocked && (
              <p className="m-0 flex h-9 items-center rounded-full bg-page px-3.5 text-[13px] font-extrabold">
                {t('report.blocked', { name: send.data.authorName ?? name ?? t('report.thePerson') })}
              </p>
            )}
            <p className="m-0 mt-1.5 w-full rounded-[14px] bg-[#fbf1e1] p-3.5 text-left text-[13px] leading-[19px] text-[#5c3d00]">{t('report.tip')}</p>
            <ButtonLink to="/" replace size="lg" full className="mt-1 h-[54px] font-extrabold">
              {t('report.back')}
            </ButtonLink>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
            <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-5">
              <div className="flex items-center gap-2">
                <h1 id={titleId} className="m-0 flex-1 text-[21px] font-extrabold">
                  {t(`report.title.${type}`)}
                </h1>
                <IconButton label={t('common.close')} tone="tile" onClick={back}>
                  <X size={20} strokeWidth={2.4} aria-hidden="true" />
                </IconButton>
              </div>

              <p className="m-0 text-[14px] leading-5 text-muted">{name ? t('report.why', { name }) : t('report.whyAnon')}</p>

              <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
                <legend className="sr-only-label">{t('report.reasonsLabel')}</legend>
                {reportReasons.map((r) => {
                  const on = r === reason;
                  return (
                    <label
                      key={r}
                      className={cn(
                        'relative flex min-h-12 cursor-pointer items-center gap-3 rounded-[14px] border-[1.5px] px-3.5 text-[15px] font-bold has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-brand',
                        on ? 'border-brand bg-brand-tint-2' : 'border-line bg-white',
                      )}
                    >
                      <input type="radio" name={`${uid}-reason`} value={r} checked={on} onChange={() => setReason(r)} className="absolute h-0 w-0 opacity-0" />
                      <span aria-hidden="true" className={cn('flex h-[22px] w-[22px] flex-none items-center justify-center rounded-full border-2', on ? 'border-brand' : 'border-placeholder')}>
                        <span className={cn('h-2.5 w-2.5 rounded-full', on ? 'bg-brand' : 'bg-transparent')} />
                      </span>
                      {t(`report.reasons.${r}`)}
                    </label>
                  );
                })}
              </fieldset>

              {wantsDetails && (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`${uid}-details`} className="text-[13px] font-bold text-muted">
                    {t('report.detailsLabel')}
                  </label>
                  <textarea
                    id={`${uid}-details`}
                    value={details}
                    maxLength={500}
                    rows={3}
                    onChange={(e) => setDetails(e.target.value)}
                    className="w-full resize-none rounded-[14px] border-[1.5px] border-line-2 bg-white px-3.5 py-3 text-[15px] leading-6 outline-none focus:border-brand"
                  />
                  <span className="text-[12px] text-muted-2">{t('report.detailsHint')}</span>
                </div>
              )}

              {subject.canBlock && (
                <div className="flex items-center gap-3 rounded-[14px] bg-field px-3.5 py-3">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-[15px] font-extrabold">{blockLabel}</span>
                    <span className="text-[12px] leading-[17px] text-muted">{t('report.alsoBlockBody')}</span>
                  </div>
                  <Switch label={blockLabel} checked={alsoBlock} onChange={setBlockChoice} />
                </div>
              )}

              <p className="m-0 flex items-start gap-2.5 px-0.5 text-[13px] leading-[19px] text-ink-2">
                <Shield size={18} strokeWidth={2.2} className="mt-px flex-none text-brand" aria-hidden="true" />
                {t('report.note')}
              </p>
            </div>

            <div className={cn('flex flex-none flex-col gap-3 px-5 pt-3.5', bottomPad)}>
              <InlineError>{send.isError ? errorText(send.error) : null}</InlineError>
              <Button type="submit" variant="danger" size="lg" full loading={send.isPending} className="h-[54px] bg-accent-dark font-extrabold">
                {t('report.send')}
              </Button>
            </div>
          </form>
        )}
      </main>
    </Screen>
  );
}
