import { serviceCategories } from '@banglarmokh/contracts/constants';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AREA, FIELD_WHITE, Field } from '@/components/market/Field';
import { Fa } from '@/components/ui/Fa';
import { Sheet } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/Toast';
import { useCreateService } from '@/lib/api/hooks/services';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { SERVICE_EMOJI } from '@/lib/marketplace';

type Category = (typeof serviceCategories)[number];

/** The boxes of this pop-up are a little taller than the other forms (design: py-2.5). */
const BOX = cn(FIELD_WHITE, 'py-2.5');

interface PostServiceSheetProps {
  open: boolean;
  onClose: () => void;
}

/** "Post Service": a person lists a skill. Anyone can do it. The server limits it to 10 live services and 10 posts an hour. */
export function PostServiceSheet({ open, onClose }: PostServiceSheetProps) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onClose={onClose} title={t('services.post.title')}>
      {open && <PostServiceForm onDone={onClose} />}
    </Sheet>
  );
}

function PostServiceForm({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const create = useCreateService();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<Category>('electrician');
  const [rate, setRate] = useState('');
  const [area, setArea] = useState('');
  const [bio, setBio] = useState('');
  const ready = title.trim().length >= 3 && rate.trim().length >= 1 && area.trim().length >= 2;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready || create.isPending) return;
    create.mutate(
      { title: title.trim(), category, rate: rate.trim(), area: area.trim(), bio: bio.trim() },
      {
        onSuccess: () => {
          toast.show(t('services.post.done'));
          onDone();
        },
        onError: (err) => toast.error(errorText(err)),
      },
    );
  };

  return (
    <div className="space-y-3">
      <div className="pr-10">
        <h2 className="m-0 text-base font-bold text-slate-900">{t('services.post.title')}</h2>
        <p className="m-0 mt-1 text-xs text-slate-500">{t('services.post.intro')}</p>
      </div>
      <form onSubmit={submit} className="space-y-2.5 text-xs">
        <Field label={t('services.post.titleLabel')} hideLabel>
          {(p) => <input {...p} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder={t('services.post.titlePlaceholder')} className={BOX} />}
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t('services.post.category')} hideLabel>
            {(p) => (
              <select {...p} value={category} onChange={(e) => setCategory(e.target.value as Category)} className={cn(BOX, 'font-semibold')}>
                {serviceCategories.map((c) => (
                  <option key={c} value={c}>
                    {`${SERVICE_EMOJI[c]} ${t(`services.categories.${c}`)}`}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t('services.post.rate')} hideLabel>
            {(p) => <input {...p} value={rate} maxLength={30} onChange={(e) => setRate(e.target.value)} placeholder={t('services.post.ratePlaceholder')} className={BOX} />}
          </Field>
        </div>
        <Field label={t('services.post.area')} hideLabel>
          {(p) => <input {...p} value={area} maxLength={80} onChange={(e) => setArea(e.target.value)} placeholder={t('services.post.areaPlaceholder')} className={BOX} />}
        </Field>
        <Field label={t('services.post.bio')} hint={t('services.post.safe')} hideLabel>
          {(p) => <textarea {...p} rows={2} value={bio} maxLength={400} onChange={(e) => setBio(e.target.value)} placeholder={t('services.post.bioPlaceholder')} className={cn(AREA, 'resize-none bg-white')} />}
        </Field>
        <p role="note" className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] font-semibold leading-snug text-amber-900">
          <Fa name="circle-info" className="mt-0.5 flex-none text-amber-600" />
          <span>{t('services.book.safe')}</span>
        </p>
        <button
          type="submit"
          disabled={!ready || create.isPending}
          aria-busy={create.isPending || undefined}
          className="w-full rounded-2xl bg-ptRed-500 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-ptRed-600 disabled:opacity-50"
        >
          {t('services.post.submit')}
        </button>
      </form>
    </div>
  );
}
