import { serviceCategories } from '@banglarmokh/contracts/constants';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AREA, FIELD, Field } from '@/components/market/Field';
import { Button } from '@/components/ui/Button';
import { Note } from '@/components/ui/Note';
import { Sheet } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/Toast';
import { useCreateService } from '@/lib/api/hooks/services';
import { errorText } from '@/lib/error-text';

type Category = (typeof serviceCategories)[number];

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
    <div className="flex flex-col gap-4">
      <div className="pr-12">
        <h2 className="m-0 text-[21px] font-extrabold leading-snug text-ink" aria-hidden="true">
          {t('services.post.title')}
        </h2>
        <p className="m-0 mt-1 text-[13px] leading-[19px] text-muted">{t('services.post.intro')}</p>
      </div>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label={t('services.post.titleLabel')} hideLabel>
          {(p) => <input {...p} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder={t('services.post.titlePlaceholder')} className={FIELD} />}
        </Field>
        <div className="grid grid-cols-2 gap-2.5">
          <Field label={t('services.post.category')} hideLabel>
            {(p) => (
              <select {...p} value={category} onChange={(e) => setCategory(e.target.value as Category)} className={FIELD}>
                {serviceCategories.map((c) => (
                  <option key={c} value={c}>
                    {t(`services.categories.${c}`)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t('services.post.rate')} hideLabel>
            {(p) => <input {...p} value={rate} maxLength={30} onChange={(e) => setRate(e.target.value)} placeholder={t('services.post.ratePlaceholder')} className={FIELD} />}
          </Field>
        </div>
        <Field label={t('services.post.area')} hideLabel>
          {(p) => <input {...p} value={area} maxLength={80} onChange={(e) => setArea(e.target.value)} placeholder={t('services.post.areaPlaceholder')} className={FIELD} />}
        </Field>
        <Field label={t('services.post.bio')} hint={t('services.post.safe')} hideLabel>
          {(p) => <textarea {...p} rows={2} value={bio} maxLength={400} onChange={(e) => setBio(e.target.value)} placeholder={t('services.post.bioPlaceholder')} className={`${AREA} resize-none`} />}
        </Field>
        <Note icon="circle-info">{t('services.book.safe')}</Note>
        <Button type="submit" variant="danger" size="lg" full disabled={!ready} loading={create.isPending}>
          {t('services.post.submit')}
        </Button>
      </form>
    </div>
  );
}
