import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFormattedReportPacket } from './reportPdf';
import { STUDY_AOIS } from '../data/pakistanBaseline';

test('buildFormattedReportPacket structures telemetry, Team RASH roster, and hackathon banner', () => {
  const packet = buildFormattedReportPacket({
    activeAoi: STUDY_AOIS[0],
    telemetry: {
      fetchedAtIso: '2026-12-12T10:00:00Z',
      center: { lat: 27.7, lng: 68.8 },
      windSpeedKmh: 18,
      windGustsKmh: 30,
      windDirectionDeg: 210,
      windCardinal: 'SSW',
      beaufortScale: 3,
      beaufortLabel: 'Gentle Breeze',
      temperatureC: 26,
      humidityPct: 45,
      pressureHpa: 1011,
      fireRiskScore: 34,
      fireRiskTier: 'MODERATE',
      vpdKpa: 1.8,
      spreadIndex: 2.1,
      rainfallTotalMm: 64,
      maxDailyRainMm: 28,
      rainDaysOver20Mm: 1,
      floodPossibilityPct: 44,
      wildfirePossibilityPct: 29,
      earthquakeRiskPct: 12,
      volcanoRiskPct: 1,
      disasterPossibilityPct: 44,
      dominantFactor: 'Flood & Rainfall Saturation (44%)',
      windSectors: [],
      dailyRain: [],
      hourlyWind: [],
      fires: [],
      volcanoes: [],
      stormsAndFloods: [],
      quakes: [],
      nearestFireKm: null,
      nearestQuakeMag: 4.1,
      nearestQuakeKm: 180,
      nearestVolcanoKm: null,
      nearbyFireCount: 0,
    },
    geoInspection: null,
    comparison: null,
    latestBriefReport: null,
    dispatches: [],
    preventionPlans: [],
  });

  assert.equal(packet.projectBanner, 'Project of Team RASH for GDG ISB Hackathon');
  assert.equal(packet.telemetryRows.length, 7);
  assert.ok(packet.telemetryRows[0].value.includes('44%'));
  assert.equal(packet.teamRoster.length, 4);
  assert.equal(packet.teamRoster[0].name, 'Muhammad Rumaan');
  assert.ok(packet.teamRoster.some((m) => m.name === 'Hussain Muhammad'));
  assert.ok(packet.teamRoster.some((m) => m.name === 'Arrosh'));
  assert.ok(packet.teamRoster.some((m) => m.name === 'Somia'));
});
