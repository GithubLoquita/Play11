import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { api } from '../lib/api.ts';
import type { MatchCardData } from '../lib/types.ts';
import { EmptyState, LoadingRows, MatchCard, SectionHeading } from '../components/MatchComponents.tsx';

interface MatchesPageProps {
  defaultStatus?: 'ALL' | 'LIVE' | 'UPCOMING' | 'COMPLETED';
  navigate: (path: string) => void;
}

const STATUS_TABS = [
  { id: 'ALL', label: 'All' },
  { id: 'LIVE', label: 'Live' },
  { id: 'UPCOMING', label: 'Upcoming' },
  { id: 'COMPLETED', label: 'Results' },
] as const;

const FORMAT_FILTERS = ['ALL', 'T20', 'T10', 'ODI', 'TENNIS_8', 'TENNIS_10'];

export const MatchesPage: React.FC<MatchesPageProps> = ({ defaultStatus = 'ALL', navigate }) => {
  const [status, setStatus] = useState<string>(defaultStatus);
  const [format, setFormat] = useState<string>('ALL');
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<MatchCardData[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setStatus(defaultStatus);
  }, [defaultStatus]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getMatches({ status, format, q: query.trim() || undefined })
      .then((res) => {
        if (active) setMatches(res.matches);
      })
      .catch((err) => console.error('Matches fetch failed:', err))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [status, format, query]);

  return (
    <div className="mx-auto max-w-[1240px] px-4 md:px-6 py-6 space-y-6">
      <SectionHeading
        title={
          status === 'LIVE'
            ? 'Live Matches'
            : status === 'COMPLETED'
              ? 'Match Results'
              : status === 'UPCOMING'
                ? 'Upcoming Fixtures'
                : 'Matches'
        }
        subtitle="Real-time club, district, leather-ball, and tennis-ball fixtures"
        actionLabel="Create or score match"
        onAction={() => navigate('/scorer')}
      />

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 rounded-md bg-slate-200/70 self-start">
          {STATUS_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setStatus(t.id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                status === t.id ? 'bg-white text-[#0B192C]' : 'text-slate-600 hover:text-[#0B192C]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value)}
            aria-label="Filter by format"
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0B192C] focus:outline-none focus:ring-2 focus:ring-[#15803D]"
          >
            {FORMAT_FILTERS.map((f) => (
              <option key={f} value={f}>
                {f === 'ALL' ? 'All formats' : f.replace('_', ' ')}
              </option>
            ))}
          </select>
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search team or match..."
              className="rounded-md border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-[#0B192C] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#15803D] w-56"
            />
          </div>
        </div>
      </div>

      {loading ? (
        <LoadingRows count={4} />
      ) : matches.length === 0 ? (
        <EmptyState
          title="No matching fixtures"
          description="Try switching the status tab or create a new match in the Scorer workspace."
          actionLabel="Open Scorer"
          onAction={() => navigate('/scorer')}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {matches.map((m) => (
            <MatchCard key={m.id} match={m} onSelect={(id) => navigate(`/matches/${id}`)} />
          ))}
        </div>
      )}
    </div>
  );
};
