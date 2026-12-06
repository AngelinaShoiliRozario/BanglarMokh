import type { Service } from '@banglarmokh/contracts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Fa } from '@/components/ui/Fa';
import { IconLink } from '@/components/ui/IconButton';
import { toast } from '@/components/ui/Toast';
import { useContactService, useDeleteService, useUpdateService } from '@/lib/api/hooks/services';
import { cn } from '@/lib/cn';
import { errorText } from '@/lib/error-text';
import { paths } from '@/lib/paths';

interface ServiceCardProps {
  service: Service;
  onBook: (service: Service) => void;
}

/** One service provider. Your own services show "Pause" and "Delete" instead of "Book". */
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
    <article className={cn('flex flex-col gap-3 rounded-[20px] bg-white p-4', paused && 'bg-field')}>
      <div className="flex items-start gap-3">
        <Avatar user={s.owner} size={56} shape="square" className="rounded-2xl" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h2 className="m-0 truncate text-[17px] font-extrabold leading-snug text-ink">{s.owner.name}</h2>
            <span className="flex-none rounded-lg bg-ptRed-50 px-2 py-1 text-[13px] font-extrabold text-ptRed-600">{s.rate}</span>
          </div>
          <p className="m-0 text-sm font-bold text-ptGreen-600">{s.title}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
            {s.rating !== null ? (
              <span className="font-bold text-note-ink">
                <Fa name="star" strokeWidth={2} className="text-amber-500" /> {t('services.card.rating', { rating: s.rating.toFixed(1), count: s.ratingCount })}
              </span>
            ) : (
              <span className="flex h-5 items-center rounded-md bg-tone-4-bg px-1.5 text-[11px] font-extrabold text-tone-4-fg">{t('services.card.newProvider')}</span>
            )}
            {s.completedCount > 0 && <span>• {t('services.card.done', { count: s.completedCount })}</span>}
            <span>• {s.area}</span>
          </div>
        </div>
      </div>

      {s.bio && <p className="m-0 text-sm leading-[21px] text-slate-700">{s.bio}</p>}

      {s.viewer.isOwner ? (
        <div className="flex flex-col gap-2.5">
          <p className="m-0 flex items-center gap-1.5 text-[13px] font-bold text-muted">
            <Fa name="user" strokeWidth={2.2} className="text-base" />
            {t('services.card.yours')}
            {paused && <span className="rounded-md bg-tone-0-bg px-1.5 py-0.5 text-[11px] font-extrabold text-tone-0-fg">{t('services.card.paused')}</span>}
          </p>
          {paused && <p className="m-0 text-[13px] leading-[19px] text-muted-2">{t('services.card.pausedNote')}</p>}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="soft" disabled={update.isPending} onClick={togglePause}>
              {paused ? t('services.card.resume') : t('services.card.pause')}
            </Button>
            <Button variant="soft" className="bg-ptRed-50 text-ptRed-600 hover:bg-red-100" onClick={() => setConfirming(true)}>
              {t('services.card.remove')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex items-stretch gap-2">
          <Button
            className="min-w-0 flex-1 px-3"
            icon={<Fa name="calendar-check" strokeWidth={2.2} className="text-base" />}
            aria-label={t('services.card.bookLabel', { name: s.owner.name, title: s.title })}
            onClick={() => onBook(s)}
          >
            {t('services.card.book')}
          </Button>
          <Button
            variant="soft"
            className="min-w-0 flex-1 px-3"
            icon={<Fa name="comment-dots" strokeWidth={2.2} className="text-base text-ptGreen-600" />}
            disabled={contact.isPending}
            aria-label={t('services.card.messageLabel', { name: s.owner.name, title: s.title })}
            onClick={message}
          >
            {t('services.card.message')}
          </Button>
          <IconLink tone="tile" to={paths.report('service', s.id)} label={t('services.card.report')} className="rounded-xl text-xl text-muted hover:text-ptRed-600">
            <Fa name="flag" strokeWidth={2.2} />
          </IconLink>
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
