import type { LanguageSkill, OpenToWork, WorkVisibility } from '@banglarmokh/contracts';
import { languageLevels, openToWorkAudiences, profileLimits, workVisibilities } from '@banglarmokh/contracts/constants';
import { Plus, X } from 'lucide-react';
import { useId, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Chip } from '@/components/ui/Chip';
import { Switch } from '@/components/ui/Switch';
import { knownLanguages, languageLine } from '@/lib/work';
import { FIELD, Field } from './formParts';

/** Everything the "Your work" part of the edit screen changes. The parent keeps it and builds the patch. */
export interface WorkDraft {
  trade: string;
  skills: string[];
  languages: LanguageSkill[];
  openOn: boolean;
  openFrom: string;
  audience: OpenToWork['audience'];
  visibility: WorkVisibility;
}

const OTHER = '__other__';
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * "Your work": trade, skills, languages with a level, "open to work" and who may see all this.
 * The profile is the CV, so these few things are typed once here and the CV, the job applications and the profile all use them.
 */
export function EditWork({ draft, onChange }: { draft: WorkDraft; onChange: (patch: Partial<WorkDraft>) => void }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <section aria-labelledby={`${id}-h`} className="flex flex-col gap-5 border-t border-line pt-5">
      <h2 id={`${id}-h`} className="m-0 text-base font-extrabold text-ink">
        {t('work.edit.section')}
      </h2>

      <Field label={t('work.edit.trade')} htmlFor={`${id}-trade`} hint={`${t('work.edit.tradeExample')}. ${t('work.edit.tradeHint')}`}>
        <input id={`${id}-trade`} value={draft.trade} maxLength={40} autoComplete="off" onChange={(e) => onChange({ trade: e.target.value })} className={FIELD} />
      </Field>

      <Skills skills={draft.skills} onChange={(skills) => onChange({ skills })} />
      <Languages languages={draft.languages} onChange={(languages) => onChange({ languages })} />

      <div className="flex flex-col gap-3 rounded-2xl bg-field p-3.5">
        <div className="flex min-h-11 items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-extrabold text-ink">{t('work.edit.openToWork')}</div>
            <div className="text-xs text-muted">{t('work.edit.openToWorkHint')}</div>
          </div>
          <Switch checked={draft.openOn} onChange={(openOn) => onChange({ openOn })} label={t('work.edit.openToWork')} />
        </div>
        {draft.openOn && (
          <>
            <Field label={t('work.edit.openFrom')} htmlFor={`${id}-from`}>
              <input id={`${id}-from`} type="date" value={draft.openFrom} onChange={(e) => onChange({ openFrom: e.target.value })} className={FIELD} />
            </Field>
            <div role="group" aria-label={t('work.edit.audience')}>
              <div className="mb-2 text-xs font-bold text-muted">{t('work.edit.audience')}</div>
              <div className="flex flex-wrap gap-2">
                {openToWorkAudiences.map((a) => (
                  <Chip key={a} selected={draft.audience === a} onSelect={() => onChange({ audience: a })}>
                    {t(`work.edit.audiences.${a}`)}
                  </Chip>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      <div role="group" aria-label={t('work.edit.visibility')}>
        <div className="mb-1 text-xs font-bold text-muted">{t('work.edit.visibility')}</div>
        <div className="mb-2.5 text-[11px] text-muted-2">{t('work.edit.visibilityHint')}</div>
        <div className="flex flex-wrap gap-2">
          {workVisibilities.map((v) => (
            <Chip key={v} selected={draft.visibility === v} onSelect={() => onChange({ visibility: v })}>
              {t(`work.edit.visibilities.${v}`)}
            </Chip>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- skills ---------- */

function Skills({ skills, onChange }: { skills: string[]; onChange: (skills: string[]) => void }) {
  const { t } = useTranslation();
  const id = useId();
  const [text, setText] = useState('');
  const full = skills.length >= profileLimits.skills;
  const word = text.trim();
  const canAdd = !full && word.length >= 2 && !skills.some((s) => same(s, word));

  const add = () => {
    if (!canAdd) return;
    onChange([...skills, word]);
    setText('');
  };
  // Enter adds the skill. Without this the Enter key would send the whole edit form.
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    add();
  };

  return (
    <div className="flex flex-col gap-2.5">
      <label htmlFor={`${id}-skill`} className="text-xs font-bold text-muted">
        {t('work.edit.skills')}
      </label>
      {skills.length > 0 && (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {skills.map((skill) => (
            <li key={skill} className="inline-flex min-h-11 items-center rounded-full bg-slate-100 pl-3.5 text-sm font-bold text-ink">
              {skill}
              <button type="button" aria-label={t('work.edit.skillRemove', { skill })} onClick={() => onChange(skills.filter((s) => s !== skill))} className="flex h-11 w-10 items-center justify-center text-muted hover:text-ink">
                <X size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input
          id={`${id}-skill`}
          value={text}
          maxLength={30}
          disabled={full}
          autoComplete="off"
          placeholder={t('work.edit.skillPlaceholder')}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          className={`${FIELD} min-w-0 flex-1`}
        />
        <button type="button" disabled={!canAdd} onClick={add} className="flex h-12 flex-none items-center gap-1.5 rounded-xl bg-ptGreen-600 px-4 text-sm font-extrabold text-white transition hover:bg-ptGreen-700 disabled:opacity-50">
          <Plus size={16} aria-hidden="true" />
          {t('work.edit.skillAdd')}
        </button>
      </div>
      <span className="text-[11px] text-muted-2">{full ? t('work.edit.skillsFull') : t('work.edit.skillsHint')}</span>
    </div>
  );
}

/* ---------- languages with a level ---------- */

function Languages({ languages, onChange }: { languages: LanguageSkill[]; onChange: (languages: LanguageSkill[]) => void }) {
  const { t } = useTranslation();
  const id = useId();
  const [pick, setPick] = useState<string>(knownLanguages[0]);
  const [other, setOther] = useState('');
  const [level, setLevel] = useState<LanguageSkill['level']>('b1');
  const full = languages.length >= profileLimits.languages;
  const name = pick === OTHER ? other.trim() : pick;
  const canAdd = !full && name.length >= 2 && name.length <= 24 && !languages.some((l) => same(l.name, name));

  const add = () => {
    if (!canAdd) return;
    onChange([...languages, { name, level }]);
    setOther('');
  };

  return (
    <div className="flex flex-col gap-2.5">
      <span className="text-xs font-bold text-muted">{t('work.edit.languages')}</span>
      {languages.length > 0 && (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {languages.map((l) => (
            <li key={l.name} className="inline-flex min-h-11 items-center rounded-full bg-slate-100 pl-3.5 text-sm font-bold text-ink">
              {languageLine(t, l)}
              <button
                type="button"
                aria-label={t('work.edit.languageRemove', { language: languageLine(t, l) })}
                onClick={() => onChange(languages.filter((x) => x.name !== l.name))}
                className="flex h-11 w-10 items-center justify-center text-muted hover:text-ink"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {!full && (
        <div className="flex flex-col gap-2 rounded-2xl bg-field p-3">
          <div className="flex gap-2">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <label htmlFor={`${id}-lang`} className="text-[11px] font-bold text-muted-2">
                {t('work.edit.languageName')}
              </label>
              <select id={`${id}-lang`} value={pick} onChange={(e) => setPick(e.target.value)} className={FIELD}>
                {knownLanguages.map((k) => (
                  <option key={k} value={k}>
                    {t(`work.langNames.${k}`)}
                  </option>
                ))}
                <option value={OTHER}>{t('work.edit.languageOther')}</option>
              </select>
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <label htmlFor={`${id}-level`} className="text-[11px] font-bold text-muted-2">
                {t('work.edit.languageLevel')}
              </label>
              <select id={`${id}-level`} value={level} onChange={(e) => setLevel(e.target.value as LanguageSkill['level'])} className={FIELD}>
                {languageLevels.map((lv) => (
                  <option key={lv} value={lv}>
                    {t(`work.level.${lv}`)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {pick === OTHER && (
            <input
              aria-label={t('work.edit.languageOther')}
              value={other}
              maxLength={24}
              autoComplete="off"
              placeholder={t('work.edit.languageOtherPlaceholder')}
              onChange={(e) => setOther(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                add();
              }}
              className={FIELD}
            />
          )}
          <button type="button" disabled={!canAdd} onClick={add} className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-slate-200 px-4 text-sm font-extrabold text-ink transition hover:bg-slate-300 disabled:opacity-50">
            <Plus size={16} aria-hidden="true" />
            {t('work.edit.languageAdd')}
          </button>
        </div>
      )}
      <span className="text-[11px] text-muted-2">{full ? t('work.edit.languagesFull') : t('work.edit.languagesHint')}</span>
    </div>
  );
}
