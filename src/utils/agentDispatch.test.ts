import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBriefIncidentPacket,
  buildDispatchLogEntry,
  determineEmergencySeverity,
  selectTargetAgencies,
} from './agentDispatch.ts';
import type { GeoInspectionResult, LiveTelemetryPayload } from '../types/orbital.ts';

function makeTelemetry(overrides: Partial<LiveTelemetryPayload> = {}): LiveTelemetryPayload {
  return {
    fetchedAtIso: '2026-12-11T20:00:00.000Z',
    center: { lat: 26.85, lng: 68.15 },
    windSpeedKmh: 12,
    windGustsKmh: 22,
    windDirectionDeg: 310,
    windCardinal: 'NW',
    beaufortScale: 3,
    beaufortLabel: 'Gentle Breeze',
    temperatureC: 24,
    humidityPct: 50,
    pressureHpa: 1012,
    fireRiskScore: 22,
    fireRiskTier: 'LOW',
    vpdKpa: 1.2,
    spreadIndex: 1.8,
    rainfallTotalMm: 14,
    maxDailyRainMm: 6,
    rainDaysOver20Mm: 0,
    floodPossibilityPct: 16,
    wildfirePossibilityPct: 18,
    earthquakeRiskPct: 5,
    volcanoRiskPct: 1,
    disasterPossibilityPct: 18,
    dominantFactor: 'Wildfire & Thermal (18%)',
    windSectors: [],
    dailyRain: [],
    hourlyWind: [],
    fires: [],
    volcanoes: [],
    stormsAndFloods: [],
    quakes: [],
    nearestFireKm: 800,
    nearestQuakeMag: 4.1,
    nearestQuakeKm: 420,
    nearestVolcanoKm: 5400,
    nearbyFireCount: 0,
    ...overrides,
  };
}

const sampleGeo: GeoInspectionResult = {
  lat: 26.85,
  lng: 68.15,
  city: 'Dadu',
  country: 'Pakistan',
  adminRegion: 'Sindh',
  elevationM: 42,
  slopeDeg: 0.8,
  landformClass: 'Alluvial River & Lake Basin',
  landformNarrative: 'Dadu, Pakistan sits near the Indus River and Manchar Lake.',
  estimatedSarDeltaDb: -3.4,
  sarStatus: 'Low-Elevation Water/Floodplain Basin',
  features: [
    {
      id: 'riv-1',
      name: 'Indus River',
      kind: 'river',
      subType: 'Major River',
      lat: 26.75,
      lng: 68.02,
      distanceKm: 18,
      description: 'Major river corridor',
    },
    {
      id: 'mtn-1',
      name: 'Kirthar Range',
      kind: 'mountain',
      subType: 'Mountain Range',
      lat: 26.9,
      lng: 67.2,
      elevationM: 2100,
      distanceKm: 95,
      description: 'Western mountain escarpment',
    },
  ],
  source: 'Open-Meteo + OSM',
};

test('routine telemetry does not trigger emergency authorities but shares to hazard-matched departments', () => {
  const telemetry = makeTelemetry();
  const severity = determineEmergencySeverity(telemetry, false);
  assert.equal(severity.isEmergency, false);
  assert.equal(severity.severityLevel, 'ROUTINE');

  const agencies = selectTargetAgencies(telemetry, sampleGeo, severity);
  assert.ok(agencies.some((a) => a.category === 'hydrology_flood'));
  assert.ok(agencies.some((a) => a.category === 'meteorology_wind'));
  assert.ok(agencies.some((a) => a.category === 'terrain_basin'));
  assert.equal(agencies.some((a) => a.isEmergencyAuthority), false);
});

test('high flood intensity automatically escalates to Emergency Authorities', () => {
  const telemetry = makeTelemetry({
    floodPossibilityPct: 72,
    disasterPossibilityPct: 68,
    rainfallTotalMm: 145,
    maxDailyRainMm: 78,
    dominantFactor: 'Flood & Extreme Runoff (72%)',
  });

  const packet = buildBriefIncidentPacket({
    telemetry,
    geoInspection: sampleGeo,
    regionName: 'Lower Indus / Sindh Basin',
    now: new Date('2026-12-11T21:15:00.000Z'),
  });

  assert.equal(packet.isEmergency, true);
  assert.equal(packet.severityLevel, 'EMERGENCY');
  assert.equal(packet.intensityScore, 72);
  assert.equal(packet.location.city, 'Dadu');
  assert.equal(packet.location.country, 'Pakistan');
  assert.ok(packet.generatedAtUtcLabel.includes('2026-12-11 21:15:00 UTC'));
  assert.ok(packet.briefNarrative.includes('Dadu, Pakistan'));
  assert.ok(packet.briefNarrative.includes('72%'));

  const emergencyAuths = packet.targetAgencies.filter((a) => a.isEmergencyAuthority);
  assert.ok(emergencyAuths.length >= 3);
  assert.ok(emergencyAuths.some((a) => a.name.includes('NDMA')));
});

test('operator emergency override forces emergency escalation even during routine readings', () => {
  const telemetry = makeTelemetry();
  const packet = buildBriefIncidentPacket({
    telemetry,
    geoInspection: sampleGeo,
    regionName: 'Lower Indus / Sindh Basin',
    forceEmergency: true,
    now: new Date('2026-12-11T21:30:00.000Z'),
  });

  assert.equal(packet.isEmergency, true);
  assert.equal(packet.severityLevel, 'EMERGENCY');
  assert.ok(packet.intensityScore >= 75);
  assert.ok(packet.targetAgencies.some((a) => a.isEmergencyAuthority));

  const logEntry = buildDispatchLogEntry(packet, 'emergency_escalation');
  assert.equal(logEntry.isEmergency, true);
  assert.ok(logEntry.emergencyAuthorityCount >= 3);
  assert.ok(logEntry.relatedDepartmentCount >= 3);
  assert.equal(logEntry.cityCountry, 'Dadu, Pakistan');
});
