import type { MyCompany } from '@banglarmokh/contracts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Screen } from '@/components/layout/Screen';
import { PaymentSheet, type PayItem } from '@/components/market/PaymentSheet';
import { Button } from '@/components/ui/Button';
import { Fa } from '@/components/ui/Fa';
import { ErrorState, Skeleton } from '@/components/ui/States';
import { useCompanyOverview, useMyCompany } from '@/lib/api/hooks/jobs';
import { cn } from '@/lib/cn';
import { useTrustFeatures } from '@/lib/api/hooks/trust';
import { cityLabel } from '@/lib/format';
import { CompanyTrustEntry } from '@/screens/trust/CompanyTrustEntry';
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
    <Screen className="bg-page">
      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 pb-10 pt-3 [&>*]:flex-none">
        {mine.isPending && (
          <div className="flex flex-col gap-3" role="status" aria-busy="true">
            <Skeleton className="h-44 rounded-[20px]" />
            <Skeleton className="h-64 rounded-[20px]" />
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
      <CompanyTrustEntry company={company} />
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
  const checksOn = useTrustFeatures().companyChecks;
  const number = (n: number | undefined) => (n === undefined ? '–' : new Intl.NumberFormat(`${i18n.language}-u-nu-latn`).format(n));
  const nipc = company.nipc ? t('company.head.nipc', { nipc: company.nipc }) : t('company.head.noNipc');

  const tiles: Array<{ label: string; value: string; tone: string }> = [
    { label: t('company.kpi.activeJobs'), value: number(stats?.activeJobs), tone: 'text-white' },
    { label: t('company.kpi.applicants'), value: number(stats?.applicants), tone: 'text-emerald-300' },
    { label: t('company.kpi.views'), value: number(stats?.views), tone: 'text-amber-400' },
  ];

  return (
    <section className="flex flex-col gap-3 rounded-[20px] bg-night p-4 text-white">
      <span
        className={cn(
          'self-start rounded-md px-2 py-0.5 text-[11px] font-extrabold',
          company.verified ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-400/20 text-amber-300',
        )}
      >
        {nipc} • {company.verified ? t('company.head.verified') : t('company.head.pending')}
      </span>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="m-0 truncate text-lg font-extrabold leading-snug">{company.name}</h2>
          <p className="m-0 text-[13px] text-slate-300">{t('company.head.sub', { city: cityLabel(t, company.city) })}</p>
        </div>
        <button
          type="button"
          onClick={onBoost}
          className="inline-flex h-10 flex-none items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 text-[13px] font-extrabold text-slate-900 transition hover:bg-amber-300 active:scale-[0.98]"
        >
          <Fa name="bolt" strokeWidth={2.4} className="text-base" />
          {t('company.head.boost')}
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {tiles.map((tile) => (
          <div key={tile.label} className="rounded-2xl bg-white/10 px-2 py-3 text-center">
            <p className={cn('m-0 text-xl font-extrabold leading-none', tile.tone)}>{tile.value}</p>
            <p className="m-0 mt-1.5 text-xs leading-4 text-slate-300">{tile.label}</p>
          </div>
        ))}
      </div>

      <div className="flex items-start gap-3 border-t border-white/10 pt-3">
        {!company.verified && <p className="m-0 min-w-0 flex-1 text-xs leading-[18px] text-slate-300">{checksOn ? t('company.head.verifyChecks') : t('company.head.verifyHow')}</p>}
        <Button variant="soft" size="sm" className="ml-auto flex-none bg-white/10 text-white hover:bg-white/20" icon={<Fa name="pen" strokeWidth={2.2} className="text-base" />} onClick={onEdit}>
          {t('company.head.edit')}
        </Button>
      </div>
    </section>
  );
}
