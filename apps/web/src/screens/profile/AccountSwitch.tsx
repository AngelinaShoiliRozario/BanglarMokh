import { Building2, Check, ChevronDown, User } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/lib/cn';
import { paths } from '@/lib/paths';

/**
 * The account switch (it replaces the "Employer Panel" button on a person's profile): one button that says which account you are
 * in, and a pop-up to move to the company page. The Jobs and Services screens already have a Worker / Company switch: this is
 * the same idea. A person owns one company page.
 */
export function AccountSwitch() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const row = 'flex min-h-16 w-full items-center gap-3.5 rounded-2xl px-3 py-2 text-left transition-colors';

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={t('work.account.buttonLabel')}
        onClick={() => setOpen(true)}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-100 px-3 text-sm font-extrabold text-slate-900 transition hover:bg-slate-200"
      >
        <User size={18} aria-hidden="true" />
        {t('work.account.button')}
        <ChevronDown size={18} aria-hidden="true" />
      </button>

      <Sheet open={open} onClose={() => setOpen(false)} title={t('work.account.title')}>
        <h2 className="m-0 pb-2 pr-12 text-[21px] font-extrabold leading-snug text-slate-900" aria-hidden="true">
          {t('work.account.title')}
        </h2>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          <li>
            <button type="button" aria-current="true" onClick={() => setOpen(false)} className={cn(row, 'bg-brand-tint')}>
              <User size={24} aria-hidden="true" className="flex-none text-ptGreen-600" />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-extrabold text-ink">{t('work.account.personal')}</span>
                <span className="block text-[13px] text-muted">{t('work.account.personalNote')}</span>
              </span>
              <span className="flex flex-none items-center gap-1 text-xs font-bold text-ptGreen-600">
                <Check size={16} strokeWidth={2.6} aria-hidden="true" />
                {t('work.account.here')}
              </span>
            </button>
          </li>
          <li>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate(paths.company);
              }}
              className={cn(row, 'hover:bg-slate-50')}
            >
              <Building2 size={24} aria-hidden="true" className="flex-none text-slate-700" />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-extrabold text-ink">{t('work.account.company')}</span>
                <span className="block text-[13px] text-muted">{t('work.account.companyNote')}</span>
              </span>
            </button>
          </li>
        </ul>
      </Sheet>
    </>
  );
}
