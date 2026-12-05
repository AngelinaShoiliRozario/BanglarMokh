import type { MyCompany, UpdateCompanyBody } from '@banglarmokh/contracts';
import { cities, isValidPtTaxId } from '@banglarmokh/contracts/constants';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AREA, FIELD, Field } from '@/components/market/Field';
import { Fa } from '@/components/ui/Fa';
import { Sheet } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/Toast';
import { useCreateCompany, useUpdateCompany } from '@/lib/api/hooks/jobs';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { cityLabel } from '@/lib/format';

interface Values {
  name: string;
  city: string;
  about: string;
  nipc: string;
}

/** Spaces, dots and dashes are allowed when typing a tax number. The server gets digits only. */
const cleanNipc = (text: string) => text.replace(/[\s.-]/g, '');

interface FieldsProps {
  initial: Values;
  submitLabel: string;
  busy: boolean;
  /** Shown above the button. */
  note?: string;
  onSubmit: (values: Values) => void;
}

/** The company boxes, shared by "create" and "edit". */
function CompanyFields({ initial, submitLabel, busy, note, onSubmit }: FieldsProps) {
  const { t } = useTranslation();
  const [v, setV] = useState<Values>(initial);
  const nipc = cleanNipc(v.nipc);
  const nipcBad = nipc.length > 0 && !isValidPtTaxId(nipc);
  const ready = v.name.trim().length >= 2 && !nipcBad;
  const set = (key: keyof Values) => (value: string) => setV((old) => ({ ...old, [key]: value }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready || busy) return;
    onSubmit({ name: v.name.trim(), city: v.city, about: v.about.trim(), nipc });
  };

  return (
    <form onSubmit={submit} className="space-y-2.5 text-xs">
      <Field label={t('company.create.name')}>
        {(p) => <input {...p} value={v.name} maxLength={80} autoComplete="organization" onChange={(e) => set('name')(e.target.value)} placeholder={t('company.create.namePlaceholder')} className={FIELD} />}
      </Field>
      <Field label={t('company.create.city')}>
        {(p) => (
          <select {...p} value={v.city} onChange={(e) => set('city')(e.target.value)} className={FIELD}>
            {cities.map((c) => (
              <option key={c} value={c}>
                {cityLabel(t, c)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={t('company.create.about')}>
        {(p) => <textarea {...p} rows={2} value={v.about} maxLength={300} onChange={(e) => set('about')(e.target.value)} placeholder={t('company.create.aboutPlaceholder')} className={cn(AREA, 'resize-none')} />}
      </Field>
      <Field label={t('company.create.nipc')} hint={t('company.create.nipcHint')} error={nipcBad ? t('company.create.nipcInvalid') : null}>
        {(p) => <input {...p} value={v.nipc} inputMode="numeric" maxLength={14} autoComplete="off" onChange={(e) => set('nipc')(e.target.value)} placeholder="5XXXXXXXX" className={FIELD} />}
      </Field>
      {note && (
        <p role="note" className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] font-semibold leading-snug text-amber-900">
          <Fa name="circle-info" className="mt-0.5 flex-none text-amber-600" />
          <span>{note}</span>
        </p>
      )}
      <button
        type="submit"
        disabled={!ready || busy}
        aria-busy={busy || undefined}
        className="w-full rounded-xl bg-ptGreen-600 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-ptGreen-700 disabled:opacity-50"
      >
        {submitLabel}
      </button>
    </form>
  );
}

/** A person without a company sees this card instead of the employer portal. */
export function CreateCompany() {
  const { t } = useTranslation();
  const create = useCreateCompany();

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <div>
        <h2 className="m-0 flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <Fa name="building" className="text-ptGreen-600" />
          {t('company.create.title')}
        </h2>
        <p className="m-0 mt-1 text-xs leading-relaxed text-slate-600">{t('company.create.intro')}</p>
      </div>
      <CompanyFields
        initial={{ name: '', city: 'Lisbon', about: '', nipc: '' }}
        submitLabel={t('company.create.submit')}
        busy={create.isPending}
        onSubmit={(v) =>
          create.mutate(
            { name: v.name, city: v.city as (typeof cities)[number], about: v.about, nipc: v.nipc || undefined },
            { onSuccess: () => toast.show(t('company.create.done')), onError: (e) => toast.error(errorText(e)) },
          )
        }
      />
    </section>
  );
}

interface EditCompanySheetProps {
  /** The company to edit. Null keeps the sheet closed. */
  company: MyCompany | null;
  onClose: () => void;
}

/** Change the name, city, text or NIPC. A change of name or NIPC removes the verified tick until staff check again (the server does this). */
export function EditCompanySheet({ company, onClose }: EditCompanySheetProps) {
  const { t } = useTranslation();
  return (
    <Sheet open={company !== null} onClose={onClose} title={t('company.edit.title')}>
      {company && <EditBody key={company.id} company={company} onClose={onClose} />}
    </Sheet>
  );
}

function EditBody({ company, onClose }: { company: MyCompany; onClose: () => void }) {
  const { t } = useTranslation();
  const update = useUpdateCompany();
  const initial: Values = { name: company.name, city: company.city, about: company.about, nipc: company.nipc ?? '' };

  const save = (v: Values) => {
    const patch: UpdateCompanyBody = {};
    if (v.name !== initial.name) patch.name = v.name;
    if (v.city !== initial.city) patch.city = v.city as (typeof cities)[number];
    if (v.about !== initial.about) patch.about = v.about;
    if (v.nipc !== cleanNipc(initial.nipc)) patch.nipc = v.nipc || null;
    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }
    update.mutate(patch, {
      onSuccess: () => {
        toast.show(t('company.edit.done'));
        onClose();
      },
      onError: (e) => toast.error(errorText(e)),
    });
  };

  return (
    <div className="space-y-3">
      <h2 className="pr-10 text-base font-bold text-slate-900">{t('company.edit.title')}</h2>
      <CompanyFields initial={initial} submitLabel={t('company.edit.save')} busy={update.isPending} note={company.verified ? t('company.edit.changeNote') : undefined} onSubmit={save} />
    </div>
  );
}
