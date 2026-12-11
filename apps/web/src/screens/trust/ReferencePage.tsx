import type { ReferenceInvite } from '@banglarmokh/contracts';
import { referenceRelations } from '@banglarmokh/contracts/constants';
import { CheckCircle2 } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { brand } from '@/brand';
import { Screen } from '@/components/layout/Screen';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Logo } from '@/components/ui/Logo';
import { ErrorState, Loading } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { isLang, LANGS, LANG_NAMES, setLang } from '@/i18n';
import { ApiError } from '@/lib/api/http';
import { useAnswerReference, useReferenceInvite } from '@/lib/api/hooks/trust';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { useNoIndex } from '@/lib/no-index';
import { monthText } from '@/lib/work';
import { Gone } from '../cv/PublicCv';

type Relation = (typeof referenceRelations)[number];

/**
 * The page a reference link opens (/r/:token). A person who worked with someone gets a text message with this link and answers in one
 * minute, without an account. A wrong, old, used or removed link looks exactly the same ("This link does not work any more"), so
 * nobody can learn which links are real. The page asks search engines to keep away, never writes the address anywhere, and keeps
 * nothing about the invitation after it is left. The language can be changed here, because this person may not have the app.
 */
export function ReferencePage() {
  const { t } = useTranslation();
  const { token } = useParams();
  const invite = useReferenceInvite(token);
  useNoIndex(t('checks.referee.pageTitle'));

  const gone = invite.error instanceof ApiError && invite.error.status === 404;

  return (
    <Screen className="bg-page">
      {/* On a small phone the three language buttons do not fit beside the name: they go to their own line, on the right. */}
      <header className="flex flex-none flex-wrap items-center justify-between gap-x-2.5 gap-y-2 px-4 pb-1 pt-4">
        <div className="flex shrink-0 items-center gap-2.5">
          <Logo height={32} />
          <span className="text-base font-extrabold text-ink">{brand.name}</span>
        </div>
        <LanguageButtons />
      </header>
      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 pb-8 pt-3">
        {invite.isPending && <Loading className="py-16" />}
        {gone && <Gone title={t('checks.referee.gone')} body={t('checks.referee.goneBody')} />}
        {invite.isError && !gone && <ErrorState error={invite.error} onRetry={() => void invite.refetch()} />}
        {invite.data && token && <Answer invite={invite.data} token={token} />}
      </main>
    </Screen>
  );
}

/** Three small buttons, each written in its own language, so a person finds theirs without reading anything else. */
function LanguageButtons() {
  const { t, i18n } = useTranslation();
  const now = isLang(i18n.language) ? i18n.language : 'en';
  return (
    <div role="group" aria-label={t('auth.welcome.choose')} className="ml-auto flex flex-none gap-1.5">
      {LANGS.map((id) => (
        <button
          key={id}
          type="button"
          lang={id}
          aria-pressed={id === now}
          onClick={() => setLang(id)}
          className={cn(
            'inline-flex h-11 min-w-11 items-center justify-center rounded-xl border-[1.5px] px-2.5 text-[13px] font-bold',
            id === now ? 'border-brand bg-brand-tint text-brand' : 'border-line-2 bg-white text-ink',
          )}
        >
          {LANG_NAMES[id]}
        </button>
      ))}
    </div>
  );
}

