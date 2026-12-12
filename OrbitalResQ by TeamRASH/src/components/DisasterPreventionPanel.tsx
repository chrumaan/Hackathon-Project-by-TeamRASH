import React, { useEffect, useState } from 'react';
import {
  CheckSquare,
  ChevronDown,
  Clock,
  Download,
  ExternalLink,
  Printer,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type {
  EarlyStagePreventability,
  GeoInspectionResult,
  PrecautionPhase,
  StudyAoi,
  UpcomingDisasterCategory,
  UpcomingDisasterPlan,
} from '../types/orbital';
import {
  computePrecautionProgress,
  formatCountdownRemaining,
  formatPrecautionProtocolText,
  normalizeDisasterPlan,
  validateUpcomingDisasterInput,
  type CreateDisasterInput,
} from '../utils/disasterPrecautions';

const DISASTER_CATEGORIES: Array<{ id: UpcomingDisasterCategory; label: string }> = [
  { id: 'volcano', label: 'Volcanic Eruption / Blast & Lahar' },
  { id: 'flood', label: 'Flash Flood / Riverine Surge' },
  { id: 'wildfire', label: 'Wildfire / Heat Ignition' },
  { id: 'earthquake', label: 'Earthquake / Aftershock Swarm' },
  { id: 'windstorm', label: 'Cyclone / Severe Windstorm' },
  { id: 'landslide', label: 'Landslide / Slope Failure' },
  { id: 'custom', label: 'Multi-Hazard Threat' },
];

const LEAD_TIMES = ['Immediate (0–6h)', '24 Hours', '48–72 Hours', '7 Days'];

const PHASE_META: Array<{ id: PrecautionPhase; heading: string; subtitle: string }> = [
  {
    id: 'immediate_stop',
    heading: '01. Immediate Actions to Stop the Trigger',
    subtitle: 'Direct interventions to halt escalation before impact begins',
  },
  {
    id: 'structural_terrain',
    heading: '02. Terrain, Landform & Structural Safeguards',
    subtitle: 'Physical barriers, drainage, firebreaks, and slope stabilization',
  },
  {
    id: 'community_readiness',
    heading: '03. Community & Lifeline Readiness',
    subtitle: 'Utilities, safe ground staging, water, and resident advisories',
  },
  {
    id: 'escalation_triggers',
    heading: '04. Critical Thresholds & Evacuation Triggers',
    subtitle: 'Exact telemetry limits when prevention shifts to evacuation',
  },
];

function severityBadgeText(sev: UpcomingDisasterPlan['severity']): {
  label: string;
  classes: string;
} {
  if (sev === 'EMERGENCY') {
    return {
      label: '✖ EMERGENCY',
      classes: 'border-orbital-fire/60 bg-orbital-fire/15 text-orbital-fire',
    };
  }
  if (sev === 'WARNING') {
    return {
      label: '▲ WARNING',
      classes: 'border-orbital-caution/60 bg-orbital-caution/15 text-orbital-caution',
    };
  }
  return {
    label: '● ADVISORY',
    classes: 'border-orbital-wind/60 bg-orbital-wind/15 text-orbital-wind',
  };
}

function preventabilityBadge(level: EarlyStagePreventability): {
  label: string;
  classes: string;
} {
  if (level === 'PREVENTABLE_NOW') {
    return {
      label: 'PREVENTABLE AT EARLY STAGE',
      classes: 'border-orbital-wind/60 bg-orbital-wind/15 text-orbital-wind',
    };
  }
  if (level === 'PARTIAL_CONTAINMENT') {
    return {
      label: 'EARLY CONTAINMENT BEFORE BLAST',
      classes: 'border-orbital-accent/60 bg-orbital-accent/15 text-orbital-accent',
    };
  }
  return {
    label: 'PROTECTIVE EVACUATION REQUIRED',
    classes: 'border-orbital-caution/60 bg-orbital-caution/15 text-orbital-caution',
  };
}

interface DisasterPreventionPanelProps {
  activeAoi: StudyAoi;
  geoInspection: GeoInspectionResult | null;
  plans: UpcomingDisasterPlan[];
  isPredicting: boolean;
  isGenerating: boolean;
  errorMessage: string | null;
  onRefreshPredictions: () => Promise<void>;
  onCreatePlan: (input: CreateDisasterInput) => Promise<void>;
  onOpenPlanWindow: (planId: string) => void;
  onDeletePlan: (planId: string) => void;
  onShareToDispatch: (plan: UpcomingDisasterPlan) => Promise<void>;
}

export const DisasterPreventionPanel: React.FC<DisasterPreventionPanelProps> = ({
  activeAoi,
  geoInspection,
  plans,
  isPredicting,
  isGenerating,
  errorMessage,
  onRefreshPredictions,
  onCreatePlan,
  onOpenPlanWindow,
  onDeletePlan,
  onShareToDispatch,
}) => {
  const defaultCity = geoInspection?.city || activeAoi.city;
  const defaultCountry = geoInspection?.country || activeAoi.country;
  const defaultLoc = `${defaultCity}, ${defaultCountry}`;
  const defaultLandform =
    geoInspection?.landformNarrative ||
    `${activeAoi.defaultLandform} (${activeAoi.center.lat.toFixed(2)}°, ${activeAoi.center.lng.toFixed(2)}°)`;

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [category, setCategory] = useState<UpcomingDisasterCategory>('volcano');
  const [title, setTitle] = useState('');
  const [locationLabel, setLocationLabel] = useState(defaultLoc);
  const [leadTime, setLeadTime] = useState('24 Hours');
  const [severity, setSeverity] = useState<'ADVISORY' | 'WARNING' | 'EMERGENCY'>('WARNING');
  const [triggerNotes, setTriggerNotes] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setLocationLabel(`${geoInspection?.city || activeAoi.city}, ${geoInspection?.country || activeAoi.country}`);
  }, [activeAoi.city, activeAoi.country, geoInspection?.city, geoInspection?.country]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateUpcomingDisasterInput({ title, locationLabel });
    if (err) {
      setValidationError(err);
      return;
    }
    setValidationError(null);
    await onCreatePlan({
      title: title.trim(),
      category,
      locationLabel: locationLabel.trim(),
      city: defaultCity,
      country: defaultCountry,
      lat: geoInspection?.lat ?? activeAoi.center.lat,
      lng: geoInspection?.lng ?? activeAoi.center.lng,
      landformContext: defaultLandform,
      leadTime,
      severity,
      triggerNotes: triggerNotes.trim(),
    });
    setTitle('');
    setTriggerNotes('');
    setShowCustomForm(false);
  };

  return (
    <div className="space-y-3.5" data-testid="disaster-prevention-panel">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-orbital-text">
            <Sparkles className="h-4 w-4 text-orbital-wind" />
            <span>Autonomous Disaster Predictions &amp; Timeline</span>
          </h2>
          <p className="mt-0.5 text-xs text-orbital-muted">
            Automatically predicts upcoming hazards for {defaultLoc}, estimates time until blast or peak impact, and generates early-stage precautions to prevent them.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onRefreshPredictions()}
          disabled={isPredicting}
          className="flex shrink-0 items-center gap-1.5 rounded-lg border border-orbital-border bg-[#070D19] px-2.5 py-1.5 text-[11px] font-semibold text-orbital-accent hover:border-orbital-accent disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${isPredicting ? 'animate-spin' : ''}`} />
          <span>{isPredicting ? 'Scanning...' : 'Re-Scan'}</span>
        </button>
      </div>

      {/* Autonomous Telemetry Grounding Bar */}
      <div className="rounded-xl border border-orbital-wind/40 bg-[#071A19]/70 px-3 py-2.5 text-[11px] text-orbital-text space-y-1">
        <div className="flex items-center justify-between font-mono text-[10px] text-orbital-wind">
          <span>AUTO-PREDICTION ACTIVE · ZERO MANUAL INPUT NEEDED</span>
          <span>{plans.length} THREATS TRACKED</span>
        </div>
        <p className="text-[11px] leading-relaxed text-orbital-muted">
          Continuously analyzing Open-Meteo weather, USGS seismic swarms, NASA EONET alerts, and {defaultCity} landforms to warn before disaster impact.
        </p>
      </div>

      {/* Predicted & Tracked Upcoming Disasters List */}
      <div className="space-y-2.5" data-testid="predicted-disasters-list">
        {plans.length === 0 ? (
          <div className="rounded-xl border border-orbital-border/70 bg-[#070D19] p-3.5 text-xs text-orbital-muted">
            Scanning live telemetry and landform topography to predict emerging disaster timelines...
          </div>
        ) : (
          plans.map((rawPlan) => {
            const plan = normalizeDisasterPlan(rawPlan);
            const progress = computePrecautionProgress(plan.precautions);
            const badge = severityBadgeText(plan.severity);
            const prevBadge = preventabilityBadge(plan.earlyStagePreventability);
            const countdown = formatCountdownRemaining(plan.estimatedImpactTargetIso, nowMs);

            return (
              <div
                key={plan.id}
                data-testid={`predicted-plan-${plan.category}`}
                className="rounded-xl border border-orbital-border bg-[#070D19] p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-orbital-text">{plan.title}</span>
                      {typeof plan.predictionConfidencePct === 'number' && (
                        <span className="font-mono text-[10px] font-semibold text-orbital-accent tabular-nums">
                          {plan.predictionConfidencePct}% probability
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-orbital-muted tabular-nums">
                      {plan.category.toUpperCase()} · {plan.locationLabel}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${badge.classes}`}
                  >
                    {badge.label}
                  </span>
                </div>

                {/* Estimated Time Until Blast / Impact */}
                <div className="rounded-lg border border-orbital-caution/40 bg-[#18120B] px-2.5 py-2 space-y-1">
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                    <span className="flex items-center gap-1 font-bold text-orbital-caution">
                      <Clock className="h-3 w-3" />
                      <span>{plan.estimatedImpactWindowLabel}</span>
                    </span>
                    <span className="font-semibold text-orbital-text tabular-nums">{countdown}</span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span
                      className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold ${prevBadge.classes}`}
                    >
                      {prevBadge.label}
                    </span>
                    <span className="font-mono text-[9px] text-orbital-muted">
                      {plan.timeline.length} timeline phases
                    </span>
                  </div>
                </div>

                {/* Why Predicted / Early-Stage Guidance */}
                {plan.predictionReason && (
                  <p className="text-[11px] leading-relaxed text-orbital-accent/90">
                    {plan.predictionReason}
                  </p>
                )}
                <p className="line-clamp-2 text-[11px] leading-relaxed text-orbital-muted">
                  {plan.preventabilitySummary}
                </p>

                <div className="space-y-1">
                  <div className="flex justify-between font-mono text-[10px] text-orbital-muted tabular-nums">
                    <span>
                      Early Precautions: {progress.completed}/{progress.total} completed
                    </span>
                    <span className="text-orbital-wind">{progress.pct}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#050911]">
                    <div
                      className="h-full bg-orbital-wind transition-all"
                      style={{ width: `${progress.pct}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onOpenPlanWindow(plan.id)}
                    className="flex items-center gap-1.5 rounded-lg bg-orbital-wind px-3 py-1.5 text-[11px] font-bold text-[#050911] hover:opacity-90 whitespace-nowrap"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Open Timeline &amp; Precautions Window</span>
                  </button>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void onShareToDispatch(plan)}
                      className="flex items-center gap-1 rounded-lg border border-orbital-border px-2.5 py-1.5 text-[11px] text-orbital-text hover:border-orbital-accent whitespace-nowrap"
                    >
                      <Radio className="h-3 w-3 text-orbital-accent" />
                      <span>Share</span>
                    </button>
                    {!plan.isAutoPredicted && (
                      <button
                        type="button"
                        onClick={() => onDeletePlan(plan.id)}
                        aria-label={`Delete disaster plan ${plan.title}`}
                        className="rounded-lg border border-orbital-border p-1.5 text-orbital-muted hover:border-orbital-fire hover:text-orbital-fire"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Optional Collapsed Manual Override for Operators */}
      <div className="rounded-xl border border-orbital-border/70 bg-orbital-surface/30">
        <button
          type="button"
          onClick={() => setShowCustomForm((prev) => !prev)}
          aria-expanded={showCustomForm}
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-medium text-orbital-muted hover:text-orbital-text"
        >
          <span>Optional: Add Custom Scenario Manually</span>
          <ChevronDown className={`h-4 w-4 transition-transform ${showCustomForm ? 'rotate-180' : ''}`} />
        </button>

        {showCustomForm && (
          <form onSubmit={(e) => void handleSubmit(e)} className="border-t border-orbital-border/70 p-3.5 space-y-2.5">
            <div className="space-y-1">
              <label htmlFor="prevention-category" className="block text-[11px] text-orbital-muted">
                Disaster Type
              </label>
              <select
                id="prevention-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as UpcomingDisasterCategory)}
                className="w-full rounded-lg border border-orbital-border bg-[#050911] px-2.5 py-2 text-xs text-orbital-text focus:border-orbital-accent focus:outline-none"
              >
                {DISASTER_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="prevention-title" className="block text-[11px] text-orbital-muted">
                Scenario Name
              </label>
              <input
                id="prevention-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                placeholder="e.g., Caldera Tremor & Ashfall Watch"
                className="w-full rounded-lg border border-orbital-border bg-[#050911] px-2.5 py-2 text-xs text-orbital-text placeholder:text-orbital-muted/60 focus:border-orbital-accent focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="prevention-location" className="block text-[11px] text-orbital-muted">
                Target Location
              </label>
              <input
                id="prevention-location"
                type="text"
                value={locationLabel}
                onChange={(e) => {
                  setLocationLabel(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                className="w-full rounded-lg border border-orbital-border bg-[#050911] px-2.5 py-2 text-xs text-orbital-text focus:border-orbital-accent focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label htmlFor="prevention-lead" className="block text-[11px] text-orbital-muted">
                  Expected Lead Window
                </label>
                <select
                  id="prevention-lead"
                  value={leadTime}
                  onChange={(e) => setLeadTime(e.target.value)}
                  className="w-full rounded-lg border border-orbital-border bg-[#050911] px-2.5 py-2 text-xs text-orbital-text focus:border-orbital-accent focus:outline-none"
                >
                  {LEAD_TIMES.map((lt) => (
                    <option key={lt} value={lt}>
                      {lt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="prevention-severity" className="block text-[11px] text-orbital-muted">
                  Threat Severity
                </label>
                <select
                  id="prevention-severity"
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as 'ADVISORY' | 'WARNING' | 'EMERGENCY')}
                  className="w-full rounded-lg border border-orbital-border bg-[#050911] px-2.5 py-2 text-xs text-orbital-text focus:border-orbital-accent focus:outline-none"
                >
                  <option value="ADVISORY">Advisory</option>
                  <option value="WARNING">Warning</option>
                  <option value="EMERGENCY">Emergency</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="prevention-notes" className="block text-[11px] text-orbital-muted">
                Field Precursor Notes
              </label>
              <textarea
                id="prevention-notes"
                rows={2}
                value={triggerNotes}
                onChange={(e) => setTriggerNotes(e.target.value)}
                placeholder="Optional field notes..."
                className="w-full rounded-lg border border-orbital-border bg-[#050911] px-2.5 py-1.5 text-xs text-orbital-text placeholder:text-orbital-muted/60 focus:border-orbital-accent focus:outline-none"
              />
            </div>

            {(validationError || errorMessage) && (
              <p
                role="alert"
                className="rounded-lg border border-orbital-fire/60 bg-orbital-fire/15 px-2.5 py-1.5 text-[11px] text-[#FFB4A2]"
              >
                {validationError || errorMessage}
              </p>
            )}

            <button
              type="submit"
              disabled={isGenerating}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-orbital-accent px-4 py-2 text-xs font-bold text-[#050911] hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>{isGenerating ? 'Building Timeline & Precautions...' : 'Generate Timeline & Precautions'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

interface PrecautionsModalWindowProps {
  plan: UpcomingDisasterPlan;
  onClose: () => void;
  onToggleStep: (planId: string, stepId: string) => void;
  onShareToDispatch: (plan: UpcomingDisasterPlan) => Promise<void>;
}

export const PrecautionsModalWindow: React.FC<PrecautionsModalWindowProps> = ({
  plan: rawPlan,
  onClose,
  onToggleStep,
  onShareToDispatch,
}) => {
  const plan = normalizeDisasterPlan(rawPlan);
  const [sharedConfirm, setSharedConfirm] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const progress = computePrecautionProgress(plan.precautions);
  const badge = severityBadgeText(plan.severity);
  const prevBadge = preventabilityBadge(plan.earlyStagePreventability);
  const countdownText = formatCountdownRemaining(plan.estimatedImpactTargetIso, nowMs);
  const targetUtc = Number.isNaN(Date.parse(plan.estimatedImpactTargetIso))
    ? 'Active Watch'
    : `${new Date(plan.estimatedImpactTargetIso).toISOString().slice(11, 16)} UTC (${new Date(
        plan.estimatedImpactTargetIso
      )
        .toISOString()
        .slice(5, 10)})`;

  const handleDownloadProtocol = () => {
    const text = formatPrecautionProtocolText(plan);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${plan.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-timeline-precautions.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  let runningIndex = 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Pre-Disaster Timeline and Precautions for ${plan.title}`}
      data-testid="prevention-window-modal"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6 backdrop-blur-xs"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-orbital-border bg-orbital-panel shadow-2xl">
        {/* Top Window Bar */}
        <div className="flex items-start justify-between gap-3 border-b border-orbital-border bg-[#070D19] px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${badge.classes}`}>
                {badge.label}
              </span>
              {plan.isAutoPredicted && (
                <span className="rounded-md border border-orbital-wind/50 bg-orbital-wind/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-orbital-wind">
                  AI AUTO-PREDICTED {plan.predictionConfidencePct ? `· ${plan.predictionConfidencePct}%` : ''}
                </span>
              )}
              <span className="font-mono text-[11px] text-orbital-accent">
                {plan.category.toUpperCase()} · {plan.createdAtUtcLabel}
              </span>
            </div>
            <h2 className="mt-1.5 font-display text-lg font-bold text-orbital-text">
              {plan.title} — Pre-Disaster Timeline &amp; Complete Precautions
            </h2>
            <p className="mt-0.5 font-mono text-[11px] text-orbital-muted tabular-nums">
              Location: {plan.locationLabel} ({plan.lat.toFixed(4)}, {plan.lng.toFixed(4)}) · {plan.modelLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Precautions Window"
            className="rounded-lg border border-orbital-border p-1.5 text-orbital-muted hover:bg-orbital-surface hover:text-orbital-text shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Pre-Impact Timeline + Whole Instructions Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Estimated Time Until Blast / Peak Impact + Early-Stage Preventability */}
          <div
            data-testid="blast-countdown-banner"
            className="rounded-xl border border-orbital-caution/50 bg-[#17120A] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-orbital-caution" />
                <div>
                  <div className="font-mono text-[11px] font-bold text-orbital-caution">
                    ESTIMATED TIME UNTIL BLAST / PEAK IMPACT
                  </div>
                  <div className="font-display text-base font-bold text-orbital-text">
                    {plan.estimatedImpactWindowLabel}
                  </div>
                </div>
              </div>

              <div className="text-right font-mono">
                <div className="text-sm font-bold text-orbital-wind tabular-nums">{countdownText}</div>
                <div className="text-[10px] text-orbital-muted tabular-nums">Est. Peak Target: {targetUtc}</div>
              </div>
            </div>

            <div className="rounded-lg border border-orbital-border/80 bg-[#070D19] p-3 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${prevBadge.classes}`}>
                  {prevBadge.label}
                </span>
                {plan.predictionReason && (
                  <span className="font-mono text-[10px] text-orbital-accent">{plan.predictionReason}</span>
                )}
              </div>
              <p className="text-xs leading-relaxed text-orbital-text">{plan.preventabilitySummary}</p>
            </div>
          </div>

          {/* Pre-Disaster Prevention Timeline */}
          <section className="space-y-2.5" data-testid="pre-disaster-timeline">
            <div className="border-b border-orbital-border pb-1.5">
              <h3 className="flex items-center gap-1.5 font-display text-sm font-bold text-orbital-text">
                <ShieldAlert className="h-4 w-4 text-orbital-accent" />
                <span>Pre-Disaster Timeline (Early Stage → Before Blast → If Impact Occurs)</span>
              </h3>
              <p className="text-[11px] text-orbital-muted">
                Follow this chronological sequence from early warning signs to pre-blast containment so the disaster is stopped or neutralized before peak impact.
              </p>
            </div>

            <div className="space-y-2.5">
              {plan.timeline.map((stage, idx) => (
                <div
                  key={stage.id}
                  data-testid={`timeline-stage-${stage.stage}`}
                  className={`rounded-xl border p-3.5 space-y-2 ${
                    stage.canPreventAtThisStage
                      ? 'border-orbital-wind/45 bg-[#071619]'
                      : stage.stage === 'pre_blast_cutoff'
                      ? 'border-orbital-caution/50 bg-[#17120A]'
                      : 'border-orbital-fire/45 bg-[#180E14]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-md border border-orbital-border bg-[#050911] font-mono text-xs font-bold text-orbital-accent">
                        0{idx + 1}
                      </span>
                      <div>
                        <div className="font-mono text-[11px] font-bold text-orbital-accent">
                          {stage.tMinusLabel}
                        </div>
                        <div className="text-xs font-bold text-orbital-text">{stage.title}</div>
                      </div>
                    </div>

                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        stage.canPreventAtThisStage
                          ? 'border-orbital-wind/50 bg-orbital-wind/15 text-orbital-wind'
                          : 'border-orbital-caution/50 bg-orbital-caution/15 text-orbital-caution'
                      }`}
                    >
                      {stage.canPreventAtThisStage ? 'EARLY PREVENTION ACTIVE' : stage.windowHoursRange}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 md:grid-cols-3 text-xs">
                    <div className="rounded-lg border border-orbital-border/70 bg-[#050911]/80 p-2.5">
                      <div className="font-mono text-[10px] font-semibold text-orbital-caution">
                        EARLY WARNING SIGNS
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-orbital-muted">
                        {stage.earlyWarningSigns}
                      </p>
                    </div>
                    <div className="rounded-lg border border-orbital-border/70 bg-[#050911]/80 p-2.5">
                      <div className="font-mono text-[10px] font-semibold text-orbital-text">
                        PRECAUTIONS BEFORE DISASTER
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-orbital-text">
                        {stage.precautionBeforeDisaster}
                      </p>
                    </div>
                    <div className="rounded-lg border border-orbital-border/70 bg-[#050911]/80 p-2.5">
                      <div className="font-mono text-[10px] font-semibold text-orbital-wind">
                        HOW EARLY ACTION PREVENTS LOSS
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-orbital-muted">
                        {stage.preventiveIntervention}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* How to Stop Summary */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-orbital-wind/40 bg-[#071A19] p-3.5 space-y-1">
              <div className="font-mono text-[11px] font-semibold text-orbital-wind">
                HOW TO STOP / CONTAIN THIS UPCOMING DISASTER
              </div>
              <p className="text-xs leading-relaxed text-orbital-text">{plan.preventionObjective}</p>
            </div>
            <div className="rounded-xl border border-orbital-border bg-[#070D19] p-3.5 space-y-1">
              <div className="font-mono text-[11px] font-semibold text-orbital-accent">
                ROOT-CAUSE &amp; LANDFORM MITIGATION
              </div>
              <p className="text-xs leading-relaxed text-orbital-muted">{plan.rootCauseMitigation}</p>
            </div>
          </div>

          {/* Interactive Progress Bar */}
          <div className="rounded-xl border border-orbital-border bg-[#070D19] p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-orbital-text">
                Pre-Disaster Precautions Checklist
              </span>
              <span className="font-mono font-semibold text-orbital-wind tabular-nums">
                {progress.completed} / {progress.total} Steps Completed ({progress.pct}%)
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#050911]">
              <div
                className="h-full bg-orbital-wind transition-all"
                style={{ width: `${progress.pct}%` }}
              />
            </div>
          </div>

          {/* All Phases & Full Numbered Step-by-Step Instructions */}
          <div className="space-y-4">
            {PHASE_META.map((phase) => {
              const phaseSteps = plan.precautions.filter((s) => s.phase === phase.id);
              if (phaseSteps.length === 0) return null;

              return (
                <section key={phase.id} className="space-y-2">
                  <div className="border-b border-orbital-border/70 pb-1">
                    <h3 className="font-display text-sm font-bold text-orbital-text">{phase.heading}</h3>
                    <p className="text-[11px] text-orbital-muted">{phase.subtitle}</p>
                  </div>
                  <div className="space-y-2">
                    {phaseSteps.map((step) => {
                      runningIndex += 1;
                      const stepNumber = runningIndex;
                      return (
                        <button
                          key={step.id}
                          type="button"
                          aria-pressed={step.completed}
                          data-testid={`precaution-step-${step.id}`}
                          onClick={() => onToggleStep(plan.id, step.id)}
                          className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
                            step.completed
                              ? 'border-orbital-wind/50 bg-[#071A19]/60'
                              : 'border-orbital-border bg-[#070D19] hover:border-orbital-accent/60'
                          }`}
                        >
                          <div className="mt-0.5 shrink-0 text-orbital-wind">
                            {step.completed ? (
                              <CheckSquare className="h-4 w-4" />
                            ) : (
                              <Square className="h-4 w-4 text-orbital-muted" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span
                                className={`text-xs font-bold ${
                                  step.completed ? 'line-through text-orbital-muted' : 'text-orbital-text'
                                }`}
                              >
                                {stepNumber}. {step.title}
                              </span>
                              <span className="font-mono text-[10px] text-orbital-accent tabular-nums">
                                {step.timeframe} · {step.responsibleUnit}
                              </span>
                            </div>
                            <p className="text-xs leading-relaxed text-orbital-muted">
                              {step.instruction}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>

          {/* Escalation Stop Threshold */}
          <div className="rounded-xl border border-orbital-fire/50 bg-[#1B1218] p-3.5 space-y-1">
            <div className="font-mono text-[11px] font-bold text-orbital-fire">
              CRITICAL THRESHOLD — WHEN TO SHIFT FROM PREVENTION TO EVACUATION
            </div>
            <p className="text-xs leading-relaxed text-orbital-text">{plan.stopThresholdSummary}</p>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-orbital-border bg-[#070D19] px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadProtocol}
              className="flex items-center gap-1.5 rounded-lg border border-orbital-border bg-orbital-surface px-3 py-1.5 text-xs font-medium text-orbital-text hover:border-orbital-accent whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-orbital-accent" />
              <span>Download Timeline &amp; Protocol</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-1.5 rounded-lg border border-orbital-border bg-orbital-surface px-3 py-1.5 text-xs font-medium text-orbital-text hover:border-orbital-accent whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void onShareToDispatch(plan).then(() => {
                  setSharedConfirm(true);
                  window.setTimeout(() => setSharedConfirm(false), 2500);
                });
              }}
              className="flex items-center gap-1.5 rounded-lg bg-orbital-accent px-3.5 py-1.5 text-xs font-semibold text-[#050911] hover:opacity-90 whitespace-nowrap"
            >
              <Radio className="h-3.5 w-3.5" />
              <span>{sharedConfirm ? 'Shared with Agencies' : 'Share to Dispatch'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-orbital-border px-4 py-1.5 text-xs font-semibold text-orbital-text hover:bg-orbital-surface whitespace-nowrap"
          >
            Close Window
          </button>
        </div>
      </div>
    </div>
  );
};
