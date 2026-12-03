import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Fa } from '@/components/ui/Fa';
import { toast } from '@/components/ui/Toast';
import { useSendMessage } from '@/lib/api/hooks/chats';
import { useCv } from '@/lib/api/hooks/jobs';
import { errorText } from '@/lib/error-text';
import { cvMessageText } from '@/lib/marketplace';
import { paths } from '@/lib/paths';

/**
 * The yellow warning at the top of a chat that started from a job, a service or a booking.
 * These chats are the only chats between people who are not friends, so scammers will try them first.
 */
export function MarketBanner({ chatId }: { chatId: string }) {
  const { t } = useTranslation();
  return (
    <div role="note" className="flex flex-none items-start gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold leading-snug text-amber-900">
      <Fa name="triangle-exclamation" className="mt-0.5 flex-none text-amber-600" />
      <p className="m-0 min-w-0 flex-1">
        {t('chats.market.banner')}{' '}
        <Link to={paths.report('chat', chatId)} className="whitespace-nowrap font-bold underline">
          {t('chats.market.reportChat')}
        </Link>
      </p>
    </div>
  );
}

/**
 * "📄 Send My Portuguese CV" (a quick button of the design, above the message box).
 * It never sends anything by itself: a pop-up first says who will get the CV and what is in it.
 */
export function CvChip({ chatId, name }: { chatId: string; name: string }) {
  const { t } = useTranslation();
  const cv = useCv();
  const send = useSendMessage(chatId);
  const [ask, setAsk] = useState(false);
  const saved = cv.data?.cv ?? null;
  const chip = 'shrink-0 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-ptGreen-700 transition hover:bg-emerald-50';

  // Nothing to show until we know whether the person has a CV.
  if (!cv.data) return null;

  return (
    <div className="no-scrollbar flex flex-none gap-2 overflow-x-auto border-t border-slate-200 bg-slate-50 px-3 py-1.5">
      {saved ? (
        <button type="button" onClick={() => setAsk(true)} className={chip}>
          <span aria-hidden="true">📄 </span>
          {t('chats.market.cvChip')}
        </button>
      ) : (
        <Link to={paths.cv} className={chip}>
          <span aria-hidden="true">📄 </span>
          {t('chats.market.cvBuild')}
        </Link>
      )}

      <ConfirmSheet
        open={ask && saved !== null}
        onClose={() => setAsk(false)}
        title={t('chats.market.cvTitle')}
        body={t('chats.market.cvBody', { name })}
        confirm={t('chats.market.cvSend')}
        busy={send.isPending}
        onConfirm={() => {
          if (!saved) return;
          send.mutate(
            { type: 'text', text: cvMessageText(saved) },
            {
              onSuccess: () => {
                setAsk(false);
                toast.show(t('chats.market.cvSent'));
              },
              onError: (e) => {
                setAsk(false);
                toast.error(errorText(e));
              },
            },
          );
        }}
      />
    </div>
  );
}
