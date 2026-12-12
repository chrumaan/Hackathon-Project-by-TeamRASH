import type {
  DisasterComparisonPayload,
  DisasterTimelineEntry,
  EarlyStagePreventability,
  GeoInspectionResult,
  LiveTelemetryPayload,
  PrecautionPhase,
  PrecautionStep,
  StudyAoi,
  UpcomingDisasterCategory,
  UpcomingDisasterPlan,
} from '../types/orbital.ts';

export interface CreateDisasterInput {
  title: string;
  category: UpcomingDisasterCategory;
  locationLabel: string;
  city: string;
  country: string;
  lat: number;
  lng: number;
  landformContext: string;
  leadTime: string;
  severity: 'ADVISORY' | 'WARNING' | 'EMERGENCY';
  triggerNotes: string;
}

export function validateUpcomingDisasterInput(input: {
  title: string;
  locationLabel: string;
}): string | null {
  if (!input.title.trim()) {
    return 'Enter a clear name for the upcoming disaster before generating precautions.';
  }
  if (!input.locationLabel.trim()) {
    return 'Enter or select a target location for the prevention plan.';
  }
  return null;
}

export function computePrecautionProgress(steps: PrecautionStep[]): {
  completed: number;
  total: number;
  pct: number;
} {
  const total = steps.length;
  if (total === 0) return { completed: 0, total: 0, pct: 0 };
  const completed = steps.filter((s) => s.completed).length;
  return {
    completed,
    total,
    pct: Math.round((completed / total) * 100),
  };
}

export interface PreImpactEstimate {
  minHours: number;
  maxHours: number;
  windowLabel: string;
  targetIso: string;
  preventability: EarlyStagePreventability;
  preventabilitySummary: string;
}

const CATEGORY_EVENT_NOUN: Record<UpcomingDisasterCategory, string> = {
  volcano: 'eruption / blast window',
  flood: 'peak surge / embankment breach',
  wildfire: 'uncontrolled crown-fire spread',
  earthquake: 'peak aftershock / structural failure risk',
  windstorm: 'peak cyclonic / gale wind gusts',
  landslide: 'rapid slope failure / mudslide',
  custom: 'peak disaster impact',
};

const CATEGORY_PREVENTABILITY: Record<
  UpcomingDisasterCategory,
  { level: EarlyStagePreventability; summary: string }
> = {
  flood: {
    level: 'PREVENTABLE_NOW',
    summary:
      'Preventable at early stage: clearing drainage bottlenecks, opening upstream relief gates, and reinforcing weak embankments now can stop flooding before water crests.',
  },
  wildfire: {
    level: 'PREVENTABLE_NOW',
    summary:
      'Preventable at early stage: cutting mineral-soil firebreaks, halting sparks, and wetting downwind vegetation now stops a wildfire before canopy ignition.',
  },
  landslide: {
    level: 'PREVENTABLE_NOW',
    summary:
      'Preventable at early stage: diverting uphill runoff, tarping open hillside cracks, and draining slope weep holes now relieves water pressure before slope collapse.',
  },
  volcano: {
    level: 'PARTIAL_CONTAINMENT',
    summary:
      'Early-stage containment: underground magma pressure cannot be switched off, but clearing lahar valleys, sealing water intakes, and evacuating blast zones before eruption stops mass casualties.',
  },
  earthquake: {
    level: 'PARTIAL_CONTAINMENT',
    summary:
      'Early-stage harm prevention: tectonic rupture cannot be stopped, but vacating cracked masonry and arming gas/power shutoffs now stops collapse and post-quake fires.',
  },
  windstorm: {
    level: 'PARTIAL_CONTAINMENT',
    summary:
      'Early-stage harm prevention: storm tracks cannot be halted, but securing cranes/roofs, pruning line branches, and staging backup generators now prevents blackout and debris fatalities.',
  },
  custom: {
    level: 'PREVENTABLE_NOW',
    summary:
      'Early-stage containment: isolating hazard triggers and protecting critical lifelines within the pre-impact window prevents escalation into a full emergency.',
  },
};

export function parseLeadTimeHoursRange(leadTime: string): [number, number] {
  const lower = leadTime.toLowerCase();
  if (lower.includes('day')) {
    const m = lower.match(/(\d+)/);
    const days = m ? Math.max(1, Number(m[1])) : 7;
    return [Math.max(24, (days - 2) * 24), days * 24];
  }
  const nums = Array.from(lower.matchAll(/(\d+)/g)).map((m) => Number(m[1]));
  if (nums.length >= 2) {
    return [Math.max(1, nums[0]), Math.max(nums[0] + 1, nums[1])];
  }
  if (nums.length === 1) {
    const h = Math.max(2, nums[0]);
    return [Math.max(1, Math.round(h * 0.45)), h];
  }
  return [10, 24];
}

export function estimatePreImpactWindow(params: {
  category: UpcomingDisasterCategory;
  leadTime: string;
  severity: 'ADVISORY' | 'WARNING' | 'EMERGENCY';
  now?: Date;
}): PreImpactEstimate {
  const now = params.now ?? new Date();
  let [minH, maxH] = parseLeadTimeHoursRange(params.leadTime);

  if (params.severity === 'EMERGENCY') {
    minH = Math.max(1, Math.round(minH * 0.5));
    maxH = Math.max(minH + 2, Math.round(maxH * 0.55));
  } else if (params.severity === 'ADVISORY') {
    minH = Math.max(2, Math.round(minH * 1.15));
    maxH = Math.max(minH + 4, Math.round(maxH * 1.25));
  }

  const midHours = Math.max(1.5, (minH + maxH) / 2);
  const targetIso = new Date(now.getTime() + midHours * 3600 * 1000).toISOString();
  const noun = CATEGORY_EVENT_NOUN[params.category] || CATEGORY_EVENT_NOUN.custom;
  const prev = CATEGORY_PREVENTABILITY[params.category] || CATEGORY_PREVENTABILITY.custom;

  return {
    minHours: minH,
    maxHours: maxH,
    windowLabel: `Approx. ${minH}–${maxH} Hours until ${noun}`,
    targetIso,
    preventability: prev.level,
    preventabilitySummary: prev.summary,
  };
}

export function formatCountdownRemaining(targetIso: string, nowMs = Date.now()): string {
  const targetMs = Date.parse(targetIso);
  if (Number.isNaN(targetMs)) return 'Window Active';
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) return 'Impact Window Reached';

  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) {
    return `${days}d ${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m remaining`;
  }
  return `${hours}h ${String(mins).padStart(2, '0')}m remaining`;
}

