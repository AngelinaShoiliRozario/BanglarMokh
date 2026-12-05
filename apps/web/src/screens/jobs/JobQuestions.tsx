import type { Job, JobQuestion } from '@banglarmokh/contracts';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ROUND_FIELD } from '@/components/market/Field';
import { ErrorState, Spinner } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { useAnswerQuestion, useAskQuestion, useJobQuestions, useRemoveQuestion } from '@/lib/api/hooks/jobs';
import { errorText } from '@/lib/error-text';
import { useSession } from '@/lib/session';

interface JobQuestionsProps {
  job: Job;
  /** Id of the element that shows or hides this panel (for screen readers). */
  id: string;
  /** The company that owns the job answers the questions. Everybody else can ask. */
  owner?: boolean;
}

/**
 * Public questions and answers under a job. Anyone can read them, so people can see for themselves
 * whether the company is honest ("Do I have to pay money?"). The company can answer but never delete a question.
 */
export function JobQuestions({ job, id, owner = false }: JobQuestionsProps) {
  const { t } = useTranslation();
  const meId = useSession((s) => s.me?.id);
  const questions = useJobQuestions(job.id, true);
  const remove = useRemoveQuestion(job.id);
  const canAsk = !owner && job.status === 'active';

  return (
    <div id={id} className="space-y-2 rounded-2xl border border-slate-200/70 bg-slate-50 p-3">
      <h4 className="text-[10px] font-extrabold uppercase text-slate-500">{t('jobs.qa.title')}</h4>

      {questions.isPending && <Spinner size={18} className="mx-auto" />}
      {questions.isError && <ErrorState error={questions.error} onRetry={() => void questions.refetch()} className="py-3" />}
      {questions.data && questions.data.items.length === 0 && <p className="text-[11px] text-slate-500">{t('jobs.qa.empty')}</p>}

      {questions.data && questions.data.items.length > 0 && (
        <ul className="list-none space-y-2 p-0">
          {questions.data.items.map((q) => (
            <li key={q.id} className="space-y-1 border-b border-slate-200 pb-1.5 text-xs last:border-b-0 last:pb-0">
              <p className="font-semibold text-slate-800">
                <span aria-hidden="true" className="font-extrabold text-slate-500">
                  Q:{' '}
                </span>
                {q.text}
              </p>
              <p className="text-[10px] text-slate-500">{t('jobs.qa.askedBy', { name: q.author.name })}</p>
              {q.answer ? (
                <p className="border-l-2 border-ptGreen-600 pl-2 font-medium text-ptGreen-700">
                  <span className="sr-only-label">{t('jobs.qa.answerFrom', { company: job.company.name })}: </span>
                  {q.answer}
                </p>
              ) : owner ? (
                <AnswerForm jobId={job.id} question={q} />
              ) : (
                <p className="text-[11px] text-slate-500">{t('jobs.qa.waiting')}</p>
              )}
              {q.author.id === meId && (
                <button
                  type="button"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(q.id, { onError: (e) => toast.error(errorText(e)) })}
                  className="text-[11px] font-semibold text-slate-500 underline hover:text-ptRed-600 disabled:opacity-50"
                >
                  {t('jobs.qa.remove')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {canAsk && <AskForm jobId={job.id} />}
    </div>
  );
}

function AskForm({ jobId }: { jobId: string }) {
  const { t } = useTranslation();
  const inputId = useId();
  const ask = useAskQuestion(jobId);
  const [text, setText] = useState('');
  const ready = text.trim().length >= 3;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready || ask.isPending) return;
    ask.mutate(text.trim(), { onSuccess: () => setText(''), onError: (err) => toast.error(errorText(err)) });
  };

  return (
    <form onSubmit={submit} className="flex gap-2 pt-1">
      <label htmlFor={inputId} className="sr-only-label">
        {t('jobs.qa.label')}
      </label>
      <input id={inputId} value={text} onChange={(e) => setText(e.target.value)} maxLength={300} autoComplete="off" placeholder={t('jobs.qa.placeholder')} className={ROUND_FIELD} />
      <button type="submit" disabled={!ready || ask.isPending} className="rounded-full bg-slate-900 px-3 py-1.5 text-xs font-bold text-white transition disabled:opacity-40">
        {t('jobs.qa.ask')}
      </button>
    </form>
  );
}

/** The company writes one answer per question. The server refuses a second answer. */
function AnswerForm({ jobId, question }: { jobId: string; question: JobQuestion }) {
  const { t } = useTranslation();
  const inputId = useId();
  const answer = useAnswerQuestion(jobId);
  const [text, setText] = useState('');
  const ready = text.trim().length >= 1;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready || answer.isPending) return;
    answer.mutate({ questionId: question.id, text: text.trim() }, { onError: (err) => toast.error(errorText(err)) });
  };

  return (
    <form onSubmit={submit} className="flex gap-2 pt-1">
      <label htmlFor={inputId} className="sr-only-label">
        {t('company.jobs.answerLabel')}
      </label>
      <input id={inputId} value={text} onChange={(e) => setText(e.target.value)} maxLength={300} autoComplete="off" placeholder={t('company.jobs.answerPlaceholder')} className={ROUND_FIELD} />
      <button type="submit" disabled={!ready || answer.isPending} className="rounded-full bg-ptGreen-600 px-3 py-1.5 text-xs font-bold text-white transition disabled:opacity-40">
        {t('company.jobs.answerSend')}
      </button>
    </form>
  );
}
