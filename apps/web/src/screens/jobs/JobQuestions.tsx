import type { Job, JobQuestion } from '@banglarmokh/contracts';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ROUND_FIELD } from '@/components/market/Field';
import { Button } from '@/components/ui/Button';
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
    <div id={id} className="flex flex-col gap-2.5 rounded-2xl bg-field p-3">
      <h3 className="m-0 text-[13px] font-extrabold text-muted">{t('jobs.qa.title')}</h3>

      {questions.isPending && <Spinner size={20} className="mx-auto" />}
      {questions.isError && <ErrorState error={questions.error} onRetry={() => void questions.refetch()} className="py-3" />}
      {questions.data && questions.data.items.length === 0 && <p className="m-0 text-[13px] leading-[19px] text-muted-2">{t('jobs.qa.empty')}</p>}

      {questions.data && questions.data.items.length > 0 && (
        <ul className="m-0 flex list-none flex-col p-0">
          {questions.data.items.map((q) => (
            <li key={q.id} className="flex flex-col gap-1 border-b border-line py-2.5 first:pt-0 last:border-b-0 last:pb-0">
              <p className="m-0 text-sm font-bold leading-snug text-ink">
                <span aria-hidden="true" className="font-extrabold text-muted-2">
                  Q:{' '}
                </span>
                {q.text}
              </p>
              <p className="m-0 text-xs text-muted-2">{t('jobs.qa.askedBy', { name: q.author.name })}</p>
              {q.answer ? (
                <p className="m-0 mt-0.5 border-l-[3px] border-ptGreen-600 pl-2.5 text-sm font-semibold leading-snug text-ptGreen-600">
                  <span className="sr-only-label">{t('jobs.qa.answerFrom', { company: job.company.name })}: </span>
                  {q.answer}
                </p>
              ) : owner ? (
                <AnswerForm jobId={job.id} question={q} />
              ) : (
                <p className="m-0 text-[13px] text-muted-2">{t('jobs.qa.waiting')}</p>
              )}
              {q.author.id === meId && (
                <button
                  type="button"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(q.id, { onError: (e) => toast.error(errorText(e)) })}
                  className="inline-flex h-9 w-fit items-center text-[13px] font-bold text-muted-2 underline hover:text-ptRed-600 disabled:opacity-50"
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
    <form onSubmit={submit} className="flex gap-2 pt-1.5">
      <label htmlFor={inputId} className="sr-only-label">
        {t('jobs.qa.label')}
      </label>
      <input id={inputId} value={text} onChange={(e) => setText(e.target.value)} maxLength={300} autoComplete="off" placeholder={t('jobs.qa.placeholder')} className={ROUND_FIELD} />
      <Button type="submit" variant="primary" size="pill" className="h-11 px-4 text-sm" disabled={!ready} loading={ask.isPending}>
        {t('jobs.qa.ask')}
      </Button>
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
    <form onSubmit={submit} className="flex gap-2 pt-1.5">
      <label htmlFor={inputId} className="sr-only-label">
        {t('company.jobs.answerLabel')}
      </label>
      <input id={inputId} value={text} onChange={(e) => setText(e.target.value)} maxLength={300} autoComplete="off" placeholder={t('company.jobs.answerPlaceholder')} className={ROUND_FIELD} />
      <Button type="submit" variant="primary" size="pill" className="h-11 px-4 text-sm" disabled={!ready} loading={answer.isPending}>
        {t('company.jobs.answerSend')}
      </Button>
    </form>
  );
}
