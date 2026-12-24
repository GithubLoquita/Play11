import React from 'react';
import { ChevronRight } from 'lucide-react';
import type { MatchCardData } from '../lib/types.ts';

export const TeamCrest: React.FC<{ shortName: string; color?: string; size?: 'sm' | 'md' | 'lg' }> = ({
  shortName,
  color = '#0B192C',
  size = 'md',
}) => {
  const dims =
    size === 'sm' ? 'h-7 w-7 text-[10px]' : size === 'lg' ? 'h-12 w-12 text-sm' : 'h-9 w-9 text-xs';
  return (
    <div
      className={`${dims} shrink-0 rounded-md flex items-center justify-center font-display font-bold tracking-wider text-white`}
      style={{ backgroundColor: color }}
      aria-hidden="true"
    >
      {shortName.slice(0, 3).toUpperCase()}
    </div>
  );
};

export const BallOutcomeChip: React.FC<{ label: string; isWicket?: boolean; isFour?: boolean; isSix?: boolean }> = ({
  label,
  isWicket,
  isFour,
  isSix,
}) => {
  let cls = 'bg-slate-100 text-[#0B192C] border border-slate-200';
  if (isWicket) cls = 'bg-[#C2410C] text-white border border-[#9A3412]';
  else if (isSix) cls = 'bg-[#15803D] text-white border border-[#14532D]';
  else if (isFour) cls = 'bg-[#0B192C] text-white border border-[#0B192C]';
  else if (label === '0') cls = 'bg-white text-slate-400 border border-slate-200';

  return (
    <span
      className={`inline-flex h-7 min-w-7 px-1.5 items-center justify-center rounded font-mono text-[11px] font-semibold tabular-nums ${cls}`}
    >
      {label}
    </span>
  );
};

export const MatchCard: React.FC<{
  match: MatchCardData;
  onSelect: (id: string) => void;
  compact?: boolean;
}> = ({ match, onSelect, compact = false }) => {
  const innA = match.inningsSummary.find((i) => i.battingTeamId === match.teamA?.id);
  const innB = match.inningsSummary.find((i) => i.battingTeamId === match.teamB?.id);

  const statusLabel =
    match.status === 'LIVE'
      ? 'Live'
      : match.status === 'COMPLETED'
        ? 'Result'
        : 'Upcoming';

  const statusColor =
    match.status === 'LIVE'
      ? 'text-[#C2410C]'
      : match.status === 'COMPLETED'
        ? 'text-[#15803D]'
        : 'text-slate-500';

  return (
    <button
      type="button"
      onClick={() => onSelect(match.id)}
      className={`group w-full text-left bg-white border border-slate-200 rounded-md transition-colors hover:border-[#0B192C]/40 cursor-pointer flex flex-col justify-between ${
        compact ? 'p-3.5 min-w-[268px]' : 'p-4'
      }`}
    >
      {/* Unboxed quiet 1-line metadata kicker */}
      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
        <span className="truncate">
          <span className={`font-semibold ${statusColor}`}>{statusLabel}</span>
          <span className="mx-1.5" aria-hidden="true">·</span>
          <span>{match.format.replace('_', ' ')}</span>
          {match.ground?.city && (
            <>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{match.ground.city}</span>
            </>
          )}
        </span>
        {match.stage !== 'FRIENDLY' && (
          <span className="shrink-0 text-slate-400 font-medium capitalize">
            {match.stage.replace('_', ' ').toLowerCase()}
          </span>
        )}
      </div>

      {/* Team score rows */}
      <div className="mt-3 space-y-2">
        {[
          { team: match.teamA, inn: innA },
          { team: match.teamB, inn: innB },
        ].map((row, idx) => (
          <div key={idx} className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <TeamCrest
                shortName={row.team?.shortName ?? 'TM'}
                color={row.team?.accentColor}
                size="sm"
              />
              <span className="text-sm font-semibold text-[#0B192C] truncate">
                {row.team?.name ?? 'TBD'}
              </span>
            </div>
            <div className="text-right shrink-0 font-mono tabular-nums">
              {row.inn ? (
                <div className="flex items-baseline gap-1.5">
                  <span className="text-sm font-bold text-[#0B192C]">
                    {row.inn.totalRuns}/{row.inn.wickets}
                  </span>
                  <span className="text-[11px] text-slate-500">({row.inn.oversLabel})</span>
                </div>
              ) : (
                <span className="text-xs text-slate-400">—</span>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Footer summary */}
      <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
        <span className="truncate font-medium text-slate-600">
          {match.resultSummary
            ? match.resultSummary
            : match.status === 'LIVE'
              ? match.inningsSummary[1]?.targetRuns
                ? `Target ${match.inningsSummary[1].targetRuns}`
                : `${match.oversLimit} overs match in progress`
              : new Date(match.scheduledAt).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
        </span>
        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-[#0B192C] transition-colors" />
      </div>
    </button>
  );
};

export const SectionHeading: React.FC<{
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, subtitle, actionLabel, onAction }) => (
  <div className="flex items-end justify-between gap-4 border-b border-slate-200 pb-3">
    <div>
      <h2 className="font-display text-2xl font-bold tracking-tight text-[#0B192C]">{title}</h2>
      {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
    </div>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="text-xs font-semibold text-[#15803D] hover:text-[#14532D] whitespace-nowrap shrink-0 cursor-pointer"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="rounded-md border border-slate-200 bg-white p-8 text-center">
    <h3 className="text-base font-semibold text-[#0B192C]">{title}</h3>
    <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">{description}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-4 rounded-md bg-[#0B192C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#112240] cursor-pointer"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const LoadingRows: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="space-y-3">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="h-20 rounded-md border border-slate-200 bg-white animate-pulse" />
    ))}
  </div>
);
