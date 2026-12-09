import { useTranslation } from 'react-i18next';
import { Screen } from '@/components/layout/Screen';
import { Fa, type SolidIcon } from '@/components/ui/Fa';
import { Note } from '@/components/ui/Note';
import { TopBar } from '@/components/ui/TopBar';
import { paths } from '@/lib/paths';

/** The five rules, in the order people most need them. Each has a small picture; the words carry the meaning. */
const RULES: ReadonlyArray<{ id: 'noFee' | 'noNumbers' | 'seeFirst' | 'verified' | 'report'; icon: SolidIcon }> = [
  { id: 'noFee', icon: 'hand-holding-dollar' },
  { id: 'noNumbers', icon: 'lock' },
  { id: 'seeFirst', icon: 'house' },
  { id: 'verified', icon: 'shield-check' },
  { id: 'report', icon: 'flag' },
];

/**
 * "Stay safe from scams": the short page behind "Learn more" in the safety line on Home.
 * It is plain text only (nothing here comes from the server or from other people), so there is nothing to trust or to clean.
 */
export function Safety() {
  const { t } = useTranslation();
  return (
    <Screen className="bg-page">
      <TopBar title={t('safety.title')} fallback={paths.home} />
      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-8 pt-4 [&>*]:flex-none">
        <p className="m-0 text-[15px] leading-[22px] text-ink">{t('safety.intro')}</p>
        <ol aria-label={t('safety.rulesLabel')} className="m-0 flex list-none flex-col gap-2.5 p-0">
          {RULES.map((rule) => (
            <li key={rule.id} className="flex gap-3 rounded-[18px] border border-line bg-white p-3.5">
              <span aria-hidden="true" className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-brand-tint text-ptGreen-600">
                <Fa name={rule.icon} strokeWidth={2.2} className="text-xl" />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <h2 className="m-0 text-[15px] font-extrabold leading-5 text-ink">{t(`safety.rules.${rule.id}.title`)}</h2>
                <p className="m-0 text-[14px] leading-5 text-muted">{t(`safety.rules.${rule.id}.body`)}</p>
              </div>
            </li>
          ))}
        </ol>
        <Note icon="triangle-exclamation">{t('safety.paid')}</Note>
      </main>
    </Screen>
  );
}