function Answer({ invite, token }: { invite: ReferenceInvite; token: string }) {
  const { t, i18n } = useTranslation();
  const answer = useAnswerReference(token);
  const labelId = useId();
  const [relation, setRelation] = useState<Relation | null>(null);
  const [ticks, setTicks] = useState({ knows: false, datesOk: false, notFamily: false });
  const [tried, setTried] = useState(false);
  const [state, setState] = useState<'form' | 'done' | 'gone'>('form');

  const name = invite.personName;
  const to = invite.endMonth ? monthText(invite.endMonth, i18n.language) : t('checks.referee.now');
  const allTicked = ticks.knows && ticks.datesOk && ticks.notFamily;

  const send = (kind: 'confirm' | 'decline') => {
    if (answer.isPending) return;
    if (kind === 'confirm') {
      setTried(true);
      if (!relation || !allTicked) return;
    }
    answer.mutate(kind === 'confirm' ? { answer: 'confirm', relation: relation ?? undefined, knowsPerson: true, datesOk: true, notFamily: true } : { answer: 'decline' }, {
      onSuccess: () => setState('done'),
      onError: (e) => {
        // A link that was used or ended in the meantime looks like any other bad link.
        if (e instanceof ApiError && e.status === 404) setState('gone');
        else toast.error(errorText(e));
      },
    });
  };

  if (state === 'gone') return <Gone title={t('checks.referee.gone')} body={t('checks.referee.goneBody')} />;
  if (state === 'done') {
    return (
      <div role="status" className="mt-8 flex flex-col items-center gap-3 rounded-2xl bg-white px-6 py-10 text-center">
        <CheckCircle2 size={44} strokeWidth={2} aria-hidden="true" className="text-ptGreen-600" />
        <h1 className="m-0 text-[21px] font-extrabold leading-snug text-ink">{t('checks.referee.done')}</h1>
        <p className="m-0 text-sm leading-[21px] text-muted">{t('checks.referee.privacy')}</p>
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        send('confirm');
      }}
      className="flex flex-col gap-3.5"
    >
      <div>
        <h1 className="m-0 break-words text-[21px] font-extrabold leading-snug text-ink">{t('checks.referee.title', { name })}</h1>
        <p className="m-0 mt-1 break-words text-[15px] font-bold leading-[22px] text-ink">{t('checks.referee.job', { title: invite.title, employer: invite.employer })}</p>
        <p className="m-0 text-[13px] font-semibold text-muted">{t('checks.referee.period', { from: monthText(invite.startMonth, i18n.language), to })}</p>
        <p className="m-0 mt-2 text-sm leading-[21px] text-muted">{t('checks.referee.intro')}</p>
      </div>

      <div className="rounded-2xl bg-white p-3.5 shadow-sm">
        <p id={labelId} className="m-0 mb-2 text-sm font-extrabold text-ink">
          {t('checks.referee.howKnow', { name })}
        </p>
        <div role="group" aria-labelledby={labelId} className="flex flex-wrap gap-2">
          {referenceRelations.map((r) => (
            <Chip key={r} selected={relation === r} onSelect={() => setRelation(r)}>
              {t(`checks.references.relation.${r}`)}
            </Chip>
          ))}
        </div>
        {tried && !relation && (
          <p role="alert" className="m-0 mt-2 text-xs font-semibold text-ptRed-600">
            {t('checks.referee.errors.relation')}
          </p>
        )}
      </div>

      <fieldset className="m-0 flex min-w-0 flex-col gap-1 rounded-2xl border-0 bg-white p-3.5 shadow-sm">
        <legend className="float-left mb-2 w-full p-0 text-sm font-extrabold text-ink">{t('checks.referee.sentences')}</legend>
        {(['knows', 'datesOk', 'notFamily'] as const).map((key) => (
          <label key={key} className="flex min-h-11 items-start gap-3 py-1 text-[15px] font-semibold leading-[22px] text-ink">
            <input type="checkbox" checked={ticks[key]} onChange={(e) => setTicks((before) => ({ ...before, [key]: e.target.checked }))} className="mt-0.5 h-5 w-5 flex-none accent-brand" />
            <span className="min-w-0 break-words">{t(`checks.referee.${key}`, { name })}</span>
          </label>
        ))}
        {tried && !allTicked && (
          <p role="alert" className="m-0 mt-1 text-xs font-semibold text-ptRed-600">
            {t('checks.referee.errors.sentences')}
          </p>
        )}
      </fieldset>

      <Button type="submit" size="lg" full loading={answer.isPending}>
        {t('checks.referee.confirm')}
      </Button>
      <Button variant="outline" size="lg" full disabled={answer.isPending} onClick={() => send('decline')}>
        {t('checks.referee.decline')}
      </Button>
      <p className="m-0 text-center text-xs leading-[18px] text-muted-2">{t('checks.referee.privacy')}</p>
    </form>
  );
}