function buildCategoryTimeline(
  category: UpcomingDisasterCategory,
  loc: string,
  shortTerrain: string,
  eta: PreImpactEstimate
): DisasterTimelineEntry[] {
  const minH = eta.minHours;
  const maxH = eta.maxHours;
  const midH = Math.max(minH + 1, Math.round((minH + maxH) / 2));
  const cutoffH = Math.max(1, Math.min(minH, Math.round(minH * 0.45)));

  const earlySpan = `T-${maxH}h to T-${midH}h`;
  const prevSpan = `T-${midH}h to T-${cutoffH}h`;
  const cutSpan = `T-${cutoffH}h to T-0`;

  switch (category) {
    case 'volcano':
      return [
        {
          id: 'tl-vol-1',
          stage: 'early_precursor',
          tMinusLabel: `${earlySpan} · Early Precursor Stage (Now)`,
          windowHoursRange: `First ${Math.max(2, maxH - midH)}h window`,
          title: 'Magma Swell & Tremor Swarms Detected — Early Hazard Interception',
          earlyWarningSigns: `Harmonic seismic tremor swarms, rising SO2 sulfur gas plumes, hot springs heating, and ground tilt near ${loc}.`,
          precautionBeforeDisaster:
            'Seal open drinking-water reservoirs, cover hospital HVAC intakes, and close bridges along volcanic river valleys before ash mixes with water.',
          preventiveIntervention:
            'While underground magma pressure cannot be stopped, clearing valley channels and pre-staging debris barriers stops deadly lahar mudflows before eruption.',
          canPreventAtThisStage: true,
        },
        {
          id: 'tl-vol-2',
          stage: 'prevention_window',
          tMinusLabel: `${prevSpan} · Before Blast Prevention Window`,
          windowHoursRange: `${cutoffH}–${midH}h before blast`,
          title: 'Protect Critical Lifelines & Roofs Before Eruption Begins',
          earlyWarningSigns: 'Continuous steam venting, phreatic ash puffs, and swelling lava dome.',
          precautionBeforeDisaster: `Distribute N95 masks + goggles in ${loc}, clear storm drains of ash risk, and stage roof-shoveling gear across ${shortTerrain}.`,
          preventiveIntervention:
            'Prevents respiratory casualties, vehicle air-filter failure, and heavy wet-ash roof collapse once fallout reaches settlements.',
          canPreventAtThisStage: true,
        },
        {
          id: 'tl-vol-3',
          stage: 'pre_blast_cutoff',
          tMinusLabel: `${cutSpan} · Critical Pre-Blast Cutoff`,
          windowHoursRange: `Final ${cutoffH}h before blast`,
          title: 'Mandatory Exclusion Zone Evacuation Before Explosive Eruption',
          earlyWarningSigns: 'Rapidly accelerating earthquakes (>10/hr), sulfur smell spike, or glowing vent fractures.',
          precautionBeforeDisaster:
            'Evacuate all residents from primary volcanic blast sectors and low lahar drainage valleys immediately.',
          preventiveIntervention:
            'Blast shockwaves & pyroclastic flows cannot be halted once triggered—early evacuation guarantees zero loss of life.',
          canPreventAtThisStage: false,
        },
        {
          id: 'tl-vol-4',
          stage: 'fallback_containment',
          tMinusLabel: 'T+0 Onward · If Eruption / Blast Occurs',
          windowHoursRange: 'During & post-blast',
          title: 'Ashfall & Lahar Damage Control Protocol',
          earlyWarningSigns: 'Explosive plume rising, ballistic rockfall, or dense downwind ashfall.',
          precautionBeforeDisaster:
            'Keep residents indoors with sealed windows, monitor downwind ash drift every 30 min, and keep emergency generators filtered.',
          preventiveIntervention:
            'Prevents secondary suffocation, polluted water supply poisoning, and flat-roof collapse during prolonged ashfall.',
          canPreventAtThisStage: false,
        },
      ];
    case 'flood':
      return [
        {
          id: 'tl-fl-1',
          stage: 'early_precursor',
          tMinusLabel: `${earlySpan} · Early Runoff Stage (Now)`,
          windowHoursRange: `First ${Math.max(2, maxH - midH)}h window`,
          title: 'Upstream Rain & Gauge Rise — Stop Overflow Before Cresting',
          earlyWarningSigns: `Rising mountain runoff, muddy river turbidity, and saturated soil around ${loc}.`,
          precautionBeforeDisaster:
            'Clear all storm drains, urban culverts, and bridge bottlenecks immediately so peak inflow drains without backing up.',
          preventiveIntervention:
            'At this early stage, restoring full drainage velocity + opening upstream diversion sluices can stop flooding completely.',
          canPreventAtThisStage: true,
        },
        {
          id: 'tl-fl-2',
          stage: 'prevention_window',
          tMinusLabel: `${prevSpan} · Before Breach Prevention Window`,
          windowHoursRange: `${cutoffH}–${midH}h before surge`,
          title: 'Reinforce Weak Bunds & Deploy Dewatering Pumps',
          earlyWarningSigns: 'Canal water within 1 m of bankfull crest or seepage dampness on levee toes.',
          precautionBeforeDisaster: `Seal embankment seepage points, stack sandbags at low roads across ${shortTerrain}, and stage diesel pumps.`,
          preventiveIntervention:
            'Stops levee breach and prevents floodwater from entering substations, clinics, and neighborhoods.',
          canPreventAtThisStage: true,
        },
        {
          id: 'tl-fl-3',
          stage: 'pre_blast_cutoff',
          tMinusLabel: `${cutSpan} · Critical Pre-Overtop Cutoff`,
          windowHoursRange: `Final ${cutoffH}h before breach`,
          title: 'Shut Off Ground Power & Evacuate Low Depression Zones',
          earlyWarningSigns: 'Water within 0.5 m of embankment crest or accelerating upstream discharge.',
          precautionBeforeDisaster:
            'De-energize ground transformers and relocate families, livestock, and grain to high-ground shelters before roads submerge.',
          preventiveIntervention:
            'If surge overtops despite barriers, pre-cutoff power isolation and high-ground staging prevent drowning and electrocution.',
          canPreventAtThisStage: false,
        },
        {
          id: 'tl-fl-4',
          stage: 'fallback_containment',
          tMinusLabel: 'T+0 Onward · If Flooding Occurs',
          windowHoursRange: 'Peak inundation phase',
          title: 'Active Pumping, Boat Rescue & Contamination Prevention',
          earlyWarningSigns: 'Active embankment overflow or backflow into depression basins.',
          precautionBeforeDisaster:
            'Run continuous dewatering pumps, barricade flooded bridge approaches, and distribute potable water tablets.',
          preventiveIntervention:
            'Contains waterborne disease outbreaks and speeds recession once upstream inflow drops.',
          canPreventAtThisStage: false,
        },
      ];
    case 'wildfire':
      return [
        {
          id: 'tl-wf-1',
          stage: 'early_precursor',
          tMinusLabel: `${earlySpan} · Early Ignition Risk (Now)`,
          windowHoursRange: `First ${Math.max(1, maxH - midH)}h window`,
          title: 'Extreme Dryness & Gusts — Eliminate All Ignition Sparks',
          earlyWarningSigns: `Relative humidity dropping below 20%, afternoon gusts building, and dry brush around ${loc}.`,
          precautionBeforeDisaster:
            'Enforce immediate zero-burn ban and de-energize sagging exposed overhead feeders during peak wind gusts.',
          preventiveIntervention:
            'Cutting spark sources right now stops a wildfire from ever igniting.',
          canPreventAtThisStage: true,
        },
        {
          id: 'tl-wf-2',
          stage: 'prevention_window',
          tMinusLabel: `${prevSpan} · Early Containment Window`,
          windowHoursRange: `${cutoffH}–${midH}h before crown spread`,
          title: 'Cut Mineral-Soil Firebreaks & Pre-Wet Structure Perimeters',
          earlyWarningSigns: 'Early smoke sightings, rising vapor-pressure deficit, or spotting embers.',
          precautionBeforeDisaster: `Scrape 10–15 m bare-earth firebreaks across ${shortTerrain}, clear dry fuel within 10 m of homes, and stage water tankers.`,
          preventiveIntervention:
            'Severs fuel continuity so small brush fires burn out at the firebreak before reaching homes.',
          canPreventAtThisStage: true,
        },
        {
          id: 'tl-wf-3',
          stage: 'pre_blast_cutoff',
          tMinusLabel: `${cutSpan} · Critical Pre-Spread Cutoff`,
          windowHoursRange: `Final ${cutoffH}h before front arrival`,
          title: 'Clear Two Opposing Escape Roads & Evacuate Downwind Sectors',
          earlyWarningSigns: 'Spot fires jumping primary lines or winds exceeding 45 km/h toward settlements.',
          precautionBeforeDisaster:
            'Evacuate downwind residents immediately using pre-cleared opposing roads and distribute N95 smoke respirators.',
          preventiveIntervention:
            'Protects civilians from entrapment and dense smoke inhalation if flame front accelerates.',
          canPreventAtThisStage: false,
        },
        {
          id: 'tl-wf-4',
          stage: 'fallback_containment',
          tMinusLabel: 'T+0 Onward · If Fire Reaches Perimeter',
          windowHoursRange: 'Active flame suppression',
          title: 'Structure Defense & Post-Front Ember Patrol',
          earlyWarningSigns: 'Dense radiant heat and wind-driven ember showers.',
          precautionBeforeDisaster:
            'Seal roof vents, wet structure eaves continuously with mobile foam/water crews, and patrol for 24h post-front.',
          preventiveIntervention:
            'Stops secondary home ignitions from lingering embers after the main front passes.',
          canPreventAtThisStage: false,
        },
      ];
    case 'landslide':
      return [
        {
          id: 'tl-ls-1',
          stage: 'early_precursor',
          tMinusLabel: `${earlySpan} · Early Crack Stage (Now)`,
          windowHoursRange: `First ${Math.max(2, maxH - midH)}h window`,
          title: 'Slope Tension Cracks Appearing — Stop Water Infiltration',
          earlyWarningSigns: `Hairline crown cracks, muddy seepage at slope base, and saturated hill soil above ${loc}.`,
          precautionBeforeDisaster:
            'Dig uphill lined interceptor ditches immediately and tarp open hillside fissures before more rain enters.',
          preventiveIntervention:
            'Diverting surface water early stops pore-water buildup and prevents the hillside from mobilizing.',
          canPreventAtThisStage: true,
        },
        {
          id: 'tl-ls-2',
          stage: 'prevention_window',
          tMinusLabel: `${prevSpan} · Slope Stabilization Window`,
          windowHoursRange: `${cutoffH}–${midH}h before slide`,
          title: 'Halt Slope-Toe Vibration & Unplug Drainage Weep Holes',
          earlyWarningSigns: 'Tilting fence posts, road pavement bulging, or blocked retaining-wall drains.',
          precautionBeforeDisaster: `Stop heavy trucks/excavation along ${shortTerrain}, clear weep holes, and deploy gabion catch fences.`,
          preventiveIntervention:
            'Lowers internal hydraulic pressure and removes vibration triggers before shear failure.',
          canPreventAtThisStage: true,
        },
        {
          id: 'tl-ls-3',
          stage: 'pre_blast_cutoff',
          tMinusLabel: `${cutSpan} · Critical Pre-Slide Cutoff`,
          windowHoursRange: `Final ${cutoffH}h before collapse`,
          title: 'Evacuate Toe-of-Slope Homes & Close Mountain Roads',
          earlyWarningSigns: 'Cracks widening >2 cm/hr, cracking tree roots, or sudden muddy spring bursts.',
          precautionBeforeDisaster:
            'Clear all buildings and traffic inside the slide runout zone immediately.',
          preventiveIntervention:
            'Zero casualties even if saturated bedrock/soil releases suddenly.',
          canPreventAtThisStage: false,
        },
        {
          id: 'tl-ls-4',
          stage: 'fallback_containment',
          tMinusLabel: 'T+0 Onward · If Slope Failure Occurs',
          windowHoursRange: 'Post-slide response',
          title: 'Prevent Secondary Landslide-Dam Flooding',
          earlyWarningSigns: 'Debris blocking valley stream or rising water behind fresh slide mass.',
          precautionBeforeDisaster:
            'Inspect valley river channels immediately for debris dams and keep downstream residents clear while clearing flow.',
          preventiveIntervention:
            'Prevents catastrophic lake-burst flash floods after a landslide.',
          canPreventAtThisStage: false,
        },
      ];
    case 'earthquake':
      return [
        {
          id: 'tl-eq-1',
          stage: 'early_precursor',
          tMinusLabel: `${earlySpan} · Early Swarm Window (Now)`,
          windowHoursRange: `First ${Math.max(1, maxH - midH)}h window`,
          title: 'Foreshock / Swarm Alert — Vacate Unsafe Structures First',
          earlyWarningSigns: `Clustered M3+ foreshocks or diagonal masonry cracks inside buildings in ${loc}.`,
          precautionBeforeDisaster:
            'Red-tag cracked unreinforced masonry buildings immediately and anchor tall water tanks, gas cylinders, and medical racks.',
          preventiveIntervention:
            'Stops structural collapse injuries before any stronger mainshock or aftershock strikes.',
          canPreventAtThisStage: true,
        },
        {
          id: 'tl-eq-2',
          stage: 'prevention_window',
          tMinusLabel: `${prevSpan} · Pre-Shock Fire & Lifeline Safety`,
          windowHoursRange: `${cutoffH}–${midH}h window`,
          title: 'Arm Gas Shutoffs & Clear Steep Rockfall Parking',
          earlyWarningSigns: 'Ongoing fault activity near steep embankments or saturated alluvial banks.',
          precautionBeforeDisaster: `Test 30-second gas/electrical shutoff drills and move vehicles/tents off unstable cuts across ${shortTerrain}.`,
          preventiveIntervention:
            'Stops secondary gas fires, electrocutions, and rockfall crushing.',
          canPreventAtThisStage: true,
        },
        {
          id: 'tl-eq-3',
          stage: 'pre_blast_cutoff',
          tMinusLabel: `${cutSpan} · Active Swarm Peak Window`,
          windowHoursRange: `Final ${cutoffH}h heightened watch`,
          title: 'Keep Exit Corridors Open & Stage Open-Ground Assembly',
          earlyWarningSigns: 'Intensifying M4+ shaking or audible ground rumbling.',
          precautionBeforeDisaster:
            'Keep stairwells unlocked/unblocked and stage trauma kits + solar lights in open parks away from power lines.',
          preventiveIntervention:
            'Prevents panic stampedes and guarantees immediate triage if strong shaking hits.',
          canPreventAtThisStage: false,
        },
        {
          id: 'tl-eq-4',
          stage: 'fallback_containment',
          tMinusLabel: 'T+0 Onward · If Strong Shaking Strikes',
          windowHoursRange: 'Immediate post-shock',
          title: 'Cut Utilities Immediately & Sweep for Entrapment',
          earlyWarningSigns: 'Strong ground acceleration (>0.15g) or utility pressure drop.',
          precautionBeforeDisaster:
            'Execute Drop-Cover-Hold On, cut main gas valves, and prohibit re-entry until structural inspection.',
          preventiveIntervention:
            'Prevents aftershock collapses and urban conflagrations.',
          canPreventAtThisStage: false,
        },
      ];
    case 'windstorm':
      return [
        {
          id: 'tl-ws-1',
          stage: 'early_precursor',
          tMinusLabel: `${earlySpan} · Early Barometric Drop (Now)`,
          windowHoursRange: `First ${Math.max(2, maxH - midH)}h window`,
          title: 'Pressure Dropping — Secure Overhead Cranes, Roofs & Signs',
          earlyWarningSigns: `Barometric fall >3 hPa/hr and coastal/corridor gusts climbing around ${loc}.`,
          precautionBeforeDisaster:
            'Lower construction cranes, strap down tin roofing/billboards, and double-moor boats before gale gusts start.',
          preventiveIntervention:
            'Eliminates lethal airborne metal projectiles before peak wind arrives.',
          canPreventAtThisStage: true,
        },
        {
          id: 'tl-ws-2',
          stage: 'prevention_window',
          tMinusLabel: `${prevSpan} · Grid & Lifeline Protection Window`,
          windowHoursRange: `${cutoffH}–${midH}h before peak gusts`,
          title: 'Prune Line Branches & Verify Hospital Backup Diesel',
          earlyWarningSigns: 'Squall lines visible within 150 km and sustained winds passing 40 km/h.',
          precautionBeforeDisaster: `Trim dead limbs over power feeders across ${shortTerrain} and confirm 72h diesel reserves at clinics & water pumps.`,
          preventiveIntervention:
            'Stops cascading power-grid collapse and hospital blackouts during the storm.',
          canPreventAtThisStage: true,
        },
        {
          id: 'tl-ws-3',
          stage: 'pre_blast_cutoff',
          tMinusLabel: `${cutSpan} · Critical Pre-Gale Cutoff`,
          windowHoursRange: `Final ${cutoffH}h before peak`,
          title: 'Halt High-Profile Bridge Traffic & Shelter Indoors',
          earlyWarningSigns: 'Sustained winds exceeding 60 km/h and flying dust/debris.',
          precautionBeforeDisaster:
            'Stop tall freight trucks on exposed bridges and move personnel into reinforced interior rooms away from glass.',
          preventiveIntervention:
            'Prevents highway overturns and shattered-glass injuries.',
          canPreventAtThisStage: false,
        },
        {
          id: 'tl-ws-4',
          stage: 'fallback_containment',
          tMinusLabel: 'T+0 Onward · Peak Gale Phase',
          windowHoursRange: 'During & after storm',
          title: 'Downed-Line Isolation & Rapid Corridor Clearance',
          earlyWarningSigns: 'Feeder trips, fallen poles, or storm surge.',
          precautionBeforeDisaster:
            'Treat all downed wires as live, clear blocked ambulance corridors first, and restore hospital/water circuits.',
          preventiveIntervention:
            'Prevents post-storm electrocutions and ambulance delays.',
          canPreventAtThisStage: false,
        },
      ];
    default:
      return [
        {
          id: 'tl-cu-1',
          stage: 'early_precursor',
          tMinusLabel: `${earlySpan} · Early Precursor Stage (Now)`,
          windowHoursRange: `First ${Math.max(2, maxH - midH)}h window`,
          title: 'Early Trigger Isolation Before Escalation',
          earlyWarningSigns: `Initial telemetry anomaly or localized field report near ${loc}.`,
          precautionBeforeDisaster:
            'Cordon the trigger perimeter and switch critical clinics/telecom towers onto protected backup power.',
          preventiveIntervention:
            'Stops early localized instability from spreading into critical lifelines.',
          canPreventAtThisStage: true,
        },
        {
          id: 'tl-cu-2',
          stage: 'prevention_window',
          tMinusLabel: `${prevSpan} · Pre-Impact Engineering Window`,
          windowHoursRange: `${cutoffH}–${midH}h before impact`,
          title: 'Reinforce Terrain & Clear Egress Corridors',
          earlyWarningSigns: 'Sustained upward trend in hazard sensors.',
          precautionBeforeDisaster: `Inspect vulnerable slopes, drains, and utilities across ${shortTerrain} and pre-position mitigation crews.`,
          preventiveIntervention:
            'Neutralizes physical bottlenecks before peak hazard pressure hits.',
          canPreventAtThisStage: true,
        },
        {
          id: 'tl-cu-3',
          stage: 'pre_blast_cutoff',
          tMinusLabel: `${cutSpan} · Critical Pre-Impact Cutoff`,
          windowHoursRange: `Final ${cutoffH}h before impact`,
          title: 'Shift from Prevention to Protective Evacuation',
          earlyWarningSigns: 'Hazard intensity passing 60% or utility disruption starting.',
          precautionBeforeDisaster:
            'Clear vulnerable residents along alternate safe corridors and alert Emergency Authorities.',
          preventiveIntervention:
            'Protects lives cleanly if peak event surpasses structural containment.',
          canPreventAtThisStage: false,
        },
        {
          id: 'tl-cu-4',
          stage: 'fallback_containment',
          tMinusLabel: 'T+0 Onward · Impact Containment',
          windowHoursRange: 'Post-impact stabilization',
          title: 'Lifeline Restoration & Secondary-Hazard Prevention',
          earlyWarningSigns: 'Active impact conditions.',
          precautionBeforeDisaster:
            'Maintain emergency power/water, stabilize damaged structures, and verify zero secondary fires or contamination.',
          preventiveIntervention:
            'Limits total recovery time and stops secondary casualties.',
          canPreventAtThisStage: false,
        },
      ];
  }
}

