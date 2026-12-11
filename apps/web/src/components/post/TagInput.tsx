import type { TagInfo } from '@banglarmokh/contracts';
import { X } from 'lucide-react';
import { useId, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { InlineError } from '@/components/ui/States';
import { useTagSuggestions } from '@/lib/api/hooks/search';
import { cn } from '@/lib/cn';
import { hashLabel, maxTags, normalizeTag, readTypedTag, type TagReason } from '@/lib/tags';
import { useDebounced } from '@/lib/use-debounced';

interface TagInputProps {
  /** The tags of the box (the person can remove these). */
  chosen: readonly TagInfo[];
  onChange: (next: TagInfo[]) => void;
  /** Tags written inside the text (#room) that are not in the box. They count, but only changing the text removes them. */
  fromText: readonly TagInfo[];
  /** A question for help needs at least one tag, so helpers can find it. */
  required: boolean;
  disabled?: boolean;
}

/** A word ends at a space, a comma, a "#" or a Bangla full stop, so "room job" and "#room #job" both give two tags. */
const SEPARATORS = /[\s,;#،।]+/u;
const ENDS_WITH_SEPARATOR = /[\s,;#،।]$/u;
/** Letters, vowel signs, digits and "_": the only characters that can start a tag (the server answers nothing for anything else). */
const TAG_START = /^[\p{L}\p{M}\p{N}_]*$/u;

/**
 * The Tags box of a post. There are two ways to add a tag: type a word (and press Enter, a space or a comma), or tap a suggestion; the
 * tap way needs no English keyboard. Suggestions show the most used tags first, then the starter tags (#nif, #aima, #room...).
 * The same rule as the server decides what a tag is (contracts/tags.ts); the server checks again.
 */
export function TagInput({ chosen, onChange, fromText, required, disabled = false }: TagInputProps) {
  const { t } = useTranslation();
  const id = useId();
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<TagReason | null>(null);

  const all = [...chosen, ...fromText];
  const taken = new Set(all.map((tag) => tag.name));
  const full = taken.size >= maxTags;

  const word = normalizeTag(draft);
  const wanted = useDebounced(word, 200);
  const askable = TAG_START.test(wanted) && !full && !disabled;
  const suggestions = useTagSuggestions(wanted, askable);
  const offers = (askable ? (suggestions.data?.items ?? []) : []).filter((s) => !taken.has(s.name)).slice(0, 8);

  /**
   * Adds the words one after the other. It stops at the first word that is not usable and gives back that word and the words after it,
   * so they stay in the box and can be fixed (nothing the person wrote is lost).
   */
  const addWords = (words: readonly string[]): string => {
    const names = new Set(taken);
    const next = [...chosen];
    let rest: string[] = [];
    let why: TagReason | null = null;
    for (const [index, raw] of words.entries()) {
      const found = readTypedTag(raw, names);
      if (!found.ok) {
        rest = words.slice(index);
        why = found.reason;
        break;
      }
      names.add(found.tag.name);
      next.push(found.tag);
    }
    if (next.length !== chosen.length) onChange(next);
    setProblem(why);
    return rest.join(' ');
  };

  /** `pasted`: a pasted text is finished, so its last word is added too (a typed last word waits for a space, a comma or Enter). */
  const onType = (value: string, pasted: boolean) => {
    const words = value.split(SEPARATORS).filter(Boolean);
    if (words.length === 0) {
      setDraft('');
      setProblem(null);
      return;
    }
    const typing = pasted || ENDS_WITH_SEPARATOR.test(value) ? null : (words.pop() ?? null);
    const rest = addWords(words);
    setDraft([rest, typing].filter(Boolean).join(' '));
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault(); // Enter must add the tag, not send the post
    const words = draft.split(SEPARATORS).filter(Boolean);
    if (words.length > 0) setDraft(addWords(words));
  };

  const pick = (label: string) => {
    addWords([label]);
    setDraft('');
  };

  const remove = (name: string) => {
    setProblem(null);
    onChange(chosen.filter((tag) => tag.name !== name));
  };

  const hintId = `${id}-hint`;
  const problemId = `${id}-problem`;

  return (
    <section className="flex flex-none flex-col gap-2.5" aria-labelledby={`${id}-title`}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 id={`${id}-title`} className="m-0 text-[13px] font-bold text-muted">
          {required ? t('post.tags.titleRequired') : t('post.tags.titleOptional')}
        </h2>
        <span aria-hidden="true" className="text-[12px] text-muted-2">
          {t('post.tags.count', { count: taken.size, max: maxTags })}
        </span>
      </div>

      {all.length > 0 && (
        <ul aria-label={t('post.tags.chosenLabel')} className="m-0 flex list-none flex-wrap gap-2 p-0">
          {chosen.map((tag) => (
            <li key={tag.name} className="inline-flex h-10 items-center rounded-full bg-brand-tint pl-3.5 pr-1 text-[15px] font-semibold text-ptGreen-700">
              <span>{hashLabel(tag)}</span>
              <button
                type="button"
                aria-label={t('post.tags.remove', { tag: tag.label })}
                disabled={disabled}
                onClick={() => remove(tag.name)}
                className="-my-0.5 ml-0.5 flex h-11 w-11 flex-none items-center justify-center rounded-full text-ptGreen-700 disabled:opacity-50"
              >
                <X size={16} strokeWidth={2.6} aria-hidden="true" />
              </button>
            </li>
          ))}
          {fromText.map((tag) => (
            <li key={tag.name} title={t('post.tags.fromText')} aria-label={t('post.tags.fromTextLabel', { tag: tag.label })} className="inline-flex h-10 items-center rounded-full bg-slate-100 px-3.5 text-[15px] font-semibold text-ink">
              {hashLabel(tag)}
            </li>
          ))}
        </ul>
      )}

      <div className="relative">
        <span aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[15px] font-bold text-muted-2">
          #
        </span>
        <label htmlFor={id} className="sr-only-label">
          {t('post.tags.label')}
        </label>
        <input
          id={id}
          value={draft}
          maxLength={100}
          disabled={disabled || full}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="done"
          placeholder={full ? t('post.tags.full', { max: maxTags }) : t('post.tags.placeholder')}
          aria-describedby={problem ? `${hintId} ${problemId}` : hintId}
          aria-invalid={problem ? true : undefined}
          onChange={(e) => onType(e.target.value, (e.nativeEvent as InputEvent).inputType === 'insertFromPaste')}
          onKeyDown={onKey}
          className={cn(
            'h-11 w-full rounded-full bg-slate-100 pl-8 pr-4 text-[16px] text-ink placeholder:text-slate-500 focus:outline-hidden focus:ring-2 focus:ring-ptGreen-600/40 disabled:opacity-60',
            problem && 'ring-2 ring-ptRed-600/40',
          )}
        />
      </div>

      {problem && <InlineError id={problemId}>{t(`post.tags.problem.${problem}`, { max: maxTags })}</InlineError>}
      <p id={hintId} className="m-0 text-[13px] leading-[18px] text-muted">
        {t('post.tags.hint')}
      </p>

      {offers.length > 0 && (
        <ul aria-label={t('post.tags.suggested')} className="m-0 flex list-none flex-wrap gap-2 p-0">
          {offers.map((s) => (
            <li key={s.name}>
              <button
                type="button"
                disabled={disabled}
                aria-label={s.posts > 0 ? t('post.tags.suggestionCount', { tag: s.label, count: s.posts }) : `#${s.label}`}
                onClick={() => pick(s.label)}
                className="inline-flex h-10 items-center gap-1.5 rounded-full border-[1.5px] border-line-2 bg-white px-3.5 text-sm font-bold text-ink transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                <span aria-hidden="true">#{s.label}</span>
                {s.posts > 0 && (
                  <span aria-hidden="true" className="text-[12px] font-semibold text-muted-2">
                    {s.posts}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
