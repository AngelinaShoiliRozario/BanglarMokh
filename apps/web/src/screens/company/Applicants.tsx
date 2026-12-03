import type { Applicant, ApplicationStatus } from '@banglarmokh/contracts';
import { applicationStatuses } from '@banglarmokh/contracts/constants';
import { Fragment, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Avatar } from '@/components/ui/Avatar';
import { Fa } from '@/components/ui/Fa';
import { ErrorState, Skeleton } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { useApplicants, useContactApplicant, useSetApplicantStatus } from '@/lib/api/hooks/jobs';
import { errorText } from '@/lib/error-text';
import { cityLabel } from '@/lib/format';
import { paths } from '@/lib/paths';

/** "Recent Applicants (Manage Status)": people who applied to my jobs. The company sees only what the person put in the CV. */
export function Applicants() {
  const { t } = useTranslation();
  const list = useApplicants(true);
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <h3 className="text-sm font-extrabold text-slate-900">{t('company.applicants.title')}</h3>
      {list.isPending && (
        <div className="space-y-2" role="status" aria-busy="true">
          {[0, 1].map((n) => (
            <Skeleton key={n} className="h-16 rounded-xl" />
          ))}
        </div>
      )}
      {list.isError && <ErrorState error={list.error} onRetry={() => void list.refetch()} className="py-4" />}
      {list.data && items.length === 0 && <p className="text-xs text-slate-500">{t('company.applicants.empty')}</p>}
      {items.length > 0 && (
        <ul className="list-none space-y-3 p-0">
          {items.map((a) => (
            <ApplicantRow key={a.id} applicant={a} />
          ))}
        </ul>
      )}
      {list.hasNextPage && (
        <button
          type="button"
          disabled={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
          className="w-full rounded-xl border border-slate-200 bg-white py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          {t('company.applicants.showMore')}
        </button>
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
    [t('cv.fields.fullName'), a.cv.fullName],
    [t('company.applicants.legal'), a.cv.legalStatus],
    [t('company.applicants.city'), a.cv.city ? cityLabel(t, a.cv.city) : ''],
    [t('company.applicants.skills'), a.cv.skills],
    [t('company.applicants.note'), a.note],
  ];

  return (
    <li className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar user={a.applicant} size={40} />
          <div className="min-w-0">
            <h4 className="m-0 truncate text-xs font-bold text-slate-900">{a.applicant.name}</h4>
            <p className="m-0 truncate text-[10px] text-slate-500">{t('company.applicants.for', { title: a.job.title })}</p>
            {a.cv.legalStatus && <span className="mt-0.5 inline-block max-w-full truncate rounded-sm bg-emerald-100 px-1.5 py-0.5 align-top text-[9px] font-bold text-ptGreen-700">{a.cv.legalStatus}</span>}
          </div>
        </div>
        <select
          value={a.status}
          aria-label={t('company.applicants.statusLabel', { name: a.applicant.name })}
          onChange={(e) => setStatus.mutate({ id: a.id, status: e.target.value as ApplicationStatus }, { onError: (err) => toast.error(errorText(err)) })}
          className="shrink-0 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-bold text-slate-800 focus:border-ptGreen-600 focus:outline-hidden focus:ring-1 focus:ring-ptGreen-600"
        >
          {applicationStatuses.map((s) => (
            <option key={s} value={s}>
              {t(`jobs.status.${s}`)}
            </option>
          ))}
        </select>
      </div>

      <div className="flex gap-1.5">
        <button
          type="button"
          onClick={message}
          disabled={contact.isPending}
          aria-label={t('company.applicants.messageLabel', { name: a.applicant.name })}
          className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-ptGreen-700 transition hover:bg-emerald-50 disabled:opacity-50"
        >
          <Fa name="comment-dots" />
          {t('company.applicants.message')}
        </button>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? detailsId : undefined}
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-50"
        >
          <Fa name="id-card" />
          {open ? t('company.applicants.hideCv') : t('company.applicants.showCv')}
        </button>
      </div>

      {open && (
        <div id={detailsId} className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-2.5">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px]">
            <dt className="font-semibold text-slate-500">{t('company.applicants.phone')}</dt>
            <dd className="m-0 font-medium text-slate-800">
              {a.cv.phone ? (
                <a href={telHref(a.cv.phone)} className="text-ptGreen-700 underline">
                  {a.cv.phone}
                </a>
              ) : (
                '–'
              )}
            </dd>
            {facts.map(([label, value]) => (
              <Fragment key={label}>
                <dt className="font-semibold text-slate-500">{label}</dt>
                <dd className="m-0 break-words font-medium text-slate-800">{value || '–'}</dd>
              </Fragment>
            ))}
          </dl>
          <p className="text-[10px] leading-snug text-slate-500">{t('company.applicants.private')}</p>
        </div>
      )}
    </li>
  );
}
