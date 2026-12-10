import type { Applicant, ApplicationStatus } from '@banglarmokh/contracts';
import { applicationStatuses } from '@banglarmokh/contracts/constants';
import { Fragment, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Fa } from '@/components/ui/Fa';
import { ErrorState, Skeleton } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { useApplicants, useContactApplicant, useSetApplicantStatus } from '@/lib/api/hooks/jobs';
import { errorText } from '@/lib/error-text';
import { cityLabel } from '@/lib/format';
import { paths } from '@/lib/paths';
import { AskForPapers } from '@/screens/trust/AskForPapers';

/** "Recent Applicants (Manage Status)": people who applied to my jobs. The company sees only what the person put in the CV. */
export function Applicants() {
  const { t } = useTranslation();
  const list = useApplicants(true);
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <section className="flex flex-col gap-3 rounded-[20px] bg-white p-4">
      <h3 className="m-0 text-[17px] font-extrabold leading-snug text-ink">{t('company.applicants.title')}</h3>
      {list.isPending && (
        <div className="flex flex-col gap-2" role="status" aria-busy="true">
          {[0, 1].map((n) => (
            <Skeleton key={n} className="h-20 rounded-2xl" />
          ))}
        </div>
      )}
      {list.isError && <ErrorState error={list.error} onRetry={() => void list.refetch()} className="py-4" />}
      {list.data && items.length === 0 && <p className="m-0 text-sm text-muted-2">{t('company.applicants.empty')}</p>}
      {items.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {items.map((a) => (
            <ApplicantRow key={a.id} applicant={a} />
          ))}
        </ul>
      )}
      {list.hasNextPage && (
        <Button variant="soft" full loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
          {t('company.applicants.showMore')}
        </Button>
      )}
    </section>
  );
}

/** Keeps only digits and "+", so the value can never turn the phone link into anything but a phone number. */
const telHref = (phone: string) => `tel:${phone.replace(/[^0-9+]/g, '')}`;

function ApplicantRow({ applicant: a }: { applicant: Applicant }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const detailsId = useId();
  const [open, setOpen] = useState(false);
  const setStatus = useSetApplicantStatus();
  const contact = useContactApplicant();

  const message = () => {
    if (contact.isPending) return;
    contact.mutate(a.id, {
      onSuccess: (chat) => navigate(paths.chat(chat.id)),
      onError: (e) => toast.error(errorText(e)),
    });
  };

  const facts: Array<[string, string]> = [
    [t('company.applicants.name'), a.cv.fullName],
    [t('company.applicants.legal'), a.cv.legalStatus],
    [t('company.applicants.city'), a.cv.city ? cityLabel(t, a.cv.city) : ''],
    [t('company.applicants.skills'), a.cv.skills],
    [t('company.applicants.note'), a.note],
  ];

  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-line bg-field p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar user={a.applicant} size={44} />
          <div className="min-w-0">
            <h4 className="m-0 truncate text-[15px] font-extrabold text-ink">{a.applicant.name}</h4>
            <p className="m-0 truncate text-[13px] text-muted">{t('company.applicants.for', { title: a.job.title })}</p>
            {a.cv.legalStatus && <span className="mt-1 inline-block max-w-full truncate rounded-md bg-brand-tint px-1.5 py-0.5 align-top text-[11px] font-extrabold text-ptGreen-600">{a.cv.legalStatus}</span>}
          </div>
        </div>
        <select
          value={a.status}
          aria-label={t('company.applicants.statusLabel', { name: a.applicant.name })}
          onChange={(e) => setStatus.mutate({ id: a.id, status: e.target.value as ApplicationStatus }, { onError: (err) => toast.error(errorText(err)) })}
          className="h-10 max-w-[130px] flex-none rounded-xl border border-line-2 bg-white px-2.5 text-[13px] font-bold text-ink focus:border-brand focus:outline-hidden focus:ring-1 focus:ring-brand"
        >
          {applicationStatuses.map((s) => (
            <option key={s} value={s}>
              {t(`jobs.status.${s}`)}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="soft"
          size="sm"
          className="bg-white text-ptGreen-600 hover:bg-slate-100"
          icon={<Fa name="comment-dots" strokeWidth={2.2} className="text-base" />}
          disabled={contact.isPending}
          aria-label={t('company.applicants.messageLabel', { name: a.applicant.name })}
          onClick={message}
        >
          {t('company.applicants.message')}
        </Button>
        <Button
          variant="soft"
          size="sm"
          className="bg-white hover:bg-slate-100"
          icon={<Fa name="id-card" strokeWidth={2.2} className="text-base" />}
          aria-expanded={open}
          aria-controls={open ? detailsId : undefined}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? t('company.applicants.hideCv') : t('company.applicants.showCv')}
        </Button>
        <AskForPapers applicant={a} />
      </div>

      {open && (
        <div id={detailsId} className="flex flex-col gap-2 rounded-xl border border-line bg-white p-3">
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[13px]">
            <dt className="font-bold text-muted-2">{t('company.applicants.phone')}</dt>
            <dd className="m-0 font-semibold text-ink">
              {a.cv.phone ? (
                <a href={telHref(a.cv.phone)} className="text-ptGreen-600 underline">
                  {a.cv.phone}
                </a>
              ) : (
                <span className="font-medium text-muted">{t('company.applicants.phoneHidden')}</span>
              )}
            </dd>
            {facts.map(([label, value]) => (
              <Fragment key={label}>
                <dt className="font-bold text-muted-2">{label}</dt>
                <dd className="m-0 break-words font-semibold text-ink">{value || '–'}</dd>
              </Fragment>
            ))}
          </dl>
          <p className="m-0 text-xs leading-[18px] text-muted-2">{t('company.applicants.private')}</p>
        </div>
      )}
    </li>
  );
}