function makeStep(
  id: string,
  phase: PrecautionPhase,
  title: string,
  instruction: string,
  responsibleUnit: string,
  timeframe: string
): PrecautionStep {
  return {
    id,
    phase,
    title,
    instruction,
    responsibleUnit,
    timeframe,
    completed: false,
  };
}

const CATEGORY_TEMPLATES: Record<
  UpcomingDisasterCategory,
  {
    objective: (loc: string) => string;
    rootMitigation: (landform: string) => string;
    stopThreshold: string;
    steps: (loc: string, landform: string) => PrecautionStep[];
  }
> = {
  flood: {
    objective: (loc) =>
      `Intercept rising water inflow and restore drainage capacity around ${loc} before river channels or low basins breach residential and agricultural embankments.`,
    rootMitigation: (landform) =>
      `Relieve hydraulic pressure across ${landform} by clearing storm drains, reinforcing weak bunds, and opening controlled diversion sluices upstream.`,
    stopThreshold:
      'Escalate immediately to full evacuation if river gauge exceeds bankfull margin, embankment seepage begins, or 24h rainfall crosses 60 mm.',
    steps: (loc, landform) => [
      makeStep(
        'fl-1',
        'immediate_stop',
        'Clear storm drains, culverts & spillway grates',
        `Remove silt, plastic debris, and fallen branches from every urban storm culvert, roadside drain, and bridge bottleneck around ${loc} to restore maximum outflow velocity immediately.`,
        'Municipal Drainage & Irrigation Crews',
        '0–2 Hours'
      ),
      makeStep(
        'fl-2',
        'immediate_stop',
        'Open controlled flood-diversion & relief channels',
        `Coordinate barrage and canal gate operators to pre-release reservoir buffer volume safely downstream before peak monsoon runoff arrives across ${landform}.`,
        'Water & Power / Irrigation Authority',
        '0–4 Hours'
      ),
      makeStep(
        'fl-3',
        'immediate_stop',
        'Inspect and seal embankment seepage points',
        'Walk low-lying earthen levees and flood bunds; reinforce any soft spots, animal burrows, or erosion cuts with compacted clay and double-stacked sandbags.',
        'District Engineering & Civil Defense',
        '2–6 Hours'
      ),
      makeStep(
        'fl-4',
        'structural_terrain',
        'Deploy sandbag & modular flood barriers at low ground corridors',
        `Build continuous protective berms across low-elevation access roads, electrical substations, hospitals, and potable water pumps within ${loc}.`,
        'Emergency Public Works',
        '6–18 Hours'
      ),
      makeStep(
        'fl-5',
        'structural_terrain',
        'Position high-capacity dewatering pumps & check backflow valves',
        'Stage diesel dewatering pumps inside depression zones and close backflow preventers so river surge cannot reverse-flood interior neighborhoods.',
        'Municipal Flood Taskforce',
        '6–24 Hours'
      ),
      makeStep(
        'fl-6',
        'community_readiness',
        'Secure power, fuel, drinking water & livestock on high ground',
        'Isolate ground-level electrical transformers prone to submersion, store 72 hours of clean drinking water, and relocate grain/livestock to designated high ground.',
        'Local Community & Utility Teams',
        '6–24 Hours'
      ),
      makeStep(
        'fl-7',
        'community_readiness',
        'Publish clear safe-route maps & shelter readiness alerts',
        'Mark flooded-road detours, confirm school/relief-camp generator fuel, and broadcast bilingual loudspeaker + SMS advisories to riverine households.',
        'District Disaster Management Authority',
        '12–36 Hours'
      ),
      makeStep(
        'fl-8',
        'escalation_triggers',
        'Enforce pre-breach evacuation trigger monitoring',
        'Assign continuous 30-minute water-level watchposts; if upstream discharge keeps rising within 0.5 m of crest, shift immediately from containment to orderly evacuation.',
        'Emergency Authorities & Rescue 1122',
        'Continuous'
      ),
    ],
  },
  wildfire: {
    objective: (loc) =>
      `Eliminate ignition sources and sever dry fuel continuity around ${loc} before high wind gusts and low humidity turn hot spots into an uncontainable crown fire.`,
    rootMitigation: (landform) =>
      `Deprive the advancing fire front of dry vegetation across ${landform} via mineral-soil firebreaks, humidity wetting lines, and rapid hotspot suppression.`,
    stopThreshold:
      'Escalate immediately to mandatory evacuation if spot fires cross primary firebreaks, winds exceed 45 km/h toward settlements, or smoke cuts visibility below 100 m.',
    steps: (loc, landform) => [
      makeStep(
        'wf-1',
        'immediate_stop',
        'Enforce zero-burn, zero-spark ban across high-dryness sectors',
        `Prohibit agricultural stubble burning, open campfires, welding, and off-road spark-producing machinery immediately around ${loc}.`,
        'Forestry & District Administration',
        '0–2 Hours'
      ),
      makeStep(
        'wf-2',
        'immediate_stop',
        'De-energize high-risk exposed overhead power lines in peak gusts',
        'Inspect sagging distribution lines near dry brush and temporarily de-energize vulnerable feeders during peak wind gusts to prevent arc ignition.',
        'Electric Grid Utility Operations',
        '0–4 Hours'
      ),
      makeStep(
        'wf-3',
        'structural_terrain',
        'Cut mineral-soil firebreaks & fuel-free containment buffers',
        `Use bulldozers and hand crews to scrape 10–15 m bare-earth firebreaks down to mineral soil between dry scrub across ${landform} and populated edges.`,
        'Forestry Fire Brigade & Engineers',
        '2–12 Hours'
      ),
      makeStep(
        'wf-4',
        'structural_terrain',
        'Pre-wet perimeter vegetation & stage water tankers',
        'Deploy mobile water bowsers, portable hydrants, and foam/retardant lines along the downwind edge facing homes, fuel depots, and clinics.',
        'Fire & Rescue Services',
        '4–18 Hours'
      ),
      makeStep(
        'wf-5',
        'community_readiness',
        'Clear 10 m defensible space around all buildings & roofs',
        'Remove dry pine needles, firewood stacks, dry brush, and propane cylinders within 10 meters of structures; close attic vents with fine metal mesh.',
        'Residents & Local Volunteers',
        '4–24 Hours'
      ),
      makeStep(
        'wf-6',
        'community_readiness',
        'Maintain continuous thermal drone / lookout spotting',
        'Station ridge lookouts and thermal UAV sweeps to catch any wind-blown ember spot fires within 5 minutes of ignition.',
        'Civil Defense & Aerial Spotters',
        'Continuous'
      ),
      makeStep(
        'wf-7',
        'escalation_triggers',
        'Protect respiratory health & pre-stage evacuation corridors',
        'Distribute N95 masks for dense smoke plumes and keep at least two opposing road corridors completely clear of parked vehicles for emergency egress.',
        'Health & Traffic Emergency Units',
        'Continuous'
      ),
    ],
  },
  earthquake: {
    objective: (loc) =>
      `Prevent structural collapse, secondary gas/electrical fires, and entrapment across ${loc} during seismic swarms or anticipated strong aftershocks.`,
    rootMitigation: (landform) =>
      `While tectonic rupture cannot be halted, secondary fatalities across ${landform} can be stopped by isolating utilities, vacating unsafe structures, and stabilizing slopes.`,
    stopThreshold:
      'Evacuate cracked masonry structures immediately if foreshock intensity rises (M4.5+), wall cracks widen, or slope fissures appear.',
    steps: (loc, landform) => [
      makeStep(
        'eq-1',
        'immediate_stop',
        'Red-tag and vacate cracked or unreinforced masonry buildings',
        `Inspect homes, schools, and clinics in ${loc} for diagonal shear cracks or tilted columns and prohibit re-entry until cleared by structural engineers.`,
        'Building Safety & Structural Engineers',
        '0–4 Hours'
      ),
      makeStep(
        'eq-2',
        'immediate_stop',
        'Install & test automatic gas shutoff and master breaker drills',
        'Locate main gas valves and electrical mains in all public buildings so supplies can be cut within 30 seconds of shaking to stop post-quake fires.',
        'Gas & Power Safety Crews',
        '0–6 Hours'
      ),
      makeStep(
        'eq-3',
        'structural_terrain',
        'Anchor heavy shelving, water tanks, cylinders & medical racks',
        'Bolt tall cabinets, rooftop water tanks, oxygen cylinders, and solar inverters to load-bearing walls to stop falling-object crush injuries.',
        'Facility Managers & Households',
        '2–18 Hours'
      ),
      makeStep(
        'eq-4',
        'structural_terrain',
        'Monitor hillside rockfall & liquefaction corridors',
        `Restrict parking and shelter setup beneath steep cuts or saturated riverbanks across ${landform} where aftershocks can trigger rockslides or liquefaction.`,
        'Geological Survey & Highway Ops',
        '4–24 Hours'
      ),
      makeStep(
        'eq-5',
        'community_readiness',
        'Stage trauma kits, solar lights & open-ground assembly zones',
        'Pre-position pry bars, stretchers, first-aid packs, and portable lighting in open parks away from power lines and glass facades.',
        'Emergency Medical & Rescue Teams',
        '6–24 Hours'
      ),
      makeStep(
        'eq-6',
        'escalation_triggers',
        'Conduct Drop-Cover-Hold & clear-exit readiness drills',
        'Keep hallways/stairwells free of obstacles, brief every family on Drop-Cover-Hold On, and designate open assembly grounds clear of collapsing walls.',
        'Schools, Offices & Community Leaders',
        'Continuous'
      ),
    ],
  },
  windstorm: {
    objective: (loc) =>
      `Prevent wind-borne structural failure, power-grid collapse, and debris impacts across ${loc} ahead of severe gale or cyclonic gusts.`,
    rootMitigation: (landform) =>
      `Reduce aerodynamic uplift and projectile hazards across exposed corridors of ${landform} before peak wind shear arrives.`,
    stopThreshold:
      'Suspend all outdoor work and move into reinforced interior rooms if sustained winds cross 65 km/h or structural roofing begins lifting.',
    steps: (loc, landform) => [
      makeStep(
        'ws-1',
        'immediate_stop',
        'Lock down cranes, scaffolding, billboards & loose sheet metal',
        `Lower construction tower cranes, tie down scaffolding planks, and remove loose tin roofing sheets, signage, and satellite dishes across ${loc}.`,
        'Municipal Building & Site Safety',
        '0–4 Hours'
      ),
      makeStep(
        'ws-2',
        'immediate_stop',
        'Clear hazardous tree limbs near power lines & roadways',
        'Prune dead branches overhanging distribution lines, transformers, and primary ambulance routes before gale gusts snap them onto live conductors.',
        'Utility & Parks Maintenance',
        '2–8 Hours'
      ),
      makeStep(
        'ws-3',
        'structural_terrain',
        'Reinforce shutters, greenhouse frames & boat/port moorings',
        `Brace large glass windows with storm shutters and double-moor fishing boats or ferries along exposed water bodies in ${landform}.`,
        'Marine / Port & Facility Teams',
        '4–18 Hours'
      ),
      makeStep(
        'ws-4',
        'community_readiness',
        'Pre-position backup hospital generators & line-repair crews',
        'Verify 72-hour diesel reserves at hospitals, clinics, and water pumping stations, and stage utility repair trucks outside the highest-gust corridor.',
        'Power Utility & Health Dept',
        '6–24 Hours'
      ),
      makeStep(
        'ws-5',
        'escalation_triggers',
        'Issue road-travel halt for high-profile vehicles & bridges',
        'Restrict tall freight trucks and motorcycles on exposed bridges and open plains when gusts cross 60 km/h to prevent overturn accidents.',
        'Highway Police & Civil Defense',
        'Continuous'
      ),
    ],
  },
  landslide: {
    objective: (loc) =>
      `Stop slope saturation and hillside destabilization above ${loc} before saturated soil and boulders mobilize into a catastrophic mudslide.`,
    rootMitigation: (landform) =>
      `Intercept surface runoff before it infiltrates tension cracks in ${landform} and relieve pore-water pressure inside unstable hillslopes.`,
    stopThreshold:
      'Evacuate toe-of-slope buildings immediately if tension cracks widen, muddy springs burst from the slope base, or trees/poles tilt.',
    steps: (loc, landform) => [
      makeStep(
        'ls-1',
        'immediate_stop',
        'Divert surface runoff away from slope crests & tension cracks',
        `Dig shallow lined interceptor ditches uphill of unstable slopes around ${loc} so rainwater flows around—not into—cracked soil masses.`,
        'Mountain Road & Slope Engineering',
        '0–4 Hours'
      ),
      makeStep(
        'ls-2',
        'immediate_stop',
        'Tarp open hillside fissures & unplug slope weep holes',
        'Cover visible crown cracks with heavy waterproof tarpaulins and clear clogged retaining-wall weep holes to immediately lower internal water pressure.',
        'Civil Defense & Highway Works',
        '2–8 Hours'
      ),
      makeStep(
        'ls-3',
        'structural_terrain',
        'Halt excavation, blasting & heavy-truck vibration at slope toe',
        `Stop all hillside road-cutting, quarrying, and heavy vibratory traffic along ${landform} until groundwater drainage stabilizes.`,
        'District Administration & Mining Control',
        '0–24 Hours'
      ),
      makeStep(
        'ls-4',
        'structural_terrain',
        'Install catch-barriers & clear valley drainage channels',
        'Prevent landslide-dammed lakes by keeping narrow mountain riverbeds clear and deploying gabion/boulder catch fences above key roads.',
        'Irrigation & Alpine Engineering',
        '6–36 Hours'
      ),
      makeStep(
        'ls-5',
        'escalation_triggers',
        'Relocate residents from active slide-path runout zones',
        'Post 24-hour acoustic/visual slope spotters during rain and move families sleeping below steep saturated slopes to safe community centers.',
        'Emergency Authorities & Rescue Units',
        'Continuous'
      ),
    ],
  },
  volcano: {
    objective: (loc) =>
      `Prevent respiratory failure, roof collapse from ash load, and toxic lahar exposure across ${loc} ahead of volcanic ashfall or eruption escalation.`,
    rootMitigation: (landform) =>
      `Protect critical water, air intakes, and valley corridors across ${landform} from heavy ash accumulation and volcanic mudflows (lahars).`,
    stopThreshold:
      'Trigger immediate lahar/exclusion-zone evacuation if seismic tremor swarms intensify, sulfur gas spikes, or ash accumulation crosses 2 cm on roofs.',
    steps: (loc, landform) => [
      makeStep(
        'vl-1',
        'immediate_stop',
        'Enforce exclusion perimeter along volcanic valleys & lahar channels',
        `Close bridges and low river crossings draining volcanic slopes around ${loc} where meltwater and ash rapidly form destructive lahars.`,
        'Geological & Civil Defense',
        '0–3 Hours'
      ),
      makeStep(
        'vl-2',
        'immediate_stop',
        'Cover open drinking-water reservoirs & seal HVAC air intakes',
        'Place waterproof covers over open water cisterns, filter basins, and hospital air-handling units to prevent fine abrasive ash contamination.',
        'Water Utility & Health Facilities',
        '2–8 Hours'
      ),
      makeStep(
        'vl-3',
        'structural_terrain',
        'Prepare safe ash-clearing plans for flat & low-pitch roofs',
        `Wet ash increases roof load dramatically; pre-stage harnesses, shovels, and structural props across ${landform} before ash depth reaches critical weight.`,
        'Public Works & Facility Safety',
        '6–24 Hours'
      ),
      makeStep(
        'vl-4',
        'community_readiness',
        'Distribute N95 masks, goggles & engine air-filter spares',
        'Issue particulate respirators and eye protection to outdoor crews and protect emergency vehicle engines from abrasive volcanic ash ingestion.',
        'Health & Logistics Teams',
        '6–24 Hours'
      ),
      makeStep(
        'vl-5',
        'escalation_triggers',
        'Monitor seismic tremor & ash-plume wind drift continuously',
        'Update downwind alerts every hour and move vulnerable populations out of thick ashfall plumes before roads become impassable.',
        'Volcano Observatory & Rescue Authorities',
        'Continuous'
      ),
    ],
  },
  custom: {
    objective: (loc) =>
      `Contain early hazard triggers and protect critical infrastructure and residents across ${loc} before conditions escalate into a full disaster.`,
    rootMitigation: (landform) =>
      `Stabilize vulnerable terrain corridors across ${landform}, secure lifelines, and maintain rapid emergency escalation readiness.`,
    stopThreshold:
      'Escalate immediately to Emergency Authorities if intensity exceeds 60% or local lifelines (power, water, access roads) show disruption.',
    steps: (loc, landform) => [
      makeStep(
        'cu-1',
        'immediate_stop',
        'Isolate immediate physical hazard source & cordon perimeter',
        `Establish a clear safety perimeter around the detected trigger site in ${loc} and halt non-essential access immediately.`,
        'District Operations & Police',
        '0–2 Hours'
      ),
      makeStep(
        'cu-2',
        'immediate_stop',
        'Safeguard power, water, telecom & hospital lifelines',
        'Switch critical clinics and communications towers to protected backup power and protect water distribution lines from contamination or rupture.',
        'Municipal Utilities',
        '2–6 Hours'
      ),
      makeStep(
        'cu-3',
        'structural_terrain',
        'Reinforce terrain vulnerability across local landforms',
        `Inspect nearby slopes, waterways, and low ground across ${landform} and deploy physical barriers, drainage relief, or stabilization crews.`,
        'Engineering & Disaster Mitigation',
        '4–24 Hours'
      ),
      makeStep(
        'cu-4',
        'community_readiness',
        'Pre-position emergency response kits & clear evacuation routes',
        'Brief neighborhood wardens, stage rescue vehicles at safe staging points, and verify primary + alternate egress roads remain unobstructed.',
        'Civil Defense & Rescue Services',
        '6–24 Hours'
      ),
      makeStep(
        'cu-5',
        'escalation_triggers',
        'Set explicit quantitative trigger thresholds for escalation',
        'Define clear telemetry limits (rain mm/h, wind km/h, seismic M, fire proximity) that automatically transition teams to full evacuation.',
        'Emergency Command Center',
        'Continuous'
      ),
    ],
  },
};

