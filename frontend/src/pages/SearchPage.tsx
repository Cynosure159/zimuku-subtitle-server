import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Loader2, X, Film, Tv } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SearchResult } from '../api';
import SearchResultRow from '../components/SearchResultRow';
import DownloadModal, { type DownloadTargetFile } from '../components/DownloadModal';
import { useSubtitleSearchQuery } from '../hooks/queries';
import { filterSearchResults, getSearchFilterLabel } from '../selectors/search';

interface SearchFilterOption {
  icon: string;
  label: string;
}

function buildSearchFilters(t: ReturnType<typeof useTranslation>['t']): SearchFilterOption[] {
  return [
    { icon: 'language', label: t('searchFilter.all') },
    { icon: 'translate', label: t('searchFilter.simplified') },
    { icon: 'history_edu', label: t('searchFilter.traditional') },
    { icon: 'abc', label: t('searchFilter.english') },
    { icon: 'layers', label: t('searchFilter.bilingual') },
  ];
}

export default function SearchPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') ?? '';
  const initialFileId = searchParams.get('fileId');
  const initialTargetFile: DownloadTargetFile | null = initialFileId
    ? {
        id: Number(initialFileId),
        type: searchParams.get('type') === 'tv' ? 'tv' : 'movie',
        title: searchParams.get('title') || initialQuery,
        filename: searchParams.get('filename') || initialQuery,
        season: searchParams.get('season') ? Number(searchParams.get('season')) : undefined,
        episode: searchParams.get('episode') ? Number(searchParams.get('episode')) : undefined,
      }
    : null;
  const [activeFilter, setActiveFilter] = useState(t('searchFilter.all'));
  const filters = buildSearchFilters(t);

  const [query, setQuery] = useState(() => initialQuery);
  const [submittedQuery, setSubmittedQuery] = useState(() => initialQuery);
  const [targetFile, setTargetFile] = useState<DownloadTargetFile | null>(() => initialTargetFile);
  const [selectedSubtitle, setSelectedSubtitle] = useState<SearchResult | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const searchQuery = useSubtitleSearchQuery(submittedQuery, {
    enabled: submittedQuery.trim().length > 0,
  });
  const results = searchQuery.data ?? [];
  const loading = searchQuery.isFetching;
  const error = searchQuery.error?.message || '';

  useEffect(() => {
    // URL 参数只作为一次性入口参数消费，避免后续输入过程被地址栏状态反向覆盖。
    if (initialQuery || initialFileId) {
      setSearchParams(new URLSearchParams(), { replace: true });
    }
  }, [initialQuery, initialFileId, setSearchParams]);

  const handleSearch = (): void => {
    if (!query.trim()) return;
    setSubmittedQuery(query.trim());
  };

  const handleDownload = (item: SearchResult): void => {
    setSelectedSubtitle(item);
    setModalOpen(true);
  };

  const handleModalClose = (): void => {
    setModalOpen(false);
    setSelectedSubtitle(null);
  };

  const allFilterLabel = t('searchFilter.all');
  const translateFilterLabel = (key: string, options?: object) =>
    String(t(key, options as { readonly [key: string]: unknown } | undefined));
  const filterLabel = getSearchFilterLabel(activeFilter, translateFilterLabel);
  const filteredResults = filterSearchResults(results, activeFilter, allFilterLabel, filterLabel);

  return (
    <div className="flex flex-col w-full h-full max-w-[1800px] overflow-y-auto custom-scrollbar px-4 pb-12">
      <div className="sticky top-0 z-30 pt-8 pb-6 bg-background/80 backdrop-blur-xl -mx-4 px-4">
        <div className="max-w-5xl w-full mx-auto">
          <div className="text-center mb-8">
            <h2 className="font-headline text-3xl font-extrabold tracking-tight text-on-surface">
              {t('page.search.title')}
            </h2>
          </div>

          {targetFile && (
            <div className="mx-auto max-w-3xl w-full mb-4 flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-primary/10 border border-primary/20 text-sm">
              <div className="flex items-center gap-2.5 min-w-0">
                {targetFile.type === 'tv' ? (
                  <Tv className="w-4 h-4 text-primary shrink-0" />
                ) : (
                  <Film className="w-4 h-4 text-primary shrink-0" />
                )}
                <span className="text-on-surface font-medium truncate">
                  {targetFile.title}
                  {targetFile.season != null && targetFile.episode != null
                    ? ` · S${String(targetFile.season).padStart(2, '0')}E${String(targetFile.episode).padStart(2, '0')}`
                    : ''}
                </span>
                <span className="text-xs text-on-surface-variant truncate hidden sm:inline">
                  ({targetFile.filename})
                </span>
              </div>
              <button
                onClick={() => setTargetFile(null)}
                className="p-1 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors shrink-0"
                title={t('page.search.unlinkTarget')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="relative group mx-auto max-w-3xl w-full">
            <div className="absolute -inset-1 bg-gradient-to-r from-primary/20 to-tertiary/20 rounded-2xl blur-xl opacity-0 group-focus-within:opacity-100 transition duration-500" />
            <div className="relative flex items-center bg-surface-container-low border border-outline-variant/10 rounded-2xl p-2 shadow-2xl backdrop-blur-3xl focus-within:ring-2 focus-within:ring-primary/40 focus-within:border-primary/20 transition-all">
              <span className="material-symbols-outlined ml-4 text-on-surface-variant text-2xl">search</span>
              <input
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleSearch()}
                placeholder={t('page.search.placeholder')}
                className="w-full bg-transparent border-none focus:ring-0 text-lg font-body text-on-surface placeholder:text-outline/50 px-4 py-4 outline-none"
              />
              <button
                onClick={handleSearch}
                disabled={loading}
                className="bg-gradient-to-br from-primary to-primary-container text-on-primary px-8 py-3 rounded-xl font-headline font-bold text-sm shadow-lg hover:shadow-primary/20 transition-all hover:scale-[1.02] active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 whitespace-nowrap"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {t('page.search.button')}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap justify-center items-center gap-2 mt-6">
            {filters.map(filter => {
              const isActive = activeFilter === filter.label;
              return (
                <button
                  key={filter.label}
                  onClick={() => setActiveFilter(filter.label)}
                  className={`flex items-center gap-2 px-4 py-1.5 rounded-full font-label font-medium text-xs transition-all ${
                    isActive
                      ? 'bg-primary-container text-on-primary-container shadow-sm'
                      : 'bg-surface-container-highest border border-outline-variant/15 text-on-surface-variant hover:text-primary hover:bg-surface-bright'
                  }`}
                >
                  <span className="material-symbols-outlined text-xs">{filter.icon}</span>
                  <span>{filter.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <section className="max-w-5xl mx-auto w-full mt-10">
        {(results.length > 0 || error) && (
          <div className="flex items-baseline justify-between mb-8 px-4">
            <h3 className="font-headline text-xl font-bold text-indigo-100 flex items-center gap-2">
              Results
              {results.length > 0 && (
                <span className="text-sm font-medium text-outline/60 ml-2">
                  Found {filteredResults.length} matches
                </span>
              )}
            </h3>
          </div>
        )}

        {error && (
          <div className="text-error text-center py-4 bg-error-container/20 border border-error/20 rounded-xl mb-6">
            {error}
          </div>
        )}

        <div className="flex flex-col gap-4">
          {filteredResults.map(item => (
            <SearchResultRow key={item.link} item={item} onDownload={handleDownload} />
          ))}
          {results.length > 0 && filteredResults.length === 0 && (
            <div className="text-on-surface-variant text-sm py-12 text-center bg-surface-container rounded-2xl border border-outline-variant/10">
              {t('page.search.noResults')}
            </div>
          )}
        </div>
      </section>

      <DownloadModal
        isOpen={modalOpen}
        onClose={handleModalClose}
        subtitle={selectedSubtitle}
        targetFile={targetFile}
      />
    </div>
  );
}
