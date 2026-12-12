import React from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarRange,
  Clock,
  Globe2,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import type { DisasterComparisonPayload } from '../types/orbital';

interface ComparisonWindowProps {
  data: DisasterComparisonPayload | null;
  loading: boolean;
  error: string | null;
  scope: 'regional' | 'global';
  onScopeChange: (scope: 'regional' | 'global') => void;
  onRefresh: () => void;
  onFlyToEvent: (lat: number, lng: number) => void;
}

export const ComparisonWindow: React.FC<ComparisonWindowProps> = ({
  data,
  loading,
  error,
  scope,
  onScopeChange,
  onRefresh,
  onFlyToEvent,
}) => {
  const activeMostRecent =
    scope === 'regional'
      ? data?.mostRecentRegional || data?.mostRecentGlobal
      : data?.mostRecentGlobal;

  const maxCount = data
    ? Math.max(
        1,
        ...data.categories.map((c) => Math.max(c.last6MonthsCount, c.lastYearCount))
      )
    : 1;

  return (
    <div className="space-y-4" data-testid="disaster-comparison-window">
      {/* Header & Scope Controls */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-bold tracking-wide text-orbital-text flex items-center gap-2">
            <CalendarRange className="h-4 w-4 text-orbital-accent" />
            <span>6-Month vs Last Year Disaster Comparison</span>
          </h2>
          <p className="mt-0.5 text-xs text-orbital-muted">
            Compares hazard frequency &amp; meteorological extremes from the last 6 months against the prior year, and pinpoints the most recent disaster.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Refresh comparison data"
          className="flex items-center gap-1.5 rounded-lg border border-orbital-border bg-orbital-surface px-2.5 py-1.5 text-xs font-medium text-orbital-text hover:border-orbital-accent/60 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Sync</span>
        </button>
      </div>

      {/* Scope Toggle */}
      <div className="flex items-center justify-between gap-2 rounded-lg border border-orbital-border bg-orbital-surface/60 p-1">
        <button
          type="button"
          onClick={() => onScopeChange('regional')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
            scope === 'regional'
              ? 'bg-orbital-accent text-[#050911] font-semibold'
              : 'text-orbital-muted hover:text-orbital-text'
          }`}
        >
          <MapPin className="h-3.5 w-3.5" />
          <span>Regional (800 km)</span>
        </button>
        <button
          type="button"
          onClick={() => onScopeChange('global')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
            scope === 'global'
              ? 'bg-orbital-accent text-[#050911] font-semibold'
              : 'text-orbital-muted hover:text-orbital-text'
          }`}
        >
          <Globe2 className="h-3.5 w-3.5" />
          <span>Global Feed</span>
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-orbital-fire/50 bg-orbital-fire/10 p-3 text-xs text-[#FF9E85]">
          {error}
        </div>
      )}

      {loading && !data && (
        <div className="space-y-2.5">
          <div className="h-24 animate-pulse rounded-xl border border-orbital-border bg-orbital-surface/60" />
          <div className="h-44 animate-pulse rounded-xl border border-orbital-border bg-orbital-surface/60" />
        </div>
      )}

      {data && (
        <>
          {/* MOST RECENT DISASTER SPOTLIGHT */}
          <div
            data-testid="most-recent-disaster-card"
            className="rounded-xl border border-orbital-fire/50 bg-[#1A131A] p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-wider text-orbital-fire">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>MOST RECENT DISASTER DETECTED</span>
              </span>
              {activeMostRecent && (
                <span className="font-mono text-[11px] font-semibold text-orbital-caution tabular-nums">
                  {activeMostRecent.relativeTime}
                </span>
              )}
            </div>

            {activeMostRecent ? (
              <div className="mt-2 space-y-1.5">
                <div className="text-sm font-semibold text-orbital-text leading-snug">
                  {activeMostRecent.title}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-orbital-muted tabular-nums">
                  <span className="text-orbital-accent font-medium">
                    Type: {activeMostRecent.category}
                  </span>
                  <span>·</span>
                  <span>{activeMostRecent.severityLabel}</span>
                  <span>·</span>
                  <span>{activeMostRecent.distanceKm} km from target</span>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="flex items-center gap-1 font-mono text-[10px] text-orbital-muted">
                    <Clock className="h-3 w-3" />
                    <span>{activeMostRecent.dateIso.slice(0, 16).replace('T', ' ')} UTC</span>
                    <span>· {activeMostRecent.source}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onFlyToEvent(activeMostRecent.lat, activeMostRecent.lng)}
                    className="rounded-md border border-orbital-accent/50 bg-orbital-accent/15 px-2.5 py-1 font-mono text-[10px] font-semibold text-orbital-accent hover:bg-orbital-accent/25 whitespace-nowrap shrink-0"
                  >
                    Fly to Event
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-xs text-orbital-muted">
                No major disaster events logged in the active radius window.
              </p>
            )}
          </div>

          {/* Window Period Labels */}
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-lg border border-orbital-accent/40 bg-orbital-surface/70 px-3 py-2">
              <div className="font-mono text-[10px] text-orbital-accent">LAST 6 MONTHS</div>
              <div className="mt-0.5 font-mono text-[11px] text-orbital-text tabular-nums">
                {data.periodLabels.recent6m}
              </div>
            </div>
            <div className="rounded-lg border border-orbital-border bg-orbital-surface/70 px-3 py-2">
              <div className="font-mono text-[10px] text-orbital-caution">PRIOR YEAR (12M)</div>
              <div className="mt-0.5 font-mono text-[11px] text-orbital-text tabular-nums">
                {data.periodLabels.priorYear}
              </div>
            </div>
          </div>

          {/* Dual-Bar Visual Comparison Chart */}
          <div className="rounded-xl border border-orbital-border bg-orbital-surface/50 p-3">
            <div className="mb-2.5 flex items-center justify-between text-xs">
              <span className="font-semibold text-orbital-text">Disaster Comparison Breakdown</span>
              <div className="flex items-center gap-3 font-mono text-[10px]">
                <span className="flex items-center gap-1 text-orbital-accent">
                  <span className="h-2 w-2 rounded-xs bg-orbital-accent" />
                  Last 6M
                </span>
                <span className="flex items-center gap-1 text-orbital-caution">
                  <span className="h-2 w-2 rounded-xs bg-orbital-caution" />
                  Prior Year
                </span>
              </div>
            </div>

            <div className="space-y-3">
              {data.categories.map((cat) => {
                const w6m = Math.max(4, Math.round((cat.last6MonthsCount / maxCount) * 100));
                const w1y = Math.max(4, Math.round((cat.lastYearCount / maxCount) * 100));
                return (
                  <div key={cat.id} className="space-y-1 border-b border-orbital-border/40 pb-2.5 last:border-none last:pb-0">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-orbital-text">{cat.label}</span>
                      <span
                        className={`flex items-center gap-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                          cat.trend === 'up'
                            ? 'text-orbital-fire'
                            : cat.trend === 'down'
                            ? 'text-orbital-wind'
                            : 'text-orbital-muted'
                        }`}
                      >
                        {cat.trend === 'up' && <ArrowUpRight className="h-3.5 w-3.5" />}
                        {cat.trend === 'down' && <ArrowDownRight className="h-3.5 w-3.5" />}
                        {cat.trend === 'flat' && <ArrowRight className="h-3.5 w-3.5" />}
                        {cat.deltaPct > 0 ? `+${cat.deltaPct}%` : `${cat.deltaPct}%`}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="w-14 font-mono text-[10px] text-orbital-accent">6M ({cat.last6MonthsCount})</span>
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#050911]">
                          <div
                            className="h-full rounded-full bg-orbital-accent transition-all duration-300"
                            style={{ width: `${cat.last6MonthsCount === 0 ? 0 : w6m}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-14 font-mono text-[10px] text-orbital-caution">1Y ({cat.lastYearCount})</span>
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#050911]">
                          <div
                            className="h-full rounded-full bg-orbital-caution/80 transition-all duration-300"
                            style={{ width: `${cat.lastYearCount === 0 ? 0 : w1y}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap justify-between gap-1 font-mono text-[10px] text-orbital-muted tabular-nums">
                      <span>6M: {cat.last6MonthsMetric}</span>
                      <span>1Y: {cat.lastYearMetric}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Meteorological Extremes Summary (ERA5) */}
          <div className="rounded-xl border border-orbital-border bg-orbital-surface/40 p-3">
            <div className="mb-2 font-mono text-[11px] font-semibold text-orbital-text">
              Target ERA5 Weather Extremes (6M vs Prior Year)
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg border border-orbital-border/70 bg-[#070D19] p-2">
                <div className="text-[10px] text-orbital-muted">Total Rainfall</div>
                <div className="mt-0.5 font-mono font-semibold text-orbital-accent tabular-nums">
                  {data.weatherComparison.rain6mMm} mm <span className="text-[10px] text-orbital-muted">vs {data.weatherComparison.rainPriorYearMm} mm</span>
                </div>
              </div>
              <div className="rounded-lg border border-orbital-border/70 bg-[#070D19] p-2">
                <div className="text-[10px] text-orbital-muted">Peak 24h Rain</div>
                <div className="mt-0.5 font-mono font-semibold text-orbital-caution tabular-nums">
                  {data.weatherComparison.peakDailyRain6mMm} mm <span className="text-[10px] text-orbital-muted">vs {data.weatherComparison.peakDailyRainPriorYearMm} mm</span>
                </div>
              </div>
              <div className="rounded-lg border border-orbital-border/70 bg-[#070D19] p-2">
                <div className="text-[10px] text-orbital-muted">Gale Days (&ge;45 km/h)</div>
                <div className="mt-0.5 font-mono font-semibold text-orbital-wind tabular-nums">
                  {data.weatherComparison.highWindDays6m}d <span className="text-[10px] text-orbital-muted">vs {data.weatherComparison.highWindDaysPriorYear}d</span>
                </div>
              </div>
              <div className="rounded-lg border border-orbital-border/70 bg-[#070D19] p-2">
                <div className="text-[10px] text-orbital-muted">Hot-Dry Fire Days</div>
                <div className="mt-0.5 font-mono font-semibold text-orbital-fire tabular-nums">
                  {data.weatherComparison.heatFireDays6m}d <span className="text-[10px] text-orbital-muted">vs {data.weatherComparison.heatFireDaysPriorYear}d</span>
                </div>
              </div>
            </div>
          </div>

          {/* Chronological Recent Disasters Feed */}
          <div className="rounded-xl border border-orbital-border bg-orbital-surface/40 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold text-orbital-text">
                Chronological Disaster Log (Newest First)
              </span>
              <span className="font-mono text-[10px] text-orbital-muted">
                {data.recentEvents.length} events
              </span>
            </div>
            <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
              {data.recentEvents.map((ev, idx) => (
                <div
                  key={ev.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-orbital-border/60 bg-[#070D19] px-2.5 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {idx === 0 && (
                        <span className="font-mono text-[9px] font-bold text-orbital-fire">LATEST</span>
                      )}
                      <span className="truncate font-medium text-orbital-text">{ev.title}</span>
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-orbital-muted tabular-nums">
                      {ev.category} · {ev.relativeTime} · {ev.distanceKm} km · {ev.dateIso.slice(0, 10)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onFlyToEvent(ev.lat, ev.lng)}
                    className="rounded border border-orbital-border px-2 py-1 font-mono text-[10px] text-orbital-accent hover:border-orbital-accent shrink-0"
                  >
                    Locate
                  </button>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
