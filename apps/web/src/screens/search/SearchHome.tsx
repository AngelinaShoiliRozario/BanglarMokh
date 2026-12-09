import { Clock, TrendingUp, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useTagSuggestions, useTrendingTags } from '@/lib/api/hooks/search';
import { paths } from '@/lib/paths';
import { clearRecentSearches, forgetSearch, recentSearches, rememberSearch } from '@/lib/recent-searches';
import { hashLabel } from '@/lib/tags';

interface SearchHomeProps {
  /** Search for one of the recent texts again. */
  onPick: (text: string) => void;
}

const HEADING = 'm-0 text-[15px] font-extrabold text-ink';
const CHIP = 'inline-flex min-h-11 items-center gap-1.5 rounded-full border-[1.5px] border-line-2 bg-white px-3.5 text-[15px] font-bold text-ink transition-colors hover:bg-slate-50';

/**
 * What the search page shows before anything is typed: the person's own recent searches (kept on this phone only), the tags that
 * different people used lately, and a few tags to try (the most used ones, then the starter tags). A tag is a link, so it works
 * without typing anything: that matters for people who do not have an English keyboard.
 */
export function SearchHome({ onPick }: SearchHomeProps) {
  const { t } = useTranslation();
  const [recent, setRecent] = useState(recentSearches);
  const trending = useTrendingTags();
  const suggested = useTagSuggestions('');

  const trendingItems = trending.data?.items ?? [];
  const inTrending = new Set(trendingItems.map((tag) => tag.name));
  const tryTags = (suggested.data?.items ?? []).filter((tag) => !inTrending.has(tag.name)).slice(0, 8);

  return (
    <div className="flex flex-col gap-6 px-4 pb-10 pt-4">
      <p className="m-0 text-[13px] leading-[19px] text-muted">{t('search.hint')}</p>

      {recent.length > 0 && (
        <section aria-labelledby="search-recent" className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <h2 id="search-recent" className={HEADING}>
              {t('search.home.recent')}
            </h2>
            <button
              type="button"
              onClick={() => {
                clearRecentSearches();
                setRecent([]);
              }}
              className="inline-flex h-11 items-center rounded-full px-3 text-[14px] font-bold text-ptGreen-700 hover:bg-ptGreen-50"
            >
              {t('search.home.clearAll')}
            </button>
          </div>
          <ul className="m-0 flex list-none flex-col p-0">
            {recent.map((text) => (
              <li key={text} className="flex items-center">
                <button type="button" onClick={() => onPick(text)} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl px-1 text-left text-[15px] text-ink active:bg-slate-100">
                  <Clock size={18} strokeWidth={2.2} className="flex-none text-muted-2" aria-hidden="true" />
                  <span className="truncate">{text}</span>
                </button>
                <button
                  type="button"
                  aria-label={t('search.home.forget', { text })}
                  onClick={() => setRecent(forgetSearch(text))}
                  className="flex h-11 w-11 flex-none items-center justify-center rounded-full text-muted-2 hover:bg-slate-100"
                >
                  <X size={18} strokeWidth={2.2} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <p className="m-0 text-[12px] leading-[17px] text-muted-2">{t('search.home.recentNote')}</p>
        </section>
      )}

      {trendingItems.length > 0 && (
        <section aria-labelledby="search-trending" className="flex flex-col gap-2">
          <h2 id="search-trending" className={`${HEADING} flex items-center gap-2`}>
            <TrendingUp size={18} strokeWidth={2.4} className="text-ptGreen-600" aria-hidden="true" />
            {t('search.home.trending')}
          </h2>
          <p className="m-0 text-[12px] leading-[17px] text-muted-2">{t('search.home.trendingNote')}</p>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {trendingItems.map((tag) => (
              <li key={tag.name}>
                <Link to={paths.tag(tag.name)} onClick={() => rememberSearch(`#${tag.name}`)} className={CHIP}>
                  <span>{hashLabel(tag)}</span>
                  <span className="text-[12px] font-semibold text-muted-2">{t('search.home.trendingPeople', { count: tag.people })}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tryTags.length > 0 && (
        <section aria-labelledby="search-try" className="flex flex-col gap-2">
          <h2 id="search-try" className={HEADING}>
            {t('search.home.tryTags')}
          </h2>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {tryTags.map((tag) => (
              <li key={tag.name}>
                <Link to={paths.tag(tag.name)} onClick={() => rememberSearch(`#${tag.name}`)} className={CHIP}>
                  {hashLabel(tag)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
