import type { DocumentKind, JobRequirementsView } from '@banglarmokh/contracts';
import { shareDays } from '@banglarmokh/contracts/constants';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Note } from '@/components/ui/Note';
import { Switch } from '@/components/ui/Switch';
import { paths } from '@/lib/paths';
import { Checklist } from './TrustCard';

export type ShareDays = (typeof shareDays)[number];

/** What the worker chose about showing papers, in the same step as applying. Nothing is sent until the application is. */
export interface ShareChoice {
  on: boolean;
  days: ShareDays;
}

export const NO_SHARE: ShareChoice = { on: false, days: 14 };

/** The papers of this job that the worker already has in the box (the ones that can be shared). */
export function shareableKinds(view: JobRequirementsView | undefined): DocumentKind[] {
  return (view?.mine?.items ?? []).filter((i) => i.key !== 'portuguese' && i.met).map((i) => i.key as DocumentKind);
}

interface JobNeedsProps {
  view: JobRequirementsView;
  companyVerified: boolean;
  share: ShareChoice;
  onShare: (next: ShareChoice) => void;
  /** Called before a link leaves the sheet, so the sheet can close. */
  onLeave: () => void;
}

/**
 * "This job asks for: ... You have 3 of 4." It is a look at what the worker already has. Opening the sheet shares nothing.
 * Showing the papers is a separate, clear choice, only for a verified company, only the papers the job lists.
 */
export function JobNeeds({ view, companyVerified, share, onShare, onLeave }: JobNeedsProps) {
  const { t } = useTranslation();
  const id = useId();
  const mine = view.mine;
  if (!mine || mine.total === 0) return null;

  const portuguese = view.requirements.portuguese;
  const all = mine.met === mine.total;
  const missingPaper = mine.items.some((i) => i.key !== 'portuguese' && !i.met);
  const missingPortuguese = mine.items.some((i) => i.key === 'portuguese' && !i.met);
  const shareable = shareableKinds(view);

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-2.5 rounded-2xl border border-line bg-field p-3">
      <h3 id={`${id}-title`} className="m-0 text-sm font-extrabold text-ink">
        {t('papers.job.needs')}
      </h3>
      <Checklist
        items={mine.items.map((i) => ({
          key: i.key,
          label: i.key === 'portuguese' && portuguese ? t(`papers.job.portuguese.${portuguese}`) : t(`papers.kind.${i.key as DocumentKind}`),
          done: i.met,
          doneLabel: t('papers.job.met'),
          todoLabel: t('papers.job.notMet'),
        }))}
      />
      <p className={`m-0 text-[13px] font-extrabold ${all ? 'text-ptGreen-700' : 'text-slate-700'}`}>{all ? t('papers.job.youHaveAll') : t('papers.job.youHave', { met: mine.met, total: mine.total })}</p>

      {(missingPaper || missingPortuguese) && (
        <div className="flex flex-wrap gap-2">
          {missingPaper && (
            <ButtonLink to={paths.documents} variant="outline" size="sm" onClick={onLeave}>
              {t('papers.job.openPapers')}
            </ButtonLink>
          )}
          {missingPortuguese && (
            <ButtonLink to={paths.editProfile} variant="outline" size="sm" onClick={onLeave}>
              {t('papers.job.addPortuguese')}
            </ButtonLink>
          )}
        </div>
      )}

      {/* Showing papers: only to a verified company, and only when at least one of the listed papers is in the box. */}
      {!companyVerified && view.requirements.docs.length > 0 && <Note icon="triangle-exclamation">{t('papers.job.notVerified')}</Note>}
      {companyVerified && view.requirements.docs.length > 0 && shareable.length === 0 && <p className="m-0 text-xs leading-[18px] text-muted-2">{t('papers.job.noneToShare')}</p>}
      {companyVerified && shareable.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-line pt-2.5">
          <div className="flex min-h-11 items-center justify-between gap-3">
            <span id={`${id}-share`} className="min-w-0 break-words text-sm font-extrabold text-ink">
              {t('papers.job.shareLine')}
            </span>
            <Switch checked={share.on} onChange={(on) => onShare({ ...share, on })} label={t('papers.job.shareLine')} />
          </div>
          <p className="m-0 text-xs leading-[18px] text-muted-2">{t('papers.job.shareHint')}</p>
          {share.on && (
            <div>
              <p id={`${id}-days`} className="m-0 mb-1.5 text-xs font-bold text-muted">
                {t('papers.job.shareFor')}
              </p>
              <div role="group" aria-labelledby={`${id}-days`} className="flex gap-2">
                {shareDays.map((d) => (
                  <Chip key={d} selected={share.days === d} onSelect={() => onShare({ ...share, days: d })} className="min-w-0 flex-1 px-2">
                    {t('papers.allow.days', { n: d })}
                  </Chip>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
