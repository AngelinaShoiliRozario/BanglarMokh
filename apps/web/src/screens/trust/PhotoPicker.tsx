import { Camera, ImageUp, Trash2 } from 'lucide-react';
import { useId, useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { ACCEPT, checkFile, shrinkImage, useObjectUrl } from '@/lib/upload';

interface PhotoPickerProps {
  label: string;
  hint?: string;
  value: File | null;
  onChange: (file: File | null) => void;
  /** "user" opens the front camera (a selfie). Without it the phone offers the camera and the gallery. */
  capture?: 'user';
  /** A message from the form ("Add a photo of the paper."). */
  error?: string | null;
  disabled?: boolean;
}

/**
 * One photo of a paper, chosen on the phone. Nothing is sent from here: the form sends the photo only when the person taps the
 * main button. The photo is made smaller first (like every photo in the app) and shown as a small picture, so the person can
 * see that the paper can be read before it leaves the phone.
 */
export function PhotoPicker({ label, hint, value, onChange, capture, error, disabled = false }: PhotoPickerProps) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [problem, setProblem] = useState<string | null>(null);
  const url = useObjectUrl(value);

  const onPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const bad = checkFile('image', file);
    if (bad) {
      setProblem(t(`common.media.${bad}`));
      return;
    }
    setProblem(null);
    onChange(await shrinkImage(file));
  };

  const shown = problem ?? error ?? null;
  const noteId = `${id}-note`;

  return (
    <div role="group" aria-labelledby={`${id}-label`}>
      <p id={`${id}-label`} className="m-0 mb-1.5 text-xs font-bold text-muted">
        {label}
      </p>
      {value && url ? (
        <div className="flex items-center gap-3 rounded-2xl border border-line-2 bg-white p-2.5">
          <img src={url} alt={t('papers.photoPick.preview')} className="h-20 w-20 flex-none rounded-xl bg-slate-100 object-cover" />
          <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
            <span className="text-sm font-extrabold text-ptGreen-700">{t('papers.photoPick.chosen')}</span>
            <div className="flex flex-wrap gap-1.5">
              <Button variant="soft" size="sm" disabled={disabled} icon={<ImageUp size={16} aria-hidden="true" />} onClick={() => input.current?.click()}>
                {t('papers.photoPick.change')}
              </Button>
              <Button variant="ghost" size="sm" disabled={disabled} aria-label={t('papers.photoPick.remove')} className="text-ptRed-600 hover:bg-ptRed-50" onClick={() => onChange(null)}>
                <Trash2 size={16} aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled}
          aria-describedby={hint || shown ? noteId : undefined}
          onClick={() => input.current?.click()}
          className={cn(
            'flex min-h-28 w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed bg-white px-4 py-5 text-center transition hover:bg-slate-50 disabled:opacity-60',
            shown ? 'border-ptRed-500' : 'border-placeholder',
          )}
        >
          <Camera size={30} strokeWidth={1.8} aria-hidden="true" className="text-muted" />
          <span className="text-sm font-extrabold text-ptGreen-700">{t('papers.photoPick.add')}</span>
        </button>
      )}
      <input ref={input} type="file" accept={ACCEPT.image} capture={capture} className="hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => void onPick(e)} />
      {(hint || shown) && (
        <p id={noteId} role={shown ? 'alert' : undefined} className={cn('m-0 mt-1.5 text-xs leading-snug', shown ? 'font-semibold text-ptRed-600' : 'text-muted-2')}>
          {shown ?? hint}
        </p>
      )}
    </div>
  );
}
