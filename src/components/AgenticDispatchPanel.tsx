import React, { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  Clock,
  Copy,
  MapPin,
  Radio,
  Send,
  ShieldAlert,
  Siren,
  Webhook,
} from 'lucide-react';
import type { AgentBriefReport, DispatchLogEntry } from '../types/orbital';

interface AgenticDispatchPanelProps {
  report: AgentBriefReport | null;
  dispatches: DispatchLogEntry[];
  autoShareEnabled: boolean;
  onToggleAutoShare: () => void;
  emergencyOverride: boolean;
  onToggleEmergencyOverride: () => void;
  isDispatching: boolean;
  dispatchError: string | null;
  customWebhookUrl: string;
  onWebhookUrlChange: (url: string) => void;
  onDispatchNow: (forceEmergency?: boolean) => Promise<void>;
}

function severityBadgeClasses(level: AgentBriefReport['severityLevel']): string {
  if (level === 'EMERGENCY') {
    return 'border-orbital-fire bg-orbital-fire/25 text-[#FFB4AB]';
  }
  if (level === 'WARNING') {
    return 'border-orbital-caution bg-orbital-caution/20 text-orbital-caution';
  }
  if (level === 'ADVISORY') {
    return 'border-orbital-accent bg-orbital-accent/15 text-orbital-accent';
  }
  return 'border-orbital-wind/60 bg-orbital-wind/15 text-orbital-wind';
}

