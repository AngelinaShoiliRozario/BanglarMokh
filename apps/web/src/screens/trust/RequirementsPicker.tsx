import type { DocumentKind, JobRequirements } from '@banglarmokh/contracts';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Chip } from '@/components/ui/Chip';
import { PAPER_ORDER } from '@/lib/trust';

/** The server accepts at most 5 papers for one job. */
export const MAX_REQUIRED_PAPERS = 5;

export const NO_REQUIREMENTS: JobRequirements = { docs: [], portuguese: null };

/** True when a company asked for at least one paper or a Portuguese level. */
export function hasRequirements(r: JobRequirements): boolean {
  return r.docs.length > 0 || r.portuguese !== null;
}

const LEVELS = ['none', 'basic', 'good'] as const;

interface RequirementsPickerProps {
  value: JobRequirements;
  onChange: (next: JobRequirements) => void;
  disabled?: boolean;
}

/**
 * The company's choice of "papers this job needs" and a Portuguese level. It only collects the choice: nothing is sent from here,
 * and picking a paper does not show anything to anybody. A worker is asked later, and only shares after saying yes.
 */
export function RequirementsPicker({ value, onChange, disabled }: RequirementsPickerProps) {
  const { t } = useTranslation();
  const id = useId();
  const full = value.docs.length >= MAX_REQUIRED_PAPERS;

  const toggle = (kind: DocumentKind) => {
    const on = value.docs.includes(kind);
    if (!on && full) return;
    // Always keep the order of the papers box, so the list looks the same wherever it is shown.
    const docs = PAPER_ORDER.filter((k) => (k === kind ? !on : value.docs.includes(k)));
    onChange({ ...value, docs });
  };

  return (
    <fieldset disabled={disabled} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
      <legend className="mb-1 p-0 text-[15px] font-extrabold leading-snug text-ink">{t('papers.require.title')}</legend>
      <p className="m-0 text-xs leading-[18px] text-muted-2">{t('papers.require.hint')}</p>

      <div>
        <p id={`${id}-docs`} className="m-0 mb-1.5 text-xs font-bold text-muted">
          {t('papers.require.papers')}
        </p>
        <div role="group" aria-labelledby={`${id}-docs`} className="flex flex-wrap gap-2">
          {PAPER_ORDER.map((kind) => {
            const on = value.docs.includes(kind);
            return (
              <Chip key={kind} selected={on} disabled={!on && full} onSelect={() => toggle(kind)} className="disabled:opacity-50">
                {t(`papers.kindShort.${kind}`)}
              </Chip>
            );
          })}
        </div>
        {full && <p className="m-0 mt-1.5 text-xs text-muted-2">{t('papers.require.max', { n: MAX_REQUIRED_PAPERS })}</p>}
      </div>

      <div>
        <p id={`${id}-pt`} className="m-0 mb-1.5 text-xs font-bold text-muted">
          {t('papers.require.portuguese')}
        </p>
        <div role="group" aria-labelledby={`${id}-pt`} className="flex gap-2">
          {LEVELS.map((level) => (
            <Chip key={level} selected={(value.portuguese ?? 'none') === level} onSelect={() => onChange({ ...value, portuguese: level === 'none' ? null : level })} className="min-w-0 flex-1 px-2">
              {t(`papers.require.level.${level}`)}
            </Chip>
          ))}
        </div>
      </div>
    </fieldset>
  );
}
