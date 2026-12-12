import test from 'node:test';
import assert from 'node:assert/strict';
import {
  haversineKm,
  degToCardinal,
  computeBeaufort,
  computeFireWeatherScore,
  computeMultiHazardComposite,
  classifyLandformFromElevationAndFeatures,
  formatComparisonDelta,
  determineMostRecentDisaster,
  normalizeLongitude,
  normalizeMapCoords,
} from './hazardMath';

test('normalizeLongitude and normalizeMapCoords keep points inside single-world bounds', () => {
  assert.equal(normalizeLongitude(200), -160);
  assert.equal(normalizeLongitude(-200), 160);
  assert.equal(normalizeLongitude(180), 180);
  const clamped = normalizeMapCoords(92, 430);
  assert.equal(clamped.lat, 85);
  assert.equal(clamped.lng, 70);
});

test('haversineKm calculates approximate distance between Sukkur and Lahore', () => {
  const dist = haversineKm(27.7244, 68.8228, 31.5204, 74.3587);
  assert.ok(dist > 670 && dist < 710, `Expected ~688 km, got ${dist}`);
});

test('degToCardinal maps angles cleanly', () => {
  assert.equal(degToCardinal(0), 'N');
  assert.equal(degToCardinal(90), 'E');
  assert.equal(degToCardinal(180), 'S');
  assert.equal(degToCardinal(340), 'NNW');
});

test('computeBeaufort classifies surface winds accurately', () => {
  assert.equal(computeBeaufort(4).scale, 1);
  assert.equal(computeBeaufort(4).label, 'Light Air');
  assert.equal(computeBeaufort(55).scale, 7);
});

test('computeFireWeatherScore scales with temperature, low humidity, and wind', () => {
  const cool = computeFireWeatherScore(12, 75, 5, 8);
  const hotDryWindy = computeFireWeatherScore(42, 12, 38, 56);
  assert.ok(hotDryWindy.score > cool.score);
  assert.equal(cool.tier, 'LOW');
  assert.ok(hotDryWindy.tier === 'VERY HIGH' || hotDryWindy.tier === 'EXTREME');
});

test('computeMultiHazardComposite produces bounded percentages and dominant factor', () => {
  const res = computeMultiHazardComposite({
    fireScore: 19,
    rainfallTotalMm: 8.8,
    maxDailyRainMm: 4.1,
    nearestQuakeMag: 4.3,
    nearestQuakeKm: 320,
    nearestVolcanoKm: 5586,
    nearbyFireCount: 0,
  });
  assert.ok(res.disasterPossibilityPct >= 5 && res.disasterPossibilityPct <= 100);
  assert.ok(res.floodPossibilityPct >= 4 && res.floodPossibilityPct <= 100);
  assert.ok(res.dominantFactor.length > 0);
});

test('classifyLandformFromElevationAndFeatures differentiates mountains, lakes, rivers, and grounds', () => {
  assert.equal(
    classifyLandformFromElevationAndFeatures(3100, 18, false, false, true),
    'High Mountain Range & Alpine Ridge'
  );
  assert.equal(
    classifyLandformFromElevationAndFeatures(42, 1.2, true, false, false),
    'Lake Basin & Depression Ground'
  );
  assert.equal(
    classifyLandformFromElevationAndFeatures(58, 0.8, false, true, false),
    'Riverine Floodplain & Alluvial Ground'
  );
  assert.equal(
    classifyLandformFromElevationAndFeatures(12, 0.5, false, false, false),
    'Coastal Delta & Low-Lying Estuarine Ground'
  );
});

test('formatComparisonDelta handles increases, decreases, and zero baselines', () => {
  assert.deepEqual(formatComparisonDelta(15, 10), { deltaPct: 50, trend: 'up' });
  assert.deepEqual(formatComparisonDelta(5, 10), { deltaPct: -50, trend: 'down' });
  assert.deepEqual(formatComparisonDelta(4, 0), { deltaPct: 100, trend: 'up' });
  assert.deepEqual(formatComparisonDelta(0, 0), { deltaPct: 0, trend: 'flat' });
});

test('determineMostRecentDisaster selects the latest chronological event', () => {
  const picked = determineMostRecentDisaster([
    { id: '1', dateIso: '2026-09-10T12:00:00Z' },
    { id: '2', dateIso: '2026-12-08T18:30:00Z' },
    { id: '3', dateIso: '2026-11-15T06:00:00Z' },
  ]);
  assert.equal(picked?.id, '2');
  assert.equal(determineMostRecentDisaster([]), null);
});