export const AgenticDispatchPanel: React.FC<AgenticDispatchPanelProps> = ({
  report,
  dispatches,
  autoShareEnabled,
  onToggleAutoShare,
  emergencyOverride,
  onToggleEmergencyOverride,
  isDispatching,
  dispatchError,
  customWebhookUrl,
  onWebhookUrlChange,
  onDispatchNow,
}) => {
  const [copiedMode, setCopiedMode] = useState<'text' | 'json' | null>(null);

  const handleCopyBrief = (mode: 'text' | 'json') => {
    if (!report) return;
    const textPayload =
      mode === 'json'
        ? JSON.stringify(report, null, 2)
        : [
            `ORBITAL RESQ AGENTIC DISASTER BRIEF (${report.reportId})`,
            `INTENSITY: ${report.intensityScore}% (${report.severityLevel}) · ${report.dominantDisaster}`,
            `LOCATION: ${report.location.city}, ${report.location.country} (${report.location.coordinatesLabel}, ${report.location.elevationM} m ASL, ${report.location.landformClass})`,
            `TIME: ${report.generatedAtUtcLabel}`,
            `SUMMARY: ${report.briefNarrative}`,
            `ACTION: ${report.recommendedAction}`,
            `SHARED WITH: ${report.targetAgencies.map((a) => `${a.name} [${a.priority}]`).join('; ')}`,
          ].join('\n');

    void navigator.clipboard.writeText(textPayload);
    setCopiedMode(mode);
    window.setTimeout(() => setCopiedMode(null), 1800);
  };

  const emergencyAuthorities = report?.targetAgencies.filter((a) => a.isEmergencyAuthority) || [];
  const relatedDepartments = report?.targetAgencies.filter((a) => !a.isEmergencyAuthority) || [];

  return (
    <div className="space-y-3.5" data-testid="agentic-dispatch-panel">
      {/* Header & Autonomous Controls */}
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-orbital-text">
              <Radio className="h-4 w-4 text-orbital-accent" />
              <span>Agentic AI Brief &amp; Agency Dispatch</span>
            </h2>
            <p className="mt-0.5 text-xs text-orbital-muted">
              Generates live intensity, location, and time briefs and shares them continuously with matched departments and emergency authorities.
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleAutoShare}
            aria-pressed={autoShareEnabled}
            className={`shrink-0 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
              autoShareEnabled
                ? 'border-orbital-wind/60 bg-orbital-wind/15 text-orbital-wind'
                : 'border-orbital-border bg-orbital-surface text-orbital-muted hover:text-orbital-text'
            }`}
          >
            {autoShareEnabled ? 'Auto-Share ON' : 'Auto-Share OFF'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void onDispatchNow(emergencyOverride)}
            disabled={isDispatching || !report}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-orbital-accent px-3 py-2 text-xs font-semibold text-[#050911] hover:opacity-90 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{isDispatching ? 'Sharing Brief...' : 'Generate & Share Now'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleEmergencyOverride}
            disabled={isDispatching}
            aria-pressed={emergencyOverride}
            className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              emergencyOverride
                ? 'border-orbital-fire bg-orbital-fire text-white'
                : 'border-orbital-fire/60 bg-orbital-fire/15 text-[#FFB4AB] hover:bg-orbital-fire/25'
            }`}
          >
            <Siren className="h-3.5 w-3.5" />
            <span>
              {emergencyOverride ? 'Emergency Escalation Active' : 'Escalate to Emergency Authorities'}
            </span>
          </button>
        </div>

        {dispatchError && (
          <div className="rounded-lg border border-orbital-caution/60 bg-orbital-caution/10 px-2.5 py-1.5 text-[11px] text-[#FFD58E]">
            {dispatchError}
          </div>
        )}
      </div>

      {/* Brief Incident Report Card (Intensity, Location, Time) */}
      {report ? (
        <section
          aria-label="Agentic Brief Incident Report"
          data-testid="agent-brief-report"
          className={`rounded-xl border p-3.5 space-y-3 ${
            report.isEmergency
              ? 'border-orbital-fire/70 bg-[#210B10]'
              : 'border-orbital-border bg-[#070D19]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-orbital-border/70 pb-2">
            <div>
              <div className="font-mono text-[10px] text-orbital-muted">
                BRIEF REPORT · {report.reportId} · {report.modelLabel}
              </div>
              <div className="font-display text-xs font-bold text-orbital-text mt-0.5">
                {report.dominantDisaster}
              </div>
            </div>
            <span
              className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold ${severityBadgeClasses(
                report.severityLevel
              )}`}
            >
              {report.severityLevel} · {report.intensityScore}%
            </span>
          </div>

          {/* Core 3 Required Fields: Intensity, Location, Time */}
          <div className="grid grid-cols-1 gap-2 rounded-lg border border-orbital-border/80 bg-[#050911] p-2.5 text-xs">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orbital-caution" />
              <div className="min-w-0 flex-1">
                <div className="font-mono text-[10px] uppercase tracking-wider text-orbital-muted">
                  Disaster Intensity
                </div>
                <div className="font-mono font-semibold text-orbital-text tabular-nums">
                  {report.intensityScore}% ({report.severityLevel}) · Flood {report.intensityBreakdown.floodPct}% · Fire {report.intensityBreakdown.fireRiskScore}/100 ({report.intensityBreakdown.fireRiskTier}) · Wind {report.intensityBreakdown.windSpeedKmh} km/h
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2 border-t border-orbital-border/50 pt-2">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orbital-accent" />
              <div className="min-w-0 flex-1">
                <div className="font-mono text-[10px] uppercase tracking-wider text-orbital-muted">
                  Location &amp; Terrain
                </div>
                <div className="font-medium text-orbital-text tabular-nums">
                  {report.location.city}, {report.location.country} · {report.location.coordinatesLabel} · {report.location.elevationM} m ASL
                </div>
                <div className="text-[11px] text-orbital-muted">
                  {report.location.landformClass} ({report.location.adminRegion})
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2 border-t border-orbital-border/50 pt-2">
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orbital-wind" />
              <div className="min-w-0 flex-1">
                <div className="font-mono text-[10px] uppercase tracking-wider text-orbital-muted">
                  Report Timestamp
                </div>
                <div className="font-mono font-semibold text-orbital-wind tabular-nums">
                  {report.generatedAtUtcLabel}
                </div>
              </div>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-orbital-text">{report.briefNarrative}</p>

          <div className="rounded-lg border border-orbital-border/70 bg-orbital-surface/50 px-2.5 py-2 text-[11px] text-orbital-muted">
            <strong className="text-orbital-text">Agent Routing Action:</strong> {report.recommendedAction}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleCopyBrief('text')}
                className="flex items-center gap-1 rounded-md border border-orbital-border bg-orbital-surface px-2 py-1 font-mono text-[10px] text-orbital-text hover:border-orbital-accent"
              >
                {copiedMode === 'text' ? <Check className="h-3 w-3 text-orbital-wind" /> : <Copy className="h-3 w-3" />}
                <span>{copiedMode === 'text' ? 'Copied Brief' : 'Copy Brief'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleCopyBrief('json')}
                className="flex items-center gap-1 rounded-md border border-orbital-border bg-orbital-surface px-2 py-1 font-mono text-[10px] text-orbital-muted hover:border-orbital-accent hover:text-orbital-text"
              >
                {copiedMode === 'json' ? <Check className="h-3 w-3 text-orbital-wind" /> : <Copy className="h-3 w-3" />}
                <span>{copiedMode === 'json' ? 'Copied JSON' : 'Copy JSON'}</span>
              </button>
            </div>
            <span className="font-mono text-[10px] text-orbital-muted tabular-nums">
              {relatedDepartments.length} Depts · {emergencyAuthorities.length} Emergency Auth
            </span>
          </div>
        </section>
      ) : (
        <div className="rounded-xl border border-orbital-border bg-[#070D19] p-4 text-xs text-orbital-muted">
          Waiting for live telemetry to generate initial Agentic Brief Report...
        </div>
      )}

      {/* Emergency Authorities Section */}
      {report && (
        <section aria-label="Emergency Authorities Routing" className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="flex items-center gap-1.5 text-orbital-text">
              <ShieldAlert className={`h-3.5 w-3.5 ${emergencyAuthorities.length > 0 ? 'text-orbital-fire' : 'text-orbital-muted'}`} />
              <span>Emergency Authorities Escalation</span>
            </span>
            <span className="font-mono text-[10px] text-orbital-muted tabular-nums">
              {emergencyAuthorities.length > 0 ? `${emergencyAuthorities.length} ACTIVE` : 'STANDBY (<55%)'}
            </span>
          </div>

          {emergencyAuthorities.length > 0 ? (
            <div className="space-y-1.5" data-testid="emergency-authorities-list">
              {emergencyAuthorities.map((auth) => (
                <div
                  key={auth.id}
                  className="rounded-lg border border-orbital-fire/70 bg-[#260D12] px-3 py-2 text-xs space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#FFD0C9]">{auth.name}</span>
                    <span className="rounded border border-orbital-fire bg-orbital-fire/30 px-1.5 py-0.5 font-mono text-[9px] font-bold text-white">
                      EMERGENCY
                    </span>
                  </div>
                  <div className="text-[11px] text-[#FFB4AB]/90">{auth.department}</div>
                  <div className="font-mono text-[10px] text-orbital-muted">
                    {auth.channel} · {auth.reason}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-orbital-border/70 bg-[#070D19] px-3 py-2 text-[11px] text-orbital-muted">
              Standby during {report.severityLevel} conditions. Automatically escalates and shares to NDMA, Regional PDMA/EOC, and Rescue Civil Defense if intensity &ge; 55%, critical flood/fire/quake triggers, or operator escalates.
            </div>
          )}
        </section>
      )}

      {/* Related Agencies & Technical Departments */}
      {relatedDepartments.length > 0 && (
        <section aria-label="Related Agencies and Departments" className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-orbital-text">
            <span className="flex items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5 text-orbital-accent" />
              <span>Related Agencies &amp; Departments ({relatedDepartments.length})</span>
            </span>
            <span className="font-mono text-[10px] text-orbital-wind">HAZARD-MATCHED</span>
          </div>
          <div className="space-y-1.5" data-testid="related-agencies-list">
            {relatedDepartments.map((ag) => (
              <div
                key={ag.id}
                className="rounded-lg border border-orbital-border/80 bg-[#070D19] px-3 py-2 text-xs space-y-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-orbital-text truncate">{ag.name}</span>
                  <span
                    className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold shrink-0 ${
                      ag.priority === 'EMERGENCY'
                        ? 'border-orbital-caution/60 bg-orbital-caution/15 text-orbital-caution'
                        : 'border-orbital-accent/40 bg-orbital-accent/10 text-orbital-accent'
                    }`}
                  >
                    {ag.priority}
                  </span>
                </div>
                <div className="text-[11px] text-orbital-muted">{ag.department}</div>
                <div className="font-mono text-[10px] text-orbital-muted/90">{ag.reason}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Optional External Agency Webhook */}
      <details className="rounded-xl border border-orbital-border bg-orbital-surface/30 p-2.5 text-xs">
        <summary className="flex cursor-pointer items-center gap-1.5 font-medium text-orbital-muted hover:text-orbital-text">
          <Webhook className="h-3.5 w-3.5 text-orbital-accent" />
          <span>Optional Agency Webhook Endpoint (HTTPS)</span>
        </summary>
        <div className="mt-2 space-y-1.5">
          <input
            type="url"
            value={customWebhookUrl}
            onChange={(e) => onWebhookUrlChange(e.target.value)}
            placeholder="https://agency-gateway.example.org/cap-dispatch"
            aria-label="Agency webhook endpoint URL"
            className="w-full rounded-lg border border-orbital-border bg-[#050911] px-2.5 py-1.5 font-mono text-[11px] text-orbital-text placeholder:text-orbital-muted/50 focus:border-orbital-accent focus:outline-none"
          />
          <p className="text-[10px] text-orbital-muted">
            When set to a public HTTPS URL, each agentic brief report is also POSTed directly in JSON format alongside server dispatch logging.
          </p>
        </div>
      </details>

      {/* Live Dispatch Receipts Feed */}
      <section aria-label="Agency Dispatch History" className="space-y-1.5">
        <div className="flex items-center justify-between text-xs font-semibold text-orbital-text">
          <span>Recent Agency Dispatch Receipts ({dispatches.length})</span>
          <span className="font-mono text-[10px] text-orbital-muted">INSTANT LOG</span>
        </div>

        {dispatches.length === 0 ? (
          <div className="rounded-lg border border-orbital-border/60 bg-[#070D19] p-3 text-xs text-orbital-muted">
            No dispatches logged yet. Click &ldquo;Generate &amp; Share Now&rdquo; or enable Auto-Share.
          </div>
        ) : (
          <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1" data-testid="agency-dispatch-log">
            {dispatches.map((entry) => (
              <details
                key={entry.dispatchId}
                className={`rounded-lg border p-2.5 text-xs ${
                  entry.isEmergency
                    ? 'border-orbital-fire/60 bg-[#1F0B10]'
                    : 'border-orbital-border bg-[#070D19]'
                }`}
              >
                <summary className="cursor-pointer list-none space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-orbital-text">
                      {entry.cityCountry} · {entry.intensityScore}% ({entry.severityLevel})
                    </span>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                        entry.isEmergency
                          ? 'bg-orbital-fire text-white'
                          : 'bg-orbital-wind/20 text-orbital-wind'
                      }`}
                    >
                      {entry.isEmergency ? 'EMERGENCY SENT' : 'SHARED'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[10px] text-orbital-muted tabular-nums">
                    <span>{entry.dispatchedAtUtcLabel}</span>
                    <span>
                      {entry.relatedDepartmentCount} Depts · {entry.emergencyAuthorityCount} Emerg Auth
                    </span>
                  </div>
                </summary>
                <div className="mt-2 space-y-1 border-t border-orbital-border/60 pt-2 text-[11px]">
                  <div className="text-orbital-muted">{entry.briefNarrative}</div>
                  {entry.webhookStatus && (
                    <div className="font-mono text-[10px] text-orbital-accent">{entry.webhookStatus}</div>
                  )}
                  <div className="space-y-0.5 pt-1">
                    {entry.deliveries.map((del) => (
                      <div
                        key={`${entry.dispatchId}-${del.agencyId}`}
                        className="flex items-center justify-between gap-2 font-mono text-[10px]"
                      >
                        <span className={del.isEmergencyAuthority ? 'text-[#FFB4AB] font-semibold' : 'text-orbital-text'}>
                          {del.agencyName}
                        </span>
                        <span className="text-orbital-wind shrink-0">{del.status}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </details>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
