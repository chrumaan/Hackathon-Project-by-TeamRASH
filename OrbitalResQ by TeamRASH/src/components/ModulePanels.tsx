import React, { useState } from 'react';
import {
  Activity,
  BookmarkPlus,
  CloudRain,
  Compass,
  Download,
  ExternalLink,
  Flame,
  History,
  Mountain,
  Printer,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Waves,
  Wind,
} from 'lucide-react';
import type {
  AgentBriefReport,
  DisasterComparisonPayload,
  DispatchLogEntry,
  GeoInspectionResult,
  LiveTelemetryPayload,
  ObservationRecord,
  StudyAoi,
  TerrainFeature,
  UpcomingDisasterPlan,
} from '../types/orbital';
import {
  buildFormattedReportPacket,
  downloadOrbitalReportPdf,
} from '../utils/reportPdf';

export const LandformProfileCard: React.FC<{
  geoInspection: GeoInspectionResult | null;
  activeAoi: StudyAoi;
  onFlyToFeature: (feat: TerrainFeature) => void;
}> = ({ geoInspection, activeAoi, onFlyToFeature }) => {
  const features = geoInspection?.features || [];
  const mountains = features.filter((f) => f.kind === 'mountain');
  const lakes = features.filter((f) => f.kind === 'lake');
  const rivers = features.filter((f) => f.kind === 'river');
  const grounds = features.filter((f) => f.kind === 'ground');

  const renderGroup = (
    title: string,
    symbol: string,
    accentClass: string,
    items: TerrainFeature[],
    emptyText: string
  ) => (
    <div className="rounded-lg border border-orbital-border/70 bg-[#070D19] p-2.5">
      <div className={`flex items-center gap-1.5 font-mono text-[10px] font-semibold ${accentClass}`}>
        <span>{symbol}</span>
        <span>{title}</span>
      </div>
      {items.length > 0 ? (
        <ul className="mt-1.5 space-y-1">
          {items.slice(0, 3).map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => onFlyToFeature(item)}
                className="truncate text-left font-medium text-orbital-text hover:text-orbital-accent"
              >
                {item.name}
              </button>
              <span className="shrink-0 font-mono text-[10px] text-orbital-muted tabular-nums">
                {item.elevationM ? `${item.elevationM}m · ` : ''}
                {item.distanceKm} km
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-[11px] text-orbital-muted/80">{emptyText}</p>
      )}
    </div>
  );

  return (
    <div
      data-testid="landform-profile-card"
      className="rounded-xl border border-orbital-border bg-orbital-surface/50 p-3.5 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-display text-xs font-bold tracking-wide text-orbital-text">
          <Mountain className="h-4 w-4 text-amber-400" />
          <span>Terrain &amp; Landform Representation</span>
        </span>
        <span className="font-mono text-[10px] text-orbital-accent">
          {geoInspection ? `${geoInspection.elevationM} m ASL · ${geoInspection.slopeDeg}° slope` : 'Baseline'}
        </span>
      </div>

      <p className="text-xs leading-relaxed text-orbital-muted">
        {geoInspection?.landformNarrative ||
          `${activeAoi.defaultLandform}. Click any coordinate on the map to inspect surrounding mountains, lakes, rivers, and grounds.`}
      </p>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {renderGroup(
          'MOUNTAINS & PEAKS',
          '▲',
          'text-amber-400',
          mountains,
          'No major peaks within immediate radius.'
        )}
        {renderGroup(
          'LAKES & BASINS',
          '◉',
          'text-sky-400',
          lakes,
          'No named lakes within immediate radius.'
        )}
        {renderGroup(
          'RIVERS & CHANNELS',
          '〜',
          'text-cyan-400',
          rivers,
          'No major river trunks mapped nearby.'
        )}
        {renderGroup(
          'GROUNDS & PLAINS',
          '▤',
          'text-emerald-400',
          grounds,
          'Alluvial / regional surface terrain.'
        )}
      </div>
    </div>
  );
};

