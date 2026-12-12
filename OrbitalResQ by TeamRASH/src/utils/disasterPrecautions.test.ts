import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFallbackPrecautionPlan,
  computePrecautionProgress,
  estimatePreImpactWindow,
  formatCountdownRemaining,
  formatPrecautionProtocolText,
  normalizeDisasterPlan,
  predictUpcomingDisastersFromContext,
  validateUpcomingDisasterInput,
} from './disasterPrecautions.ts';

test('validateUpcomingDisasterInput catches missing title or location', () => {
  assert.ok(validateUpcomingDisasterInput({ title: '', locationLabel: 'Dadu, Pakistan' }));
  assert.ok(validateUpcomingDisasterInput({ title: 'Monsoon Flood', locationLabel: '   ' }));
  assert.equal(validateUpcomingDisasterInput({ title: 'Monsoon Flood', locationLabel: 'Dadu, Pakistan' }), null);
});

test('buildFallbackPrecautionPlan creates complete phased precautions grounded in location and landforms', () => {
  const plan = buildFallbackPrecautionPlan({
    title: 'Lake Manchar Overflow Surge',
    category: 'flood',
    locationLabel: 'Dadu, Pakistan',
    city: 'Dadu',
    country: 'Pakistan',
    lat: 26.43,
    lng: 67.68,
    landformContext: 'Lake Manchar Depression, Kirthar Piedmont & Alluvial Ground',
    leadTime: '24 Hours',
    severity: 'WARNING',
    triggerNotes: 'Heavy runoff entering from Kirthar Range torrents',
  });

  assert.ok(plan.precautions.length >= 6);
  assert.ok(plan.preventionObjective.includes('Dadu, Pakistan'));
  assert.ok(plan.rootCauseMitigation.includes('Lake Manchar Depression'));
  assert.equal(plan.precautions.some((s) => s.phase === 'immediate_stop'), true);
  assert.equal(plan.precautions.some((s) => s.phase === 'escalation_triggers'), true);
  assert.equal(plan.timeline.length, 4);
  assert.equal(plan.earlyStagePreventability, 'PREVENTABLE_NOW');
  assert.ok(plan.estimatedImpactWindowLabel.includes('Hours until peak surge'));

  const longNarrativePlan = buildFallbackPrecautionPlan({
    title: 'Indus Flood Surge',
    category: 'flood',
    locationLabel: 'Sehwan Taluka, Pakistan',
    city: 'Sehwan Taluka',
    country: 'Pakistan',
    lat: 26.43,
    lng: 67.68,
    landformContext:
      'Sehwan Taluka, Pakistan sits at 33 m ASL (0° terrain slope) on lake basin & depression ground. Mountains: Kirthar Range (2097 m, 68 km away).',
    leadTime: '24 Hours',
    severity: 'WARNING',
    triggerNotes: '',
  });
  assert.equal(longNarrativePlan.rootCauseMitigation.includes('..'), false);
  assert.equal(longNarrativePlan.precautions.some((s) => s.instruction.includes('..')), false);
  assert.ok(longNarrativePlan.precautions[1].instruction.includes('lake basin & depression ground'));
});

test('estimatePreImpactWindow and volcano timeline provide blast ETA and early-stage precautions', () => {
  const fixedNow = new Date('2026-12-12T00:00:00.000Z');
  const eta = estimatePreImpactWindow({
    category: 'volcano',
    leadTime: '24 Hours',
    severity: 'WARNING',
    now: fixedNow,
  });
  assert.ok(eta.minHours < eta.maxHours);
  assert.ok(eta.windowLabel.includes('eruption / blast window'));
  assert.equal(eta.preventability, 'PARTIAL_CONTAINMENT');
  assert.ok(formatCountdownRemaining(eta.targetIso, fixedNow.getTime()).includes('remaining'));
  assert.equal(
    formatCountdownRemaining(eta.targetIso, Date.parse(eta.targetIso) + 60000),
    'Impact Window Reached'
  );

  const volPlan = buildFallbackPrecautionPlan({
    title: 'Volcanic Tremor & Sulfur Vent Surge',
    category: 'volcano',
    locationLabel: 'Koh-i-Sultan, Pakistan',
    city: 'Nok Kundi',
    country: 'Pakistan',
    lat: 29.11,
    lng: 62.78,
    landformContext: 'Volcanic Caldera & Arid Basin',
    leadTime: '24 Hours',
    severity: 'WARNING',
    triggerNotes: 'Harmonic tremors and SO2 steam vent spike',
  });
  assert.equal(volPlan.timeline.length, 4);
  assert.equal(volPlan.timeline[0].stage, 'early_precursor');
  assert.equal(volPlan.timeline[0].canPreventAtThisStage, true);
  assert.equal(volPlan.timeline[2].stage, 'pre_blast_cutoff');
});

