import { useTranslation } from 'react-i18next';
import { Button } from './Button';
import { Sheet } from './Sheet';

interface ConfirmSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  body: string;
  /** Text of the button that does the thing, for example "Block". */
  confirm: string;
  /** Red button for things that cannot be undone. */
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
}

/**
 * "Are you sure?" pop-up. The first button that gets keyboard focus is Cancel, so a stray Enter key
 * never confirms something destructive.
 */
export function ConfirmSheet({ open, onClose, title, body, confirm, danger = false, busy = false, onConfirm }: ConfirmSheetProps) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <h2 className="m-0 pr-12 text-[21px] font-extrabold leading-snug text-slate-900" aria-hidden="true">
        {title}
      </h2>
      <p className="m-0 mb-5 mt-2 text-sm leading-5 text-slate-600">{body}</p>
      <div className="flex gap-2.5">
        <Button variant="soft" size="lg" className="flex-1" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button variant={danger ? 'danger' : 'primary'} size="lg" className="flex-1" loading={busy} onClick={onConfirm}>
          {confirm}
        </Button>
      </div>
    </Sheet>
  );
}
