import React, { useState } from 'react';
import { Award, CheckCircle2, Sparkles, Trophy, Zap } from 'lucide-react';
import type { EventChallengeResult } from '../types/orbital';
import { GDG_JUDGING_RUBRIC } from '../data/teamInfo';

interface EventChallengePanelProps {
  contextSummary: string;
  onApplyToAiChat?: (prompt: string) => void;
}

const PRESET_CHALLENGES = [
  {
    title: 'Flash Monsoon Breach & Multi-Agency Mobilization',
    constraint:
      'Sudden glacial/monsoon surge cuts valley road access within 4 hours; coordinate automated precautions, Google Ecosystem routing, and Emergency Authority dispatch.',
  },
  {
    title: 'Wildfire Smoke & Seismic Compound Crisis',
    constraint:
      'Concurrent extreme fire-weather index (FWI > 70) and M5.2 shallow tremor near urban population; synthesize unified precautions and brief report.',
  },
  {
    title: 'Low-Bandwidth Voice Field Relay',
    constraint:
      'Field responder has hands-free audio only; use ORBITAL AI Live Voice Agent to query hazards globally, navigate sectors, and log preventive thresholds.',
  },
];

export const EventChallengePanel: React.FC<EventChallengePanelProps> = ({
  contextSummary,
  onApplyToAiChat,
}) => {
  const [challengeTitle, setChallengeTitle] = useState(PRESET_CHALLENGES[0].title);
  const [constraintSummary, setConstraintSummary] = useState(PRESET_CHALLENGES[0].constraint);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EventChallengeResult | null>(null);

  const handleEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!constraintSummary.trim() || isEvaluating) return;
    setIsEvaluating(true);
    setError(null);
    try {
      const resp = await fetch('/api/challenge/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeTitle: challengeTitle.trim() || 'Event-Day Live Challenge',
          constraintSummary: constraintSummary.trim(),
          contextSummary,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.result) {
        throw new Error(data?.error || 'Challenge evaluation failed.');
      }
      setResult(data.result as EventChallengeResult);
    } catch (err: any) {
      setError(err?.message || 'Unable to run challenge evaluation right now.');
    } finally {
      setIsEvaluating(false);
    }
  };

  return (
    <div className="space-y-3.5" data-testid="event-challenge-panel">
      <div>
        <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-orbital-text">
          <Trophy className="h-4 w-4 text-orbital-accent" />
          <span>Event-Day Challenge &amp; Rubric Module</span>
        </h2>
        <p className="mt-0.5 text-xs text-orbital-muted">
          Inject any GDG ISB Hackathon event-day challenge constraint and execute live telemetry + Gemini 4 Hydrogen response synthesis.
        </p>
      </div>

      {/* Live Challenge Runner */}
      <form
        onSubmit={handleEvaluate}
        className="space-y-2.5 rounded-xl border border-orbital-accent/40 bg-[#070D19] p-3"
      >
        <div className="flex flex-wrap gap-1.5">
          {PRESET_CHALLENGES.map((preset) => (
            <button
              key={preset.title}
              type="button"
              onClick={() => {
                setChallengeTitle(preset.title);
                setConstraintSummary(preset.constraint);
              }}
              className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${
                challengeTitle === preset.title
                  ? 'border-orbital-accent bg-orbital-accent/15 text-orbital-accent'
                  : 'border-orbital-border bg-orbital-panel text-orbital-muted hover:text-orbital-text'
              }`}
            >
              {preset.title.split('&')[0].trim()}
            </button>
          ))}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="challenge-title-input" className="block text-[11px] font-medium text-orbital-muted">
            Event-Day Challenge Title
          </label>
          <input
            id="challenge-title-input"
            type="text"
            value={challengeTitle}
            onChange={(e) => setChallengeTitle(e.target.value)}
            placeholder="Enter event-day challenge prompt title..."
            className="w-full rounded-lg border border-orbital-border bg-[#050911] px-2.5 py-1.5 text-xs text-orbital-text focus:border-orbital-accent focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="challenge-constraint-input" className="block text-[11px] font-medium text-orbital-muted">
            Challenge Prompt / Operational Constraint
          </label>
          <textarea
            id="challenge-constraint-input"
            rows={2}
            value={constraintSummary}
            onChange={(e) => setConstraintSummary(e.target.value)}
            placeholder="Describe the live event-day requirement or constraint..."
            className="w-full rounded-lg border border-orbital-border bg-[#050911] px-2.5 py-1.5 text-xs text-orbital-text focus:border-orbital-accent focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={isEvaluating || !constraintSummary.trim()}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-orbital-accent px-3 py-2 text-xs font-bold text-[#050911] hover:opacity-90 disabled:opacity-50"
          >
            <Zap className="h-3.5 w-3.5" />
            <span>{isEvaluating ? 'Synthesizing Challenge Response...' : 'Execute Event Challenge'}</span>
          </button>
          {onApplyToAiChat && (
            <button
              type="button"
              onClick={() =>
                onApplyToAiChat(
                  `Event-Day Challenge (${challengeTitle}): ${constraintSummary}. Give a concise operational mitigation plan.`
                )
              }
              className="rounded-lg border border-orbital-border bg-orbital-surface px-2.5 py-2 text-[11px] font-semibold text-orbital-text hover:border-orbital-accent"
            >
              Ask AI
            </button>
          )}
        </div>

        {error && (
          <div className="rounded-lg border border-orbital-fire/60 bg-orbital-fire/15 px-2.5 py-1.5 text-[11px] text-[#FFB4A2]">
            {error}
          </div>
        )}
      </form>

      {/* Challenge Evaluation Output */}
      {result && (
        <div
          data-testid="challenge-result-card"
          className="space-y-2.5 rounded-xl border border-orbital-wind/50 bg-[#07151A] p-3 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-semibold text-orbital-wind">
              <Sparkles className="h-3.5 w-3.5" />
              <span>{result.challengeTitle}</span>
            </span>
            <span className="font-mono text-[10px] text-orbital-muted">
              {result.modelLabel} · {result.evaluatedAtUtc}
            </span>
          </div>
          <p className="leading-relaxed text-orbital-text">{result.responsePlan}</p>
          <div className="space-y-1">
            <div className="font-mono text-[10px] font-semibold text-orbital-accent">
              EXECUTED MITIGATION ACTIONS
            </div>
            {result.recommendedActions.map((act, i) => (
              <div key={i} className="flex items-start gap-1.5 text-[11px] text-orbital-muted">
                <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-orbital-wind" />
                <span>{act}</span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-1 border-t border-orbital-border/60 pt-2">
            {result.googleStackUsed.map((tech) => (
              <span
                key={tech}
                className="rounded border border-orbital-accent/40 bg-[#050911] px-2 py-0.5 font-mono text-[10px] text-orbital-accent"
              >
                {tech}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 100-Mark GDG ISB Rubric Readiness Reference */}
      <div className="space-y-2 rounded-xl border border-orbital-border bg-[#070D19] p-3">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-orbital-text">
            <Award className="h-3.5 w-3.5 text-orbital-accent" />
            <span>GDG ISB Main Judging Rubric Coverage</span>
          </span>
          <span className="font-mono text-[10px] font-bold text-orbital-wind">100 MARKS</span>
        </div>
        <div className="space-y-1.5">
          {GDG_JUDGING_RUBRIC.map((item) => (
            <div
              key={item.id}
              className="rounded-lg border border-orbital-border/70 bg-[#050911] px-2.5 py-2 text-[11px]"
            >
              <div className="flex items-center justify-between gap-2 font-semibold text-orbital-text">
                <span className="truncate">
                  {item.id}. {item.category}
                </span>
                <span className="shrink-0 font-mono text-[10px] text-orbital-accent tabular-nums">
                  {item.marks} pts
                </span>
              </div>
              <p className="mt-0.5 text-[10px] leading-snug text-orbital-muted">
                {item.implementationHighlight}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