test('predictUpcomingDisastersFromContext automatically predicts ranked disasters and timelines', () => {
  const plans = predictUpcomingDisastersFromContext({
    telemetry: {
      fetchedAtIso: '2026-12-12T00:00:00.000Z',
      center: { lat: 26.43, lng: 67.68 },
      windSpeedKmh: 18,
      windGustsKmh: 36,
      windDirectionDeg: 270,
      windCardinal: 'W',
      beaufortScale: 3,
      beaufortLabel: 'Gentle Breeze',
      temperatureC: 34,
      humidityPct: 18,
      pressureHpa: 1009,
      fireRiskScore: 68,
      fireRiskTier: 'HIGH',
      vpdKpa: 2.8,
      spreadIndex: 62,
      rainfallTotalMm: 52,
      maxDailyRainMm: 28,
      rainDaysOver20Mm: 1,
      floodPossibilityPct: 71,
      wildfirePossibilityPct: 64,
      earthquakeRiskPct: 22,
      volcanoRiskPct: 10,
      disasterPossibilityPct: 71,
      dominantFactor: 'Flood Surge',
      windSectors: [],
      dailyRain: [],
      hourlyWind: [],
      fires: [],
      volcanoes: [],
      stormsAndFloods: [],
      quakes: [],
      nearestFireKm: null,
      nearestQuakeMag: null,
      nearestQuakeKm: null,
      nearestVolcanoKm: null,
      nearbyFireCount: 0,
    },
    geoInspection: {
      lat: 26.43,
      lng: 67.68,
      city: 'Sehwan Taluka',
      country: 'Pakistan',
      adminRegion: 'Sindh',
      elevationM: 33,
      slopeDeg: 0.4,
      landformClass: 'Lake Basin',
      landformNarrative: 'Sehwan Taluka sits near Lake Manchar basin.',
      estimatedSarDeltaDb: -2.1,
      sarStatus: 'Surface Water Expansion',
      features: [
        {
          id: 'l1',
          name: 'Lake Manchar',
          kind: 'lake',
          subType: 'Lake Basin',
          lat: 26.42,
          lng: 67.65,
          distanceKm: 4,
          description: 'Shallow basin',
        },
      ],
      source: 'OSM',
    },
    activeAoi: {
      id: 'dadu-manchar',
      name: 'Dadu & Lake Manchar',
      city: 'Dadu',
      country: 'Pakistan',
      regionLabel: 'Sindh',
      description: 'Lake basin',
      center: { lat: 26.43, lng: 67.68 },
      zoom: 9,
      bounds: { south: 25.8, west: 67.1, north: 27.0, east: 68.3 },
      candidateAreaKm2: 500,
      baselineScenes: 10,
      comparisonScenes: 12,
      rainfallHistoricalMm: 300,
      defaultLandform: 'Lake Basin',
    },
  });

  assert.equal(plans.length, 3);
  assert.equal(plans[0].isAutoPredicted, true);
  assert.equal(plans[0].category, 'flood');
  assert.ok((plans[0].predictionConfidencePct ?? 0) >= 60);
  assert.ok(plans[0].predictionReason && plans[0].predictionReason.includes('Lake Manchar'));
  assert.equal(plans[0].timeline.length, 4);
  assert.equal(plans[1].category, 'wildfire');
});

test('computePrecautionProgress, normalizeDisasterPlan, and formatPrecautionProtocolText work accurately', () => {
  const plan = buildFallbackPrecautionPlan({
    title: 'Foothill Brush Ignition',
    category: 'wildfire',
    locationLabel: 'Duki Tehsil, Pakistan',
    city: 'Duki Tehsil',
    country: 'Pakistan',
    lat: 30.375,
    lng: 69.345,
    landformContext: 'Foothills & Highland Ground',
    leadTime: '6 Hours',
    severity: 'EMERGENCY',
    triggerNotes: 'Gusts 35 km/h with 17% RH',
  });

  const initial = computePrecautionProgress(plan.precautions);
  assert.equal(initial.completed, 0);
  assert.equal(initial.pct, 0);

  plan.precautions[0].completed = true;
  plan.precautions[1].completed = true;
  const updated = computePrecautionProgress(plan.precautions);
  assert.equal(updated.completed, 2);
  assert.equal(updated.pct, Math.round((2 / plan.precautions.length) * 100));

  // Verify legacy plan missing timeline gets backfilled cleanly
  const legacyPlan = { ...plan, timeline: [] as any, estimatedImpactWindowLabel: '' };
  const normalized = normalizeDisasterPlan(legacyPlan);
  assert.equal(normalized.timeline.length, 4);
  assert.ok(normalized.estimatedImpactWindowLabel.length > 0);

  const exported = formatPrecautionProtocolText(plan);
  assert.ok(exported.includes('PRE-DISASTER TIMELINE'));
  assert.ok(exported.includes('HOW TO STOP THIS UPCOMING DISASTER'));
  assert.ok(exported.includes('[DONE]'));
});