export const OverviewPanel: React.FC<{
  activeAoi: StudyAoi;
  telemetry: LiveTelemetryPayload | null;
  geoInspection: GeoInspectionResult | null;
  comparison: DisasterComparisonPayload | null;
  latestBriefReport: AgentBriefReport | null;
  dispatchCount: number;
  autoShareEnabled: boolean;
  preventionCount: number;
  topPredictedPlan?: UpcomingDisasterPlan | null;
  onSaveSnapshot: () => void;
  onOpenComparison: () => void;
  onOpenPrevention: () => void;
  onOpenPlanWindow?: (planId: string) => void;
  onOpenAgenticDispatch: () => void;
  onOpenGeeModal: () => void;
  onExportKml: () => void;
  onFlyToFeature: (feat: TerrainFeature) => void;
}> = ({
  activeAoi,
  telemetry,
  geoInspection,
  comparison,
  latestBriefReport,
  dispatchCount,
  autoShareEnabled,
  preventionCount,
  topPredictedPlan,
  onSaveSnapshot,
  onOpenComparison,
  onOpenPrevention,
  onOpenPlanWindow,
  onOpenAgenticDispatch,
  onOpenGeeModal,
  onExportKml,
  onFlyToFeature,
}) => {
  const earthUrl = `https://earth.google.com/web/@${activeAoi.center.lat.toFixed(4)},${activeAoi.center.lng.toFixed(4)},1500a,45000d,35y,0h,0t,0r`;
  const mostRecent = comparison?.mostRecentRegional || comparison?.mostRecentGlobal;

  return (
    <div className="space-y-3.5">
      <div>
        <h2 className="font-display text-sm font-bold text-orbital-text">
          Live Multi-Hazard Overview · {activeAoi.name}
        </h2>
        <p className="mt-0.5 text-xs text-orbital-muted">
          Real-time Fire Weather, 9-sector Wind Vectors, Seismic/Volcanic feeds, and Landform Terrain intelligence.
        </p>
      </div>

      {/* Composite Disaster & Flood Possibility Card */}
      <div className="rounded-xl border border-orbital-border bg-orbital-surface/60 p-3.5 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-xs text-orbital-muted">Disaster &amp; Flood Possibility</div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-orbital-text tabular-nums">
                {telemetry ? `${telemetry.disasterPossibilityPct}%` : '--'}
              </span>
              <span className="font-mono text-xs font-semibold text-orbital-accent">
                ({telemetry && telemetry.disasterPossibilityPct >= 60 ? 'HIGH' : telemetry && telemetry.disasterPossibilityPct >= 30 ? 'MODERATE' : 'LOW'})
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onSaveSnapshot}
            className="flex items-center gap-1.5 rounded-lg bg-orbital-wind px-3 py-1.5 text-xs font-semibold text-[#050911] hover:opacity-90 whitespace-nowrap shrink-0"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            <span>Save Record</span>
          </button>
        </div>

        {telemetry && (
          <div className="space-y-2 pt-1">
            {[
              { label: 'Flood Possibility', pct: telemetry.floodPossibilityPct, color: 'bg-orbital-accent' },
              { label: 'Wildfire Possibility', pct: telemetry.wildfirePossibilityPct, color: 'bg-orbital-fire' },
              { label: 'Earthquake Risk', pct: telemetry.earthquakeRiskPct, color: 'bg-orbital-caution' },
              { label: 'Volcano Activity', pct: telemetry.volcanoRiskPct, color: 'bg-rose-500' },
            ].map((item) => (
              <div key={item.label} className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-orbital-muted">{item.label}</span>
                  <span className="font-mono font-semibold text-orbital-text tabular-nums">{item.pct}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#050911]">
                  <div className={`h-full rounded-full ${item.color}`} style={{ width: `${item.pct}%` }} />
                </div>
              </div>
            ))}
            <p className="pt-1 text-[11px] text-orbital-muted">
              Dominant ambient factor: <span className="text-orbital-text font-medium">{telemetry.dominantFactor}</span>.
            </p>
          </div>
        )}
      </div>

      {/* Landforms (Mountains, Lakes, Rivers, Grounds) Written & Mapped Profile */}
      <LandformProfileCard
        geoInspection={geoInspection}
        activeAoi={activeAoi}
        onFlyToFeature={onFlyToFeature}
      />

      {/* Quick 6M vs 1Y Disaster Comparison & Most Recent Event */}
      <div className="rounded-xl border border-orbital-border bg-orbital-surface/50 p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-display text-xs font-bold text-orbital-text">
            6-Month vs Last Year &amp; Most Recent Disaster
          </span>
          <button
            type="button"
            onClick={onOpenComparison}
            className="font-mono text-[11px] font-semibold text-orbital-accent hover:underline shrink-0"
          >
            Open Comparison Window →
          </button>
        </div>
        {mostRecent ? (
          <div className="rounded-lg border border-orbital-fire/40 bg-[#1A131A] p-2.5 text-xs">
            <div className="flex items-center justify-between font-mono text-[10px]">
              <span className="text-orbital-fire font-semibold">MOST RECENT DISASTER</span>
              <span className="text-orbital-caution">{mostRecent.relativeTime}</span>
            </div>
            <div className="mt-1 font-medium text-orbital-text">{mostRecent.title}</div>
            <div className="mt-0.5 font-mono text-[10px] text-orbital-muted tabular-nums">
              {mostRecent.category} · {mostRecent.severityLabel} · {mostRecent.distanceKm} km away
            </div>
          </div>
        ) : (
          <p className="text-xs text-orbital-muted">Loading 6-month vs 1-year comparison telemetry...</p>
        )}
      </div>

      {/* Agentic AI Brief & Instant Agency Sharing Summary */}
      <div className="rounded-xl border border-orbital-border bg-orbital-surface/50 p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-display text-xs font-bold text-orbital-text">
            <Radio className="h-3.5 w-3.5 text-orbital-accent" />
            <span>Agentic Brief &amp; Agency Sharing</span>
          </span>
          <button
            type="button"
            onClick={onOpenAgenticDispatch}
            className="font-mono text-[11px] font-semibold text-orbital-accent hover:underline shrink-0"
          >
            Open Dispatch Hub →
          </button>
        </div>
        {latestBriefReport ? (
          <div className="rounded-lg border border-orbital-border/80 bg-[#070D19] p-2.5 text-xs space-y-1">
            <div className="flex items-center justify-between font-mono text-[10px]">
              <span className={latestBriefReport.isEmergency ? 'text-orbital-fire font-bold' : 'text-orbital-wind font-semibold'}>
                {latestBriefReport.severityLevel} · {latestBriefReport.intensityScore}% INTENSITY
              </span>
              <span className="text-orbital-muted tabular-nums">
                {autoShareEnabled ? 'Auto-Share ON' : 'Paused'} · {dispatchCount} sent
              </span>
            </div>
            <div className="text-[11px] text-orbital-text">
              {latestBriefReport.location.city}, {latestBriefReport.location.country} · {latestBriefReport.generatedAtUtcLabel}
            </div>
            <div className="font-mono text-[10px] text-orbital-muted">
              Routing: {latestBriefReport.targetAgencies.filter((a) => !a.isEmergencyAuthority).length} Departments
              {latestBriefReport.isEmergency
                ? ` + ${latestBriefReport.targetAgencies.filter((a) => a.isEmergencyAuthority).length} Emergency Authorities`
                : ' (Emergency Authorities on standby)'}
            </div>
          </div>
        ) : (
          <p className="text-xs text-orbital-muted">Preparing live agentic brief and agency routing...</p>
        )}
      </div>

      {/* Auto-Predicted Upcoming Disaster & Pre-Impact Timeline */}
      <div className="rounded-xl border border-orbital-border bg-orbital-surface/50 p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-display text-xs font-bold text-orbital-text">
            <ShieldCheck className="h-3.5 w-3.5 text-orbital-wind" />
            <span>Predicted Threats &amp; Precautions</span>
          </span>
          <button
            type="button"
            onClick={onOpenPrevention}
            className="font-mono text-[11px] font-semibold text-orbital-wind hover:underline shrink-0"
          >
            All Predictions ({preventionCount}) →
          </button>
        </div>
        {topPredictedPlan ? (
          <div className="rounded-lg border border-orbital-border/80 bg-[#070D19] p-2.5 text-xs space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-semibold text-orbital-text">{topPredictedPlan.title}</span>
              <span className="shrink-0 font-mono text-[10px] text-orbital-caution">
                {topPredictedPlan.estimatedImpactWindowLabel}
              </span>
            </div>
            <p className="text-[11px] text-orbital-muted line-clamp-2">
              {topPredictedPlan.preventabilitySummary}
            </p>
            {onOpenPlanWindow && (
              <button
                type="button"
                onClick={() => onOpenPlanWindow(topPredictedPlan.id)}
                className="font-mono text-[10px] font-semibold text-orbital-accent hover:underline"
              >
                Open Pre-Impact Timeline &amp; Full Precautions →
              </button>
            )}
          </div>
        ) : (
          <p className="text-[11px] text-orbital-muted">
            Automatically scanning telemetry &amp; landforms for emerging disaster timelines and early-stage precautions.
          </p>
        )}
      </div>

      {/* Google Earth & GEE Integration */}
      <div className="rounded-xl border border-orbital-border bg-orbital-surface/40 p-3.5 space-y-2.5">
        <div className="text-xs font-semibold text-orbital-text">Google Earth &amp; Earth Engine Integration</div>
        <p className="text-[11px] text-orbital-muted">
          Launch 3D terrain view in Google Earth, export AOI KML, or copy the Sentinel-1 + GSW Earth Engine script.
        </p>
        <div className="grid grid-cols-3 gap-2">
          <a
            href={earthUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-1 rounded-lg bg-orbital-accent px-2.5 py-2 text-[11px] font-semibold text-[#050911] hover:opacity-90"
          >
            <span>Google Earth</span>
            <ExternalLink className="h-3 w-3" />
          </a>
          <button
            type="button"
            onClick={onExportKml}
            className="flex items-center justify-center gap-1 rounded-lg border border-orbital-border bg-orbital-surface px-2.5 py-2 text-[11px] font-medium text-orbital-text hover:border-orbital-accent"
          >
            <Download className="h-3 w-3" />
            <span>Export KML</span>
          </button>
          <button
            type="button"
            onClick={onOpenGeeModal}
            className="flex items-center justify-center gap-1 rounded-lg border border-orbital-border bg-orbital-surface px-2.5 py-2 text-[11px] font-medium text-orbital-text hover:border-orbital-accent"
          >
            <span>GEE Script</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const FireDetectorPanel: React.FC<{
  telemetry: LiveTelemetryPayload | null;
  drynessOffset: number;
  onDrynessChange: (val: number) => void;
  onFlyTo: (lat: number, lng: number) => void;
}> = ({ telemetry, drynessOffset, onDrynessChange, onFlyTo }) => (
  <div className="space-y-3.5">
    <div className="flex items-start justify-between gap-2">
      <div>
        <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-orbital-text">
          <Flame className="h-4 w-4 text-orbital-fire" />
          <span>Real-Time Fire Detector</span>
        </h2>
        <p className="mt-0.5 text-xs text-orbital-muted">
          NASA EONET v3 active wildfire detections + live atmospheric Fire Weather Index.
        </p>
      </div>
      {telemetry?.fires[0] && (
        <button
          type="button"
          onClick={() => onFlyTo(telemetry.fires[0].lat, telemetry.fires[0].lng)}
          className="rounded-lg bg-orbital-fire px-2.5 py-1.5 text-xs font-semibold text-white shrink-0"
        >
          Nearest Fire
        </button>
      )}
    </div>

    <div className="rounded-xl border border-orbital-border bg-orbital-surface/60 p-3.5 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs text-orbital-muted">Fire Weather Index</span>
        <span className="font-mono text-xs font-semibold text-orbital-accent">
          {telemetry?.fireRiskTier || 'LOW'}
        </span>
      </div>
      <div className="font-mono text-3xl font-bold text-orbital-fire tabular-nums">
        {telemetry ? telemetry.fireRiskScore : '--'} <span className="text-sm text-orbital-muted">/ 100</span>
      </div>
      <div className="grid grid-cols-3 gap-2 border-t border-orbital-border/60 pt-2.5 font-mono text-xs tabular-nums">
        <div>
          <div className="text-[10px] text-orbital-muted">VPD Dryness</div>
          <div className="text-orbital-text">{telemetry?.vpdKpa ?? '--'} kPa</div>
        </div>
        <div>
          <div className="text-[10px] text-orbital-muted">Spread Index</div>
          <div className="text-orbital-text">{telemetry?.spreadIndex ?? '--'}</div>
        </div>
        <div>
          <div className="text-[10px] text-orbital-muted">Global Fires</div>
          <div className="text-orbital-fire">{telemetry?.fires.length ?? 0}</div>
        </div>
      </div>
    </div>

    <div className="rounded-xl border border-orbital-border bg-orbital-surface/40 p-3 space-y-2">
      <div className="flex justify-between text-xs">
        <span className="text-orbital-text">Fuel Dryness Calibration</span>
        <span className="font-mono text-orbital-fire tabular-nums">
          {drynessOffset >= 0 ? `+${drynessOffset}` : drynessOffset} pts
        </span>
      </div>
      <input
        type="range"
        min={-15}
        max={20}
        value={drynessOffset}
        onChange={(e) => onDrynessChange(Number(e.target.value))}
        aria-label="Fuel dryness calibration"
        className="w-full accent-[#FF5C35]"
      />
    </div>

    <div className="space-y-1.5">
      <div className="flex justify-between text-xs">
        <span className="font-semibold text-orbital-text">Nearest Active Wildfires (NASA EONET)</span>
        <span className="font-mono text-[10px] text-orbital-muted">Sorted by distance</span>
      </div>
      <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
        {(telemetry?.fires || []).slice(0, 10).map((f) => (
          <div
            key={f.id}
            className="flex items-center justify-between gap-2 rounded-lg border border-orbital-border/70 bg-[#070D19] px-3 py-2 text-xs"
          >
            <div className="min-w-0">
              <div className="truncate font-medium text-orbital-text">{f.title}</div>
              <div className="font-mono text-[10px] text-orbital-muted tabular-nums">
                {f.lat.toFixed(2)}°, {f.lng.toFixed(2)}° · {f.dateIso.slice(0, 10)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onFlyTo(f.lat, f.lng)}
              className="font-mono text-[11px] font-semibold text-orbital-fire hover:underline shrink-0 tabular-nums"
            >
              {f.distanceKm} km
            </button>
          </div>
        ))}
      </div>
    </div>
  </div>
);

export const WindDetectorPanel: React.FC<{
  telemetry: LiveTelemetryPayload | null;
}> = ({ telemetry }) => {
  const [alertThreshold, setAlertThreshold] = useState(35);
  const points = telemetry?.hourlyWind.slice(-36) || [];
  const maxVal = Math.max(alertThreshold + 10, ...points.map((p) => p.gustsKmh), 30);

  const buildPolyline = (getter: (p: (typeof points)[number]) => number) => {
    if (points.length < 2) return '';
    return points
      .map((p, i) => {
        const x = (i / (points.length - 1)) * 300;
        const y = 90 - (getter(p) / maxVal) * 80;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  return (
    <div className="space-y-3.5">
      <div>
        <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-orbital-text">
          <Wind className="h-4 w-4 text-orbital-wind" />
          <span>Real-Time Wind Detector</span>
        </h2>
        <p className="mt-0.5 text-xs text-orbital-muted">
          Live 9-sector 10 m wind vector grid, gust shear, Beaufort force, and 48-hour forecast.
        </p>
      </div>

      <div className="rounded-xl border border-orbital-border bg-orbital-surface/60 p-3.5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs text-orbital-muted">Current Surface Wind</div>
            <div className="font-mono text-2xl font-bold text-orbital-wind tabular-nums">
              {telemetry?.windSpeedKmh ?? '--'} <span className="text-xs text-orbital-muted">km/h</span>
            </div>
            <div className="text-xs text-orbital-muted">
              Beaufort {telemetry?.beaufortScale ?? '-'} · {telemetry?.beaufortLabel || 'Calm'}
            </div>
          </div>
          <div className="rounded-lg border border-orbital-accent/40 bg-[#070D19] px-3 py-2 text-center font-mono">
            <Compass className="mx-auto h-4 w-4 text-orbital-accent" />
            <div className="mt-0.5 text-xs font-semibold text-orbital-text">
              {telemetry?.windCardinal || 'N'} ({telemetry?.windDirectionDeg ?? 0}°)
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 border-t border-orbital-border/60 pt-2 font-mono text-xs tabular-nums">
          <div>
            <div className="text-[10px] text-orbital-muted">Live Gusts</div>
            <div className="text-orbital-caution">{telemetry?.windGustsKmh ?? '--'} km/h</div>
          </div>
          <div>
            <div className="text-[10px] text-orbital-muted">Pressure</div>
            <div className="text-orbital-text">{telemetry?.pressureHpa ?? '--'} hPa</div>
          </div>
          <div>
            <div className="text-[10px] text-orbital-muted">Temp / RH</div>
            <div className="text-orbital-accent">
              {telemetry?.temperatureC ?? '--'}°C · {telemetry?.humidityPct ?? '--'}%
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-orbital-border bg-orbital-surface/40 p-3 space-y-2">
        <div className="flex justify-between text-xs">
          <span className="text-orbital-text">Wind Alert Threshold</span>
          <span className="font-mono text-orbital-caution tabular-nums">{alertThreshold} km/h</span>
        </div>
        <input
          type="range"
          min={15}
          max={80}
          value={alertThreshold}
          onChange={(e) => setAlertThreshold(Number(e.target.value))}
          aria-label="Wind alert threshold"
          className="w-full accent-[#2CE59B]"
        />
      </div>

      <div className="rounded-xl border border-orbital-border bg-orbital-surface/40 p-3">
        <div className="mb-2 text-xs font-semibold text-orbital-text">Surface Wind &amp; Gusts Trend (km/h)</div>
        {points.length > 1 ? (
          <svg viewBox="0 0 300 100" className="h-28 w-full overflow-visible">
            <line
              x1="0"
              y1={90 - (alertThreshold / maxVal) * 80}
              x2="300"
              y2={90 - (alertThreshold / maxVal) * 80}
              stroke="#FFB84D"
              strokeDasharray="4 4"
              strokeWidth="1"
            />
            <polyline fill="none" stroke="#FFB84D" strokeDasharray="3 3" strokeWidth="1.5" points={buildPolyline((p) => p.gustsKmh)} />
            <polyline fill="none" stroke="#2CE59B" strokeWidth="2" points={buildPolyline((p) => p.speedKmh)} />
          </svg>
        ) : (
          <p className="text-xs text-orbital-muted">Syncing hourly wind time-series...</p>
        )}
      </div>
    </div>
  );
};

export const QuakeVolcanoPanel: React.FC<{
  telemetry: LiveTelemetryPayload | null;
  onFlyTo: (lat: number, lng: number) => void;
}> = ({ telemetry, onFlyTo }) => (
  <div className="space-y-3.5">
    <div className="flex items-start justify-between gap-2">
      <div>
        <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-orbital-text">
          <Activity className="h-4 w-4 text-orbital-caution" />
          <span>Earthquake &amp; Volcano Detector</span>
        </h2>
        <p className="mt-0.5 text-xs text-orbital-muted">
          Live USGS seismic network (M2.5+, 7d) and NASA EONET volcanic eruptions feed.
        </p>
      </div>
      {telemetry?.quakes[0] && (
        <button
          type="button"
          onClick={() => onFlyTo(telemetry.quakes[0].lat, telemetry.quakes[0].lng)}
          className="rounded-lg bg-orbital-caution px-2.5 py-1.5 text-xs font-semibold text-[#050911] shrink-0"
        >
          Nearest Quake
        </button>
      )}
    </div>

    <div className="grid grid-cols-3 gap-2 rounded-xl border border-orbital-border bg-orbital-surface/60 p-3 font-mono text-xs tabular-nums">
      <div>
        <div className="text-[10px] text-orbital-muted">Earthquake %</div>
        <div className="mt-0.5 text-lg font-bold text-orbital-caution">{telemetry?.earthquakeRiskPct ?? '--'}%</div>
      </div>
      <div>
        <div className="text-[10px] text-orbital-muted">Volcano %</div>
        <div className="mt-0.5 text-lg font-bold text-rose-400">{telemetry?.volcanoRiskPct ?? '--'}%</div>
      </div>
      <div>
        <div className="text-[10px] text-orbital-muted">Flood %</div>
        <div className="mt-0.5 text-lg font-bold text-orbital-accent">{telemetry?.floodPossibilityPct ?? '--'}%</div>
      </div>
    </div>

    <div className="space-y-1.5">
      <div className="flex justify-between text-xs font-semibold text-orbital-text">
        <span>Active Volcano Eruptions ({telemetry?.volcanoes.length ?? 0})</span>
      </div>
      <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
        {(telemetry?.volcanoes || []).slice(0, 8).map((v) => (
          <div
            key={v.id}
            className="flex items-center justify-between gap-2 rounded-lg border border-orbital-border/70 bg-[#070D19] px-3 py-2 text-xs"
          >
            <div className="min-w-0">
              <div className="truncate font-medium text-orbital-text">{v.title}</div>
              <div className="font-mono text-[10px] text-orbital-muted tabular-nums">
                {v.lat.toFixed(2)}°, {v.lng.toFixed(2)}° · {v.dateIso.slice(0, 10)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onFlyTo(v.lat, v.lng)}
              className="font-mono text-[11px] font-semibold text-rose-400 hover:underline shrink-0 tabular-nums"
            >
              {v.distanceKm} km
            </button>
          </div>
        ))}
      </div>
    </div>

    <div className="space-y-1.5">
      <div className="flex justify-between text-xs font-semibold text-orbital-text">
        <span>Nearest USGS Earthquakes ({telemetry?.quakes.length ?? 0} tracked)</span>
      </div>
      <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
        {(telemetry?.quakes || []).slice(0, 12).map((q) => (
          <div
            key={q.id}
            className="flex items-center justify-between gap-2 rounded-lg border border-orbital-border/70 bg-[#070D19] px-3 py-2 text-xs"
          >
            <div className="min-w-0">
              <div className="truncate font-medium text-orbital-text">
                M{q.mag.toFixed(1)} · {q.place}
              </div>
              <div className="font-mono text-[10px] text-orbital-muted tabular-nums">
                Depth {q.depthKm} km · {q.timeIso.slice(0, 16).replace('T', ' ')} UTC
              </div>
            </div>
            <button
              type="button"
              onClick={() => onFlyTo(q.lat, q.lng)}
              className="font-mono text-[11px] font-semibold text-orbital-caution hover:underline shrink-0 tabular-nums"
            >
              {q.distanceKm} km
            </button>
          </div>
        ))}
      </div>
    </div>
  </div>
);

export const FloodRadarPanel: React.FC<{
  activeAoi: StudyAoi;
  telemetry: LiveTelemetryPayload | null;
}> = ({ activeAoi, telemetry }) => {
  const [sarThreshold, setSarThreshold] = useState(-3.0);
  const [excludePermWater, setExcludePermWater] = useState(true);
  const [excludeSteep, setExcludeSteep] = useState(true);

  return (
    <div className="space-y-3.5">
      <div>
        <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-orbital-text">
          <Waves className="h-4 w-4 text-orbital-accent" />
          <span>ORBITAL EYE · SAR Flood &amp; Water Change</span>
        </h2>
        <p className="mt-0.5 text-xs text-orbital-muted">
          Sentinel-1 GRD (IW/VV) candidate flood-related water change calibrated with JRC Permanent Water &amp; SRTM slope masks.
        </p>
      </div>

      <div className="rounded-xl border border-orbital-border bg-orbital-surface/60 p-3.5 space-y-2.5">
        <div className="flex justify-between text-xs">
          <span className="text-orbital-text">Backscatter Drop Threshold (Δσ°)</span>
          <span className="font-mono text-orbital-accent tabular-nums">&le; {sarThreshold.toFixed(1)} dB</span>
        </div>
        <input
          type="range"
          min={-5.0}
          max={-1.5}
          step={0.5}
          value={sarThreshold}
          onChange={(e) => setSarThreshold(Number(e.target.value))}
          aria-label="SAR backscatter threshold"
          className="w-full accent-[#06E4FF]"
        />
        <div className="space-y-1.5 pt-1 text-xs">
          <label className="flex items-center justify-between">
            <span className="text-orbital-muted">Exclude Permanent Water (JRC Occ. &ge; 80%)</span>
            <input
              type="checkbox"
              checked={excludePermWater}
              onChange={(e) => setExcludePermWater(e.target.checked)}
              className="accent-[#06E4FF]"
            />
          </label>
          <label className="flex items-center justify-between">
            <span className="text-orbital-muted">Exclude Steep Terrain (SRTM Slope &gt; 5°)</span>
            <input
              type="checkbox"
              checked={excludeSteep}
              onChange={(e) => setExcludeSteep(e.target.checked)}
              className="accent-[#06E4FF]"
            />
          </label>
        </div>
      </div>

      <div className="rounded-xl border border-orbital-border bg-orbital-surface/40 p-3 space-y-1.5 font-mono text-xs tabular-nums">
        <div className="flex justify-between">
          <span className="text-orbital-muted">Live Flood Possibility</span>
          <span className="text-orbital-accent font-semibold">{telemetry?.floodPossibilityPct ?? '--'}%</span>
        </div>
        <div className="flex justify-between">
          <span className="text-orbital-muted">Historical 2022 SAR Reference</span>
          <span className="text-orbital-text">~{activeAoi.candidateAreaKm2.toLocaleString()} km²</span>
        </div>
        <div className="flex justify-between">
          <span className="text-orbital-muted">Baseline + Event Scenes</span>
          <span className="text-orbital-wind">
            {activeAoi.baselineScenes}+{activeAoi.comparisonScenes} IW
          </span>
        </div>
      </div>

      <div className="rounded-xl border border-orbital-caution/40 bg-orbital-caution/10 p-3 text-xs text-[#FFD58E]">
        <strong>Scientific Scope:</strong> Outputs are labeled <strong>Candidate Flood-Related Water Change</strong>, never confirmed structural damage. Wet smooth soil or standing irrigation can lower radar backscatter.
      </div>
    </div>
  );
};

export const RainfallPanel: React.FC<{
  activeAoi: StudyAoi;
  telemetry: LiveTelemetryPayload | null;
}> = ({ activeAoi, telemetry }) => {
  const days = telemetry?.dailyRain || [];
  const maxRain = Math.max(25, ...days.map((d) => d.rainMm));

  return (
    <div className="space-y-3.5">
      <div>
        <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-orbital-text">
          <CloudRain className="h-4 w-4 text-orbital-accent" />
          <span>Rainfall Intelligence (14d + 72h Forecast)</span>
        </h2>
        <p className="mt-0.5 text-xs text-orbital-muted">
          Open-Meteo live daily precipitation &amp; 3-day runoff forecast for {activeAoi.name}.
        </p>
      </div>

      <div className="grid grid-cols-3 gap-2 rounded-xl border border-orbital-border bg-orbital-surface/60 p-3 font-mono text-xs tabular-nums">
        <div>
          <div className="text-[10px] text-orbital-muted">17d Total</div>
          <div className="mt-0.5 text-lg font-bold text-orbital-accent">{telemetry?.rainfallTotalMm ?? '--'} mm</div>
        </div>
        <div>
          <div className="text-[10px] text-orbital-muted">Peak Daily</div>
          <div className="mt-0.5 text-lg font-bold text-orbital-caution">{telemetry?.maxDailyRainMm ?? '--'} mm</div>
        </div>
        <div>
          <div className="text-[10px] text-orbital-muted">Days &ge; 20mm</div>
          <div className="mt-0.5 text-lg font-bold text-orbital-text">{telemetry?.rainDaysOver20Mm ?? 0}</div>
        </div>
      </div>

      <div className="rounded-xl border border-orbital-border bg-orbital-surface/40 p-3">
        <div className="mb-2 flex justify-between text-xs">
          <span className="font-semibold text-orbital-text">Daily Precipitation (mm/day)</span>
          <span className="font-mono text-[10px] text-orbital-muted">Cyan = Forecast</span>
        </div>
        {days.length > 0 ? (
          <div className="flex h-32 items-end gap-1 pt-3">
            {days.map((d) => {
              const hPct = Math.max(4, Math.round((d.rainMm / maxRain) * 100));
              return (
                <div key={d.date} className="group relative flex flex-1 flex-col items-center justify-end h-full">
                  <div
                    title={`${d.date}: ${d.rainMm} mm`}
                    className={`w-full rounded-t-xs ${
                      d.isForecast ? 'bg-orbital-accent' : d.rainMm >= 20 ? 'bg-orbital-caution' : 'bg-sky-500/80'
                    }`}
                    style={{ height: `${d.rainMm === 0 ? 3 : hPct}%` }}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-orbital-muted">Loading precipitation chart...</p>
        )}
      </div>
    </div>
  );
};

export const HistoryRecordsPanel: React.FC<{
  activeAoi: StudyAoi;
  telemetry: LiveTelemetryPayload | null;
  records: ObservationRecord[];
  userEmail: string | null;
  onGoogleSync: () => void;
  onSignOut: () => void;
  onSaveRecord: (note: string) => void;
  onDeleteRecord: (id: string) => void;
  onFlyToRecord: (rec: ObservationRecord) => void;
  onOpenComparisonWindow: () => void;
}> = ({
  activeAoi,
  telemetry,
  records,
  userEmail,
  onGoogleSync,
  onSignOut,
  onSaveRecord,
  onDeleteRecord,
  onFlyToRecord,
  onOpenComparisonWindow,
}) => {
  const [note, setNote] = useState('');
  const [compareId, setCompareId] = useState<string | null>(null);
  const compared = records.find((r) => r.id === compareId) || null;

  return (
    <div className="space-y-3.5">
      <div>
        <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-orbital-text">
          <History className="h-4 w-4 text-orbital-accent" />
          <span>History Records &amp; Snapshot Comparison</span>
        </h2>
        <p className="mt-0.5 text-xs text-orbital-muted">
          Save live telemetry snapshots, compare against prior records, or open the 6-Month vs Last Year Disaster Comparison Window.
        </p>
      </div>

      {/* Launch 6M vs 1Y Comparison Window */}
      <button
        type="button"
        onClick={onOpenComparisonWindow}
        className="w-full rounded-xl border border-orbital-accent/60 bg-orbital-accent/15 px-3 py-2.5 text-left text-xs font-semibold text-orbital-accent hover:bg-orbital-accent/25"
      >
        Open 6-Month vs Last Year Disaster Comparison Window →
      </button>

      {/* Firebase Auth Sync Status */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-orbital-border bg-orbital-surface/50 p-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-orbital-text">
            {userEmail ? 'Cloud History Synced' : 'Local History Mode'}
          </div>
          <div className="truncate text-[11px] text-orbital-muted">
            {userEmail ? userEmail : 'Sign in with Google to sync history across devices'}
          </div>
        </div>
        {userEmail ? (
          <button
            type="button"
            onClick={onSignOut}
            className="rounded-lg border border-orbital-border px-2.5 py-1.5 text-xs text-orbital-text hover:border-orbital-fire shrink-0"
          >
            Sign Out
          </button>
        ) : (
          <button
            type="button"
            onClick={onGoogleSync}
            className="rounded-lg bg-orbital-accent px-3 py-1.5 text-xs font-semibold text-[#050911] hover:opacity-90 shrink-0"
          >
            Google Sync
          </button>
        )}
      </div>

      {/* Capture Snapshot */}
      <div className="rounded-xl border border-orbital-border bg-orbital-surface/50 p-3 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-orbital-text">Capture Current Snapshot</span>
          <span className="font-mono text-[10px] text-orbital-accent truncate max-w-[160px]">{activeAoi.name}</span>
        </div>
        <div className="flex justify-between font-mono text-[11px] text-orbital-muted tabular-nums">
          <span>Flood: {telemetry?.floodPossibilityPct ?? '--'}%</span>
          <span>Disaster: {telemetry?.disasterPossibilityPct ?? '--'}%</span>
          <span>Fire: {telemetry?.fireRiskScore ?? '--'}/100</span>
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional field note..."
            aria-label="Snapshot field note"
            className="flex-1 rounded-lg border border-orbital-border bg-[#050911] px-2.5 py-1.5 text-xs text-orbital-text placeholder:text-orbital-muted/60 focus:border-orbital-accent focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              onSaveRecord(note.trim());
              setNote('');
            }}
            className="rounded-lg bg-orbital-wind px-3 py-1.5 text-xs font-semibold text-[#050911] hover:opacity-90 shrink-0"
          >
            Save Record
          </button>
        </div>
      </div>

      {/* Live vs Saved Delta */}
      {compared && telemetry && (
        <div className="rounded-xl border border-orbital-accent/50 bg-[#071524] p-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-orbital-accent">Live vs Saved Record ({compared.targetName})</span>
            <button
              type="button"
              onClick={() => setCompareId(null)}
              className="text-[11px] text-orbital-muted hover:text-orbital-text"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 font-mono text-[11px] tabular-nums">
            <div className="rounded border border-orbital-border bg-[#050911] p-2">
              <div className="text-[10px] text-orbital-muted">Flood Possibility Δ</div>
              <div className="text-orbital-accent">
                {compared.floodPossibilityPct}% → {telemetry.floodPossibilityPct}% (
                {telemetry.floodPossibilityPct - compared.floodPossibilityPct >= 0 ? '+' : ''}
                {telemetry.floodPossibilityPct - compared.floodPossibilityPct}%)
              </div>
            </div>
            <div className="rounded border border-orbital-border bg-[#050911] p-2">
              <div className="text-[10px] text-orbital-muted">Disaster Risk Δ</div>
              <div className="text-orbital-caution">
                {compared.disasterPossibilityPct}% → {telemetry.disasterPossibilityPct}% (
                {telemetry.disasterPossibilityPct - compared.disasterPossibilityPct >= 0 ? '+' : ''}
                {telemetry.disasterPossibilityPct - compared.disasterPossibilityPct}%)
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Saved List */}
      <div className="space-y-1.5">
        <div className="flex justify-between text-xs text-orbital-muted">
          <span className="font-semibold text-orbital-text">Saved Previous Records ({records.length})</span>
          <span className="font-mono text-[10px]">{userEmail ? 'Firestore' : 'Browser Storage'}</span>
        </div>
        {records.length === 0 ? (
          <p className="rounded-lg border border-orbital-border/60 bg-[#070D19] p-3 text-xs text-orbital-muted">
            No saved records yet. Click &ldquo;Save Record&rdquo; above to capture a snapshot.
          </p>
        ) : (
          <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {records.map((rec) => (
              <div
                key={rec.id}
                className="rounded-lg border border-orbital-border bg-[#070D19] p-2.5 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-orbital-text">{rec.targetName}</span>
                  <span className="font-mono text-[10px] text-orbital-accent shrink-0 tabular-nums">
                    Disaster {rec.disasterPossibilityPct}% · Flood {rec.floodPossibilityPct}%
                  </span>
                </div>
                <div className="font-mono text-[10px] text-orbital-muted tabular-nums">
                  {rec.observedIso.slice(0, 16).replace('T', ' ')} UTC · Wind {rec.windSpeedKmh} km/h · Fire {rec.fireRiskScore}/100
                </div>
                {rec.operatorNote && (
                  <div className="text-[11px] text-orbital-text/90">{rec.operatorNote}</div>
                )}
                <div className="flex items-center justify-between pt-1 font-mono text-[10px]">
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => setCompareId(rec.id)}
                      className="text-orbital-accent hover:underline"
                    >
                      Compare
                    </button>
                    <button
                      type="button"
                      onClick={() => onFlyToRecord(rec)}
                      className="text-orbital-wind hover:underline"
                    >
                      Fly
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteRecord(rec.id)}
                    aria-label={`Delete record ${rec.targetName}`}
                    className="text-orbital-muted hover:text-orbital-fire"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const LiveSosFeedPanel: React.FC<{
  telemetry: LiveTelemetryPayload | null;
  onFlyTo: (lat: number, lng: number) => void;
}> = ({ telemetry, onFlyTo }) => {
  const combined = [
    ...(telemetry?.stormsAndFloods || []).map((e) => ({
      id: e.id,
      title: e.title,
      tag: e.categoryLabel,
      date: e.dateIso.slice(0, 10),
      dist: e.distanceKm,
      lat: e.lat,
      lng: e.lng,
    })),
    ...(telemetry?.fires || []).slice(0, 8).map((f) => ({
      id: f.id,
      title: f.title,
      tag: 'Wildfire',
      date: f.dateIso.slice(0, 10),
      dist: f.distanceKm,
      lat: f.lat,
      lng: f.lng,
    })),
    ...(telemetry?.quakes || []).slice(0, 8).map((q) => ({
      id: q.id,
      title: `M${q.mag.toFixed(1)} · ${q.place}`,
      tag: 'Earthquake',
      date: q.timeIso.slice(0, 10),
      dist: q.distanceKm,
      lat: q.lat,
      lng: q.lng,
    })),
  ].sort((a, b) => a.dist - b.dist);

  return (
    <div className="space-y-3.5">
      <div>
        <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-orbital-text">
          <ShieldAlert className="h-4 w-4 text-orbital-caution" />
          <span>Live Global SOS Hazard Feed</span>
        </h2>
        <p className="mt-0.5 text-xs text-orbital-muted">
          Consolidated NASA EONET storms, floods, wildfires, volcanoes, and USGS M2.5+ seismic events.
        </p>
      </div>
      <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
        {combined.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between gap-2 rounded-lg border border-orbital-border bg-[#070D19] px-3 py-2 text-xs"
          >
            <div className="min-w-0">
              <div className="truncate font-medium text-orbital-text">{item.title}</div>
              <div className="font-mono text-[10px] text-orbital-muted tabular-nums">
                {item.tag} · {item.date} · {item.dist} km
              </div>
            </div>
            <button
              type="button"
              onClick={() => onFlyTo(item.lat, item.lng)}
              className="rounded border border-orbital-border px-2 py-1 font-mono text-[10px] text-orbital-accent hover:border-orbital-accent shrink-0"
            >
              Locate
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export const ReportsPanel: React.FC<{
  activeAoi: StudyAoi;
  telemetry: LiveTelemetryPayload | null;
  geoInspection: GeoInspectionResult | null;
  comparison: DisasterComparisonPayload | null;
  latestBriefReport: AgentBriefReport | null;
  dispatches: DispatchLogEntry[];
  preventionPlans?: UpcomingDisasterPlan[];
}> = ({
  activeAoi,
  telemetry,
  geoInspection,
  comparison,
  latestBriefReport,
  dispatches,
  preventionPlans = [],
}) => {
  const [downloadedFile, setDownloadedFile] = useState<string | null>(null);

  const packet = buildFormattedReportPacket({
    activeAoi,
    telemetry,
    geoInspection,
    comparison,
    latestBriefReport,
    dispatches,
    preventionPlans,
  });

  const handleDownloadPdf = () => {
    const fileName = downloadOrbitalReportPdf(packet);
    setDownloadedFile(fileName);
    window.setTimeout(() => setDownloadedFile(null), 3500);
  };

  return (
    <div className="space-y-3.5" data-testid="reports-panel">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-bold text-orbital-text">
            Live Intelligence Report &amp; PDF
          </h2>
          <p className="mt-0.5 text-xs text-orbital-muted">
            Structured situational brief with live telemetry, landforms, 6M vs 1Y trends, precautions, and dispatch log.
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="flex items-center gap-1.5 rounded-lg bg-orbital-accent px-3 py-1.5 text-xs font-bold text-[#050911] hover:opacity-90 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download PDF</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            aria-label="Print formatted briefing report"
            className="flex items-center gap-1 rounded-lg border border-orbital-border bg-orbital-surface px-2.5 py-1.5 text-xs font-medium text-orbital-text hover:border-orbital-accent"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {downloadedFile && (
        <div
          data-testid="pdf-download-toast"
          className="rounded-lg border border-orbital-wind/50 bg-orbital-wind/12 px-3 py-1.5 font-mono text-[11px] text-orbital-wind"
        >
          Saved formatted PDF: {downloadedFile}
        </div>
      )}

      <div className="print-report-sheet rounded-xl border border-orbital-border bg-[#070D19] p-4 space-y-3.5 text-xs">
        {/* Executive Document Header */}
        <div className="rounded-lg border border-orbital-accent/30 bg-[#050911] p-3 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-sm font-bold tracking-wide text-orbital-text">
              ORBITAL RESQ · LIVE REPORT
            </span>
            <span className="rounded border border-orbital-accent/40 bg-orbital-accent/10 px-2 py-0.5 font-mono text-[10px] text-orbital-accent">
              {packet.reportId}
            </span>
          </div>
          <div className="font-semibold text-[11px] text-orbital-wind">
            {packet.projectBanner}
          </div>
          <div className="font-mono text-[10px] text-orbital-muted">
            {packet.cityCountry} · {packet.coordinatesLabel} · {packet.generatedAtUtc}
          </div>
        </div>

        {/* 1. Target & Landforms */}
        <div className="space-y-1.5">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wide text-orbital-accent">
            1. Location &amp; Terrain Context
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            <div className="rounded-lg border border-orbital-border/70 bg-[#050911] p-2">
              <div className="text-[10px] text-orbital-muted">Study Area</div>
              <div className="font-semibold text-orbital-text truncate">{packet.studyAreaName}</div>
            </div>
            <div className="rounded-lg border border-orbital-border/70 bg-[#050911] p-2">
              <div className="text-[10px] text-orbital-muted">Elevation &amp; Class</div>
              <div className="font-semibold text-orbital-text truncate">
                {packet.elevationLabel} · {packet.landformClass}
              </div>
            </div>
          </div>
          <p className="text-[11px] leading-relaxed text-orbital-muted">{packet.landformNarrative}</p>
        </div>

        {/* 2. Live Multi-Hazard Telemetry Table */}
        <div className="space-y-1.5">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wide text-orbital-accent">
            2. Live Multi-Hazard Telemetry
          </div>
          <div className="overflow-hidden rounded-lg border border-orbital-border/80 bg-[#050911]">
            {packet.telemetryRows.map((row, idx) => (
              <div
                key={row.label}
                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] ${
                  idx > 0 ? 'border-t border-orbital-border/50' : ''
                }`}
              >
                <span className="text-orbital-muted">{row.label}</span>
                <span className="font-mono font-semibold text-orbital-text text-right tabular-nums">
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* 3. 6M vs 1Y & Most Recent Disaster */}
        <div className="space-y-1">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wide text-orbital-accent">
            3. 6-Month vs Last Year &amp; Most Recent Event
          </div>
          <div className="rounded-lg border border-orbital-fire/40 bg-orbital-fire/10 px-2.5 py-1.5 text-[11px] text-[#FFD0C4]">
            {packet.mostRecentDisasterText}
          </div>
          <p className="text-[11px] text-orbital-muted">{packet.comparisonSummary}</p>
        </div>

        {/* 4. Pre-Impact Predictions & Precautions */}
        <div className="space-y-1.5">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wide text-orbital-accent">
            4. Upcoming Threats &amp; Precautions
          </div>
          {packet.precautionsSummary.length > 0 ? (
            <div className="space-y-1.5">
              {packet.precautionsSummary.map((p) => (
                <div
                  key={p.title}
                  className="rounded-lg border border-orbital-border/70 bg-[#050911] px-2.5 py-2 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2 font-semibold text-orbital-text">
                    <span className="truncate">{p.title}</span>
                    <span className="shrink-0 font-mono text-[10px] text-orbital-caution">
                      {p.severity} · {p.progress}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-orbital-accent">ETA: {p.eta}</div>
                  <p className="mt-0.5 text-[10px] text-orbital-muted">{p.objective}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-orbital-muted">No upcoming prevention protocols queued.</p>
          )}
        </div>

        {/* 5. Agentic Dispatch Log */}
        <div className="space-y-1">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wide text-orbital-accent">
            5. Agentic Dispatch &amp; Authorities
          </div>
          <p className="text-[11px] text-orbital-text">{packet.agentNarrative}</p>
          <p className="font-mono text-[10px] text-orbital-wind">{packet.dispatchSummary}</p>
        </div>

        {/* 6. Team RASH Roster */}
        <div className="space-y-1.5 border-t border-orbital-border pt-2.5">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wide text-orbital-wind">
            {packet.projectBanner}
          </div>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {packet.teamRoster.map((m) => (
              <div
                key={m.name}
                className="rounded-lg border border-orbital-border/70 bg-[#050911] px-2.5 py-1.5 text-[10px]"
              >
                <div className="font-semibold text-orbital-text">{m.name}</div>
                <div className="text-orbital-accent">{m.roleTitle}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
