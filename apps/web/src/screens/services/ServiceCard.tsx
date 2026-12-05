import type { Service } from '@banglarmokh/contracts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { Avatar } from '@/components/ui/Avatar';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Fa } from '@/components/ui/Fa';
import { toast } from '@/components/ui/Toast';
import { useContactService, useDeleteService, useUpdateService } from '@/lib/api/hooks/services';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { paths } from '@/lib/paths';

interface ServiceCardProps {
  service: Service;
  onBook: (service: Service) => void;
}

/** One service provider, drawn like the design. Your own services show "Pause" and "Delete" instead of "Book". */
export function ServiceCard({ service: s, onBook }: ServiceCardProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const contact = useContactService();
  const update = useUpdateService();
  const remove = useDeleteService();
  const [confirming, setConfirming] = useState(false);
  const paused = s.status === 'paused';

  const message = () => {
    if (contact.isPending) return;
    contact.mutate(s.id, {
      onSuccess: (chat) => navigate(paths.chat(chat.id)),
      onError: (e) => toast.error(errorText(e)),
    });
  };

  const togglePause = () => {
    if (update.isPending) return;
    update.mutate({ id: s.id, body: { status: paused ? 'active' : 'paused' } }, { onError: (e) => toast.error(errorText(e)) });
  };

  const deleteIt = () =>
    remove.mutate(s.id, {
      onSuccess: () => setConfirming(false),
      onError: (e) => {
        setConfirming(false);
        toast.error(errorText(e));
      },
    });

  return (
    <article className={cn('space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs', paused && 'bg-slate-50')}>
      <div className="flex items-start gap-3">
        <Avatar user={s.owner} size={56} shape="square" className="rounded-2xl border border-slate-200" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-1">
            <h2 className="m-0 truncate text-sm font-extrabold text-slate-900">{s.owner.name}</h2>
            <span className="shrink-0 rounded-lg bg-red-50 px-2 py-0.5 text-xs font-extrabold text-ptRed-600">{s.rate}</span>
          </div>
          <p className="m-0 mt-0.5 text-xs font-bold text-ptGreen-700">{s.title}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
            {s.rating !== null ? (
              <span className="font-bold text-amber-700">
                <Fa name="star" className="text-amber-500" /> {t('services.card.rating', { rating: s.rating.toFixed(1), count: s.ratingCount })}
              </span>
            ) : (
              <span className="rounded-sm bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">{t('services.card.newProvider')}</span>
            )}
            {s.completedCount > 0 && <span>• {t('services.card.done', { count: s.completedCount })}</span>}
            <span>• {s.area}</span>
          </div>
        </div>
      </div>

      {s.bio && <p className="m-0 text-xs leading-relaxed text-slate-600">{s.bio}</p>}

      {s.viewer.isOwner ? (
        <div className="space-y-2 pt-1">
          <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
            <Fa name="user" />
            {t('services.card.yours')}
            {paused && <span className="rounded-sm bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800">{t('services.card.paused')}</span>}
          </p>
          {paused && <p className="text-[11px] leading-snug text-slate-500">{t('services.card.pausedNote')}</p>}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={togglePause} disabled={update.isPending} className="rounded-xl bg-slate-100 py-2 text-xs font-bold text-slate-800 transition hover:bg-slate-200 disabled:opacity-50">
              {paused ? t('services.card.resume') : t('services.card.pause')}
            </button>
            <button type="button" onClick={() => setConfirming(true)} className="rounded-xl bg-red-50 py-2 text-xs font-bold text-ptRed-600 transition hover:bg-red-100">
              {t('services.card.remove')}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-[1fr_1fr_auto] gap-2 pt-1">
          <button
            type="button"
            onClick={() => onBook(s)}
            aria-label={t('services.card.bookLabel', { name: s.owner.name, title: s.title })}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-ptGreen-600 py-2 text-xs font-bold text-white transition hover:bg-ptGreen-700"
          >
            <Fa name="calendar-check" />
            {t('services.card.book')}
          </button>
          <button
            type="button"
            onClick={message}
            disabled={contact.isPending}
            aria-label={t('services.card.messageLabel', { name: s.owner.name, title: s.title })}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 py-2 text-xs font-bold text-slate-800 transition hover:bg-slate-200 disabled:opacity-50"
          >
            <Fa name="comment-dots" className="text-ptGreen-600" />
            {t('services.card.message')}
          </button>
          <Link to={paths.report('service', s.id)} aria-label={t('services.card.report')} className="flex items-center rounded-xl border border-slate-200 px-3 text-slate-500 hover:bg-slate-50 hover:text-ptRed-600">
            <Fa name="flag" className="text-sm" />
          </Link>
        </div>
      )}

      <ConfirmSheet
        open={confirming}
        onClose={() => setConfirming(false)}
        title={t('services.card.removeTitle')}
        body={t('services.card.removeBody')}
        confirm={t('services.card.remove')}
        danger
        busy={remove.isPending}
        onConfirm={deleteIt}
      />
    </article>
  );
}