function extractShortTerrainPhrase(landformContext: string, fallbackLoc: string): string {
  const cleaned = landformContext.replace(/\s+/g, ' ').trim().replace(/\.+$/, '');
  if (!cleaned) return fallbackLoc;
  // If a full multi-sentence landform narrative was passed (e.g., "City sits at 33 m ASL ..."),
  // keep just the concise terrain clause or location so mid-sentence instructions read naturally.
  const firstSentence = cleaned.split(/\.\s+/)[0] || cleaned;
  const onMatch = firstSentence.match(/\bon\s+([^.]+)$/i);
  if (onMatch?.[1]) {
    return `${fallbackLoc} (${onMatch[1].trim()})`;
  }
  if (firstSentence.length <= 75) {
    return firstSentence;
  }
  return fallbackLoc;
}

export function buildFallbackPrecautionPlan(
  input: CreateDisasterInput,
  modelLabel = 'Domain Prevention Protocol'
): UpcomingDisasterPlan {
  const now = new Date();
  const tpl = CATEGORY_TEMPLATES[input.category] || CATEGORY_TEMPLATES.custom;
  const loc = input.locationLabel.trim() || `${input.city}, ${input.country}`;
  const rawLandform =
    input.landformContext.trim().replace(/\s+/g, ' ') ||
    'regional slopes, waterways, and alluvial ground';
  const landformSummary = rawLandform.endsWith('.') ? rawLandform : `${rawLandform}.`;
  const shortTerrain = extractShortTerrainPhrase(rawLandform, loc);
  const eta = estimatePreImpactWindow({
    category: input.category,
    leadTime: input.leadTime,
    severity: input.severity,
    now,
  });

  const triggerSuffix = input.triggerNotes.trim()
    ? ` Specific trigger watch: ${input.triggerNotes.trim().replace(/\.+$/, '')}.`
    : '';

  return {
    id: `plan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: input.title.trim(),
    category: input.category,
    locationLabel: loc,
    city: input.city,
    country: input.country,
    lat: input.lat,
    lng: input.lng,
    landformContext: rawLandform,
    leadTime: input.leadTime,
    severity: input.severity,
    triggerNotes: input.triggerNotes.trim(),
    estimatedImpactWindowLabel: eta.windowLabel,
    estimatedImpactHoursMin: eta.minHours,
    estimatedImpactHoursMax: eta.maxHours,
    estimatedImpactTargetIso: eta.targetIso,
    earlyStagePreventability: eta.preventability,
    preventabilitySummary: eta.preventabilitySummary,
    timeline: buildCategoryTimeline(input.category, loc, shortTerrain, eta),
    preventionObjective: `${tpl.objective(loc)}${triggerSuffix}`,
    rootCauseMitigation: `${tpl.rootMitigation(shortTerrain)} Terrain context: ${landformSummary}`,
    stopThresholdSummary: tpl.stopThreshold,
    precautions: tpl.steps(loc, shortTerrain),
    modelLabel,
    createdAtIso: now.toISOString(),
    createdAtUtcLabel: `${now.toISOString().slice(11, 19)} UTC`,
  };
}

export function normalizeDisasterPlan(raw: UpcomingDisasterPlan): UpcomingDisasterPlan {
  if (
    Array.isArray(raw.timeline) &&
    raw.timeline.length > 0 &&
    typeof raw.estimatedImpactWindowLabel === 'string' &&
    typeof raw.estimatedImpactTargetIso === 'string'
  ) {
    return raw;
  }
  const eta = estimatePreImpactWindow({
    category: raw.category,
    leadTime: raw.leadTime || '24 Hours',
    severity: raw.severity || 'WARNING',
    now: new Date(Date.parse(raw.createdAtIso || '') || Date.now()),
  });
  const shortTerrain = extractShortTerrainPhrase(raw.landformContext || '', raw.locationLabel || raw.city);
  return {
    ...raw,
    estimatedImpactWindowLabel: raw.estimatedImpactWindowLabel || eta.windowLabel,
    estimatedImpactHoursMin: raw.estimatedImpactHoursMin || eta.minHours,
    estimatedImpactHoursMax: raw.estimatedImpactHoursMax || eta.maxHours,
    estimatedImpactTargetIso: raw.estimatedImpactTargetIso || eta.targetIso,
    earlyStagePreventability: raw.earlyStagePreventability || eta.preventability,
    preventabilitySummary: raw.preventabilitySummary || eta.preventabilitySummary,
    timeline:
      Array.isArray(raw.timeline) && raw.timeline.length > 0
        ? raw.timeline
        : buildCategoryTimeline(raw.category, raw.locationLabel || raw.city, shortTerrain, eta),
  };
}

export function formatPrecautionProtocolText(plan: UpcomingDisasterPlan): string {
  const normalized = normalizeDisasterPlan(plan);
  const progress = computePrecautionProgress(normalized.precautions);
  const lines: string[] = [
    `ORBITAL RESQ — UPCOMING DISASTER TIMELINE & PRECAUTIONS PROTOCOL`,
    `================================================================`,
    `Disaster Threat: ${normalized.title}`,
    `Category: ${normalized.category.toUpperCase()} | Severity: ${normalized.severity} | Lead Window: ${normalized.leadTime}`,
    `Estimated Time Until Blast / Peak Impact: ${normalized.estimatedImpactWindowLabel}`,
    `Early-Stage Assessment (${normalized.earlyStagePreventability}): ${normalized.preventabilitySummary}`,
    `Target Location: ${normalized.locationLabel} (${normalized.lat.toFixed(4)}, ${normalized.lng.toFixed(4)})`,
    `Landforms & Terrain: ${normalized.landformContext}`,
    `Created: ${normalized.createdAtUtcLabel} | Progress: ${progress.completed}/${progress.total} steps completed (${progress.pct}%)`,
    ``,
    `PRE-DISASTER TIMELINE (EARLY STAGE -> BEFORE BLAST -> FALLBACK):`,
  ];

  normalized.timeline.forEach((entry, idx) => {
    lines.push(`${idx + 1}. [${entry.tMinusLabel}] ${entry.title}`);
    lines.push(`   Early Warning Signs: ${entry.earlyWarningSigns}`);
    lines.push(`   Precaution Before Disaster: ${entry.precautionBeforeDisaster}`);
    lines.push(`   Early-Stage Prevention: ${entry.preventiveIntervention}`);
  });

  lines.push(``);
  lines.push(`HOW TO STOP THIS UPCOMING DISASTER:`);
  lines.push(normalized.preventionObjective);
  lines.push(``);
  lines.push(`ROOT-CAUSE MITIGATION STRATEGY:`);
  lines.push(normalized.rootCauseMitigation);
  lines.push(``);
  lines.push(`WHOLE PRECAUTIONS & STEP-BY-STEP INSTRUCTIONS:`);

  normalized.precautions.forEach((step, idx) => {
    lines.push(
      `${idx + 1}. [${step.completed ? 'DONE' : 'TODO'}] ${step.title} (${step.timeframe} · ${step.responsibleUnit})`
    );
    lines.push(`   ${step.instruction}`);
  });

  lines.push('');
  lines.push(`CRITICAL ESCALATION / EVACUATION THRESHOLD:`);
  lines.push(normalized.stopThresholdSummary);

  return lines.join('\n');
}

export function predictUpcomingDisastersFromContext(params: {
  telemetry: LiveTelemetryPayload | null;
  geoInspection: GeoInspectionResult | null;
  comparison?: DisasterComparisonPayload | null;
  activeAoi: StudyAoi;
  now?: Date;
}): UpcomingDisasterPlan[] {
  const now = params.now ?? new Date();
  const { telemetry, geoInspection, comparison, activeAoi } = params;
  const city = geoInspection?.city || activeAoi.city;
  const country = geoInspection?.country || activeAoi.country;
  const loc = `${city}, ${country}`;
  const lat = geoInspection?.lat ?? telemetry?.center.lat ?? activeAoi.center.lat;
  const lng = geoInspection?.lng ?? telemetry?.center.lng ?? activeAoi.center.lng;
  const landformContext =
    geoInspection?.landformNarrative ||
    `${activeAoi.defaultLandform} (${lat.toFixed(2)}°, ${lng.toFixed(2)}°)`;

  const features = geoInspection?.features || [];
  const hasMountain = features.some((f) => f.kind === 'mountain') || (geoInspection?.slopeDeg ?? 0) >= 2.2;
  const hasWaterBasin = features.some((f) => f.kind === 'river' || f.kind === 'lake');
  const nearestMountainName = features.find((f) => f.kind === 'mountain')?.name;
  const nearestWaterName = features.find((f) => f.kind === 'river' || f.kind === 'lake')?.name;

  const floodPct = telemetry?.floodPossibilityPct ?? 18;
  const fireScore = telemetry?.fireRiskScore ?? 24;
  const firePct = telemetry?.wildfirePossibilityPct ?? 20;
  const rainMm = telemetry?.rainfallTotalMm ?? 0;
  const gusts = telemetry?.windGustsKmh ?? 18;
  const wind = telemetry?.windSpeedKmh ?? 10;
  const humidity = telemetry?.humidityPct ?? 45;
  const quakePct = telemetry?.earthquakeRiskPct ?? 14;
  const volcPct = telemetry?.volcanoRiskPct ?? 8;
  const nearestQuakeKm = telemetry?.nearestQuakeKm ?? null;
  const nearestQuakeMag = telemetry?.nearestQuakeMag ?? null;
  const nearestVolcKm = telemetry?.nearestVolcanoKm ?? null;
  const nearbyFires = telemetry?.nearbyFireCount ?? 0;

  interface Candidate {
    category: UpcomingDisasterCategory;
    confidence: number;
    title: string;
    severity: 'ADVISORY' | 'WARNING' | 'EMERGENCY';
    leadTime: string;
    reason: string;
    triggerNotes: string;
  }

  const floodConfidence = Math.min(
    96,
    Math.max(
      18,
      Math.round(floodPct * 0.8 + Math.min(35, rainMm * 0.7) + (hasWaterBasin ? 16 : 4))
    )
  );
  const fireConfidence = Math.min(
    96,
    Math.max(
      16,
      Math.round(
        fireScore * 0.75 +
          firePct * 0.25 +
          (humidity <= 25 ? 16 : humidity <= 40 ? 8 : 0) +
          (nearbyFires > 0 ? 18 : 0)
      )
    )
  );
  const quakeConfidence = Math.min(
    95,
    Math.max(
      15,
      Math.round(
        quakePct * 0.85 +
          (nearestQuakeMag && nearestQuakeMag >= 4.2 ? 24 : nearestQuakeMag ? 10 : 0) +
          (nearestQuakeKm !== null && nearestQuakeKm < 250 ? 15 : 0)
      )
    )
  );
  const volcConfidence = Math.min(
    94,
    Math.max(
      12,
      Math.round(
        volcPct * 0.9 +
          (nearestVolcKm !== null && nearestVolcKm < 450 ? 32 : nearestVolcKm !== null ? 10 : 0) +
          (hasMountain && quakePct >= 22 ? 18 : 0)
      )
    )
  );
  const windConfidence = Math.min(
    95,
    Math.max(14, Math.round(gusts * 1.15 + wind * 0.6 + (telemetry && telemetry.pressureHpa <= 1006 ? 16 : 0)))
  );
  const landslideConfidence = Math.min(
    93,
    Math.max(
      14,
      Math.round(
        (hasMountain ? 26 : 6) +
          Math.min(35, rainMm * 0.65) +
          (geoInspection ? Math.min(24, geoInspection.slopeDeg * 4) : 4) +
          quakePct * 0.35
      )
    )
  );

  const candidates: Candidate[] = [
    {
      category: 'flood',
      confidence: floodConfidence,
      title: nearestWaterName
        ? `${nearestWaterName} Flash Surge & Basin Overflow Risk`
        : `${city} Channel Surge & Basin Flood Risk`,
      severity: floodConfidence >= 68 ? 'EMERGENCY' : floodConfidence >= 42 ? 'WARNING' : 'ADVISORY',
      leadTime: floodConfidence >= 68 ? 'Immediate (0–6h)' : floodConfidence >= 42 ? '24 Hours' : '48–72 Hours',
      reason: `Auto-predicted from ${floodPct}% flood index, ${rainMm} mm 17-day rain${
        nearestWaterName ? `, and proximity to ${nearestWaterName}` : ''
      }.`,
      triggerNotes: `Flood index ${floodPct}%, rain ${rainMm} mm${
        nearestWaterName ? `, adjacent basin ${nearestWaterName}` : ''
      }`,
    },
    {
      category: 'wildfire',
      confidence: fireConfidence,
      title: `${city} Dry-Fuel & Wind Ignition Risk`,
      severity: fireConfidence >= 68 ? 'EMERGENCY' : fireConfidence >= 42 ? 'WARNING' : 'ADVISORY',
      leadTime: fireConfidence >= 68 ? 'Immediate (0–6h)' : fireConfidence >= 42 ? '24 Hours' : '48–72 Hours',
      reason: `Auto-predicted from Fire Risk ${fireScore}/100 (${humidity}% humidity, ${gusts} km/h gusts${
        nearbyFires > 0 ? `, ${nearbyFires} EONET hot spots` : ''
      }).`,
      triggerNotes: `Fire Weather ${fireScore}/100, RH ${humidity}%, wind gusts ${gusts} km/h`,
    },
    {
      category: 'earthquake',
      confidence: quakeConfidence,
      title: `${city} Seismic Tremor & Aftershock Stress Risk`,
      severity: quakeConfidence >= 68 ? 'EMERGENCY' : quakeConfidence >= 42 ? 'WARNING' : 'ADVISORY',
      leadTime: quakeConfidence >= 68 ? 'Immediate (0–6h)' : quakeConfidence >= 42 ? '24 Hours' : '48–72 Hours',
      reason: `Auto-predicted from ${quakePct}% seismic index${
        nearestQuakeMag ? `, recent M${nearestQuakeMag} event (${nearestQuakeKm ?? '--'} km away)` : ''
      }.`,
      triggerNotes: `Seismic index ${quakePct}%${nearestQuakeMag ? `, M${nearestQuakeMag} nearby` : ''}`,
    },
    {
      category: 'volcano',
      confidence: volcConfidence,
      title: `${city} Volcanic Ash, Vent & Lahar Precursor Watch`,
      severity: volcConfidence >= 66 ? 'EMERGENCY' : volcConfidence >= 38 ? 'WARNING' : 'ADVISORY',
      leadTime: volcConfidence >= 66 ? 'Immediate (0–6h)' : volcConfidence >= 38 ? '24 Hours' : '7 Days',
      reason: `Auto-predicted from ${volcPct}% volcanic index${
        nearestVolcKm !== null ? `, active EONET volcanic zone (${nearestVolcKm} km)` : ''
      }${nearestMountainName ? ` & ${nearestMountainName} ridge` : ''}.`,
      triggerNotes: `Volcanic risk ${volcPct}%${
        nearestVolcKm !== null ? `, volcano at ${nearestVolcKm} km` : ''
      }`,
    },
    {
      category: 'windstorm',
      confidence: windConfidence,
      title: `${city} Severe Gale & Wind-Shear Corridor Risk`,
      severity: windConfidence >= 68 ? 'EMERGENCY' : windConfidence >= 45 ? 'WARNING' : 'ADVISORY',
      leadTime: windConfidence >= 68 ? 'Immediate (0–6h)' : '24 Hours',
      reason: `Auto-predicted from ${wind} km/h surface wind and ${gusts} km/h gusts${
        telemetry ? ` (${telemetry.pressureHpa} hPa)` : ''
      }.`,
      triggerNotes: `Surface wind ${wind} km/h, gusts ${gusts} km/h`,
    },
    {
      category: 'landslide',
      confidence: landslideConfidence,
      title: nearestMountainName
        ? `${nearestMountainName} Slope Saturation & Slide Risk`
        : `${city} Escarpment & Slope Failure Risk`,
      severity: landslideConfidence >= 66 ? 'EMERGENCY' : landslideConfidence >= 40 ? 'WARNING' : 'ADVISORY',
      leadTime: landslideConfidence >= 66 ? 'Immediate (0–6h)' : '24 Hours',
      reason: `Auto-predicted from ${geoInspection?.slopeDeg ?? 0}° terrain slope${
        nearestMountainName ? ` on ${nearestMountainName}` : ''
      } and ${rainMm} mm rainfall.`,
      triggerNotes: `Slope ${geoInspection?.slopeDeg ?? 0}°, rain ${rainMm} mm, seismic ${quakePct}%`,
    },
  ];

  // Prioritize dominant telemetry + recent comparison hazard context, returning top 3 distinct predictions
  const sorted = [...candidates].sort((a, b) => b.confidence - a.confidence).slice(0, 3);

  const compNote = comparison?.mostRecentRegional
    ? ` Recent nearby hazard: ${comparison.mostRecentRegional.title} (${comparison.mostRecentRegional.relativeTime}).`
    : '';

  return sorted.map((c, idx) => {
    const basePlan = buildFallbackPrecautionPlan(
      {
        title: c.title,
        category: c.category,
        locationLabel: loc,
        city,
        country,
        lat,
        lng,
        landformContext,
        leadTime: c.leadTime,
        severity: c.severity,
        triggerNotes: `${c.triggerNotes}.${compNote}`.trim(),
      },
      'Autonomous Hazard Predictor'
    );

    return {
      ...basePlan,
      id: `auto-${c.category}-${Math.round(lat * 100)}-${Math.round(lng * 100)}-${idx}`,
      isAutoPredicted: true,
      predictionConfidencePct: c.confidence,
      predictionReason: c.reason,
      createdAtIso: now.toISOString(),
      createdAtUtcLabel: `${now.toISOString().slice(11, 19)} UTC`,
    };
  });
}
