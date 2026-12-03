import type { MyCompany } from '@banglarmokh/contracts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Screen } from '@/components/layout/Screen';
import { PaymentSheet, type PayItem } from '@/components/market/PaymentSheet';
import { Fa } from '@/components/ui/Fa';
import { ErrorState, Skeleton } from '@/components/ui/States';
import { useCompanyOverview, useMyCompany } from '@/lib/api/hooks/jobs';
import { cn } from '@/lib/cn';
import { cityLabel } from '@/lib/format';
import { Applicants } from './Applicants';
import { CreateCompany, EditCompanySheet } from './CompanyForm';
import { MyJobs } from './MyJobs';
import { PostJobForm } from './PostJobForm';

/**
 * The employer portal ("Company / Agency" mode). Everything here belongs to the company of the signed-in person:
 * the server checks the owner on every call, so a person can never open somebody else's applicants.
 */
export function Company() {
  const mine = useMyCompany();
  return (
    <Screen className="bg-slate-100">
      <main className="no-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto p-3.5 pb-10">
        {mine.isPending && (
          <div className="space-y-3" role="status" aria-busy="true">
            <Skeleton className="h-44 rounded-2xl" />
            <Skeleton className="h-64 rounded-2xl" />
          </div>
        )}
        {mine.isError && <ErrorState error={mine.error} onRetry={() => void mine.refetch()} />}
        {mine.data && mine.data.company === null && <CreateCompany />}
        {mine.data?.company && <Portal company={mine.data.company} />}
      </main>
    </Screen>
  );
}

function Portal({ company }: { company: MyCompany }) {
  const overview = useCompanyOverview(true);
  const [pay, setPay] = useState<PayItem | null>(null);
  const [editing, setEditing] = useState<MyCompany | null>(null);

  return (
    <>
      <Header company={company} stats={overview.data} onBoost={() => setPay('boost')} onEdit={() => setEditing(company)} />
      <PostJobForm />
      {overview.isError ? <ErrorState error={overview.error} onRetry={() => void overview.refetch()} className="py-4" /> : <MyJobs jobs={overview.data?.jobs ?? []} />}
      <Applicants />
      <PaymentSheet item={pay} onClose={() => setPay(null)} />
      <EditCompanySheet company={editing} onClose={() => setEditing(null)} />
    </>
  );
}

interface HeaderProps {
  company: MyCompany;
  stats?: { activeJobs: number; applicants: number; views: number };
  onBoost: () => void;
  onEdit: () => void;
}

/** The dark card at the top: NIPC badge, company name, the "Boost Job" button and three numbers. */
function Header({ company, stats, onBoost, onEdit }: HeaderProps) {
  const { t, i18n } = useTranslation();
  const number = (n: number | undefined) => (n === undefined ? '–' : new Intl.NumberFormat(`${i18n.language}-u-nu-latn`).format(n));
  const nipc = company.nipc ? t('company.head.nipc', { nipc: company.nipc }) : t('company.head.noNipc');

  const tiles: Array<{ label: string; value: string; tone: string }> = [
    { label: t('company.kpi.activeJobs'), value: number(stats?.activeJobs), tone: 'text-white' },
    { label: t('company.kpi.applicants'), value: number(stats?.applicants), tone: 'text-emerald-400' },
    { label: t('company.kpi.views'), value: number(stats?.views), tone: 'text-amber-400' },
  ];

  return (
    <section className="space-y-3 rounded-2xl bg-slate-900 p-4 text-white shadow-md">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span
            className={cn(
              'rounded-sm border px-2 py-0.5 text-[10px] font-bold',
              company.verified ? 'border-emerald-500/30 bg-emerald-500/20 text-emerald-300' : 'border-amber-400/30 bg-amber-400/20 text-amber-300',
            )}
          >
            {nipc} • {company.verified ? t('company.head.verified') : t('company.head.pending')}
          </span>
          <h2 className="m-0 mt-1 truncate text-base font-extrabold">{company.name}</h2>
          <p className="m-0 text-xs text-slate-400">{t('company.head.sub', { city: cityLabel(t, company.city) })}</p>
        </div>
        <button type="button" onClick={onBoost} className="shrink-0 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-extrabold text-slate-900 transition hover:bg-amber-300">
          <span aria-hidden="true">⚡ </span>
          {t('company.head.boost')}
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2 pt-1">
        {tiles.map((tile) => (
          <div key={tile.label} className="rounded-xl bg-slate-800 p-2.5 text-center">
            <p className={cn('m-0 text-lg font-extrabold', tile.tone)}>{tile.value}</p>
            <p className="m-0 text-[10px] text-slate-400">{tile.label}</p>
          </div>
        ))}
      </div>

      <div className="flex items-start gap-3 border-t border-slate-800 pt-2.5">
        {!company.verified && <p className="m-0 min-w-0 flex-1 text-[11px] leading-snug text-slate-400">{t('company.head.verifyHow')}</p>}
        <button type="button" onClick={onEdit} className="ml-auto flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 transition hover:bg-slate-700">
          <Fa name="pen" />
          {t('company.head.edit')}
        </button>
      </div>
    </section>
  );
}
