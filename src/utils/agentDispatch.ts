import type {
  AgencyRecipient,
  AgentBriefReport,
  DisasterComparisonPayload,
  DispatchDeliveryReceipt,
  DispatchLogEntry,
  GeoInspectionResult,
  LiveTelemetryPayload,
  SeverityLevel,
} from '../types/orbital.ts';

export interface SeverityEvaluation {
  intensityScore: number;
  severityLevel: SeverityLevel;
  isEmergency: boolean;
  emergencyReason: string | null;
}

export function determineEmergencySeverity(
  telemetry: LiveTelemetryPayload,
  forceEmergency = false
): SeverityEvaluation {
  const seismicCloseStrong =
    telemetry.nearestQuakeMag !== null &&
    telemetry.nearestQuakeKm !== null &&
    telemetry.nearestQuakeMag >= 5.0 &&
    telemetry.nearestQuakeKm <= 300;

  const severeFlood = telemetry.floodPossibilityPct >= 60 || telemetry.maxDailyRainMm >= 65;
  const severeFire =
    telemetry.fireRiskScore >= 65 ||
    telemetry.fireRiskTier === 'VERY HIGH' ||
    telemetry.fireRiskTier === 'EXTREME';
  const severeWind = telemetry.windGustsKmh >= 70 || telemetry.windSpeedKmh >= 50;
  const highComposite = telemetry.disasterPossibilityPct >= 55;

  const emergencyTriggers: string[] = [];
  if (forceEmergency) emergencyTriggers.push('Operator Emergency Authority Escalation');
  if (highComposite) emergencyTriggers.push(`Composite disaster intensity ${telemetry.disasterPossibilityPct}% >= 55%`);
  if (severeFlood) emergencyTriggers.push(`Critical flood/runoff threat (${telemetry.floodPossibilityPct}%)`);
  if (severeFire) emergencyTriggers.push(`Severe fire danger (${telemetry.fireRiskScore}/100 ${telemetry.fireRiskTier})`);
  if (seismicCloseStrong) {
    emergencyTriggers.push(
      `Significant M${telemetry.nearestQuakeMag?.toFixed(1)} earthquake within ${telemetry.nearestQuakeKm} km`
    );
  }
  if (severeWind) emergencyTriggers.push(`Severe wind gusts ${telemetry.windGustsKmh} km/h`);

  const intensityScore = Math.max(
    telemetry.disasterPossibilityPct,
    telemetry.floodPossibilityPct,
    Math.round(telemetry.fireRiskScore * 0.9),
    forceEmergency ? Math.max(75, telemetry.disasterPossibilityPct) : 0
  );

  const isEmergency = emergencyTriggers.length > 0;
  let severityLevel: SeverityLevel = 'ROUTINE';
  if (isEmergency) {
    severityLevel = 'EMERGENCY';
  } else if (
    intensityScore >= 38 ||
    telemetry.floodPossibilityPct >= 40 ||
    telemetry.fireRiskScore >= 45 ||
    telemetry.windGustsKmh >= 45
  ) {
    severityLevel = 'WARNING';
  } else if (
    intensityScore >= 25 ||
    telemetry.floodPossibilityPct >= 28 ||
    telemetry.fireRiskScore >= 30 ||
    telemetry.nearbyFireCount > 0
  ) {
    severityLevel = 'ADVISORY';
  }

  return {
    intensityScore: Math.min(100, Math.max(0, Math.round(intensityScore))),
    severityLevel,
    isEmergency,
    emergencyReason: isEmergency ? emergencyTriggers.join(' · ') : null,
  };
}

export function selectTargetAgencies(
  telemetry: LiveTelemetryPayload,
  geoInspection: GeoInspectionResult | null,
  severity: SeverityEvaluation
): AgencyRecipient[] {
  const recipients: AgencyRecipient[] = [];
  const city = geoInspection?.city || 'Target Sector';
  const country = geoInspection?.country || 'International';
  const elevationM = geoInspection?.elevationM ?? 60;
  const hasRiverOrLake = Boolean(
    geoInspection?.features.some((f) => f.kind === 'river' || f.kind === 'lake')
  );
  const hasMountain = Boolean(
    geoInspection?.features.some((f) => f.kind === 'mountain' && f.distanceKm <= 150)
  );
  const priority: AgencyRecipient['priority'] = severity.isEmergency
    ? 'EMERGENCY'
    : severity.severityLevel === 'WARNING'
    ? 'ELEVATED'
    : 'STANDARD';

  // 1. Hydrology & Flood Department
  if (
    telemetry.floodPossibilityPct >= 10 ||
    telemetry.rainfallTotalMm >= 10 ||
    hasRiverOrLake ||
    elevationM <= 95
  ) {
    recipients.push({
      id: 'dept-hydrology-flood',
      name: 'Flood Forecasting & Hydrology Authority',
      department: `${country} Irrigation, River Basin & Flood Control Dept`,
      category: 'hydrology_flood',
      priority,
      reason: `Flood risk ${telemetry.floodPossibilityPct}%, 17d rain ${telemetry.rainfallTotalMm} mm near ${city} water/basin terrain.`,
      channel: 'CAP-XML / Hydrology Telemetry Feed',
      isEmergencyAuthority: false,
    });
  }

  // 2. Forestry & Wildfire Thermal Department
  if (
    telemetry.fireRiskScore >= 15 ||
    telemetry.wildfirePossibilityPct >= 15 ||
    telemetry.nearbyFireCount > 0
  ) {
    recipients.push({
      id: 'dept-forestry-fire',
      name: 'Wildfire & Thermal Response Agency',
      department: `${country} Forestry, Wildlife & Fire Weather Control Dept`,
      category: 'forestry_wildfire',
      priority,
      reason: `Fire Weather ${telemetry.fireRiskScore}/100 (${telemetry.fireRiskTier}), ${telemetry.nearbyFireCount} nearby thermal detections.`,
      channel: 'FIRMS-CAP / Forestry Dispatch Bus',
      isEmergencyAuthority: false,
    });
  }

  // 3. Geological & Seismic Monitoring Agency
  if (
    telemetry.earthquakeRiskPct >= 8 ||
    telemetry.volcanoRiskPct >= 5 ||
    (telemetry.nearestQuakeKm !== null && telemetry.nearestQuakeKm <= 1500)
  ) {
    recipients.push({
      id: 'dept-geology-seismic',
      name: 'Geological Survey & Seismic Center',
      department: `${country} National Seismic & Geohazard Monitoring Dept`,
      category: 'geology_seismic',
      priority,
      reason:
        telemetry.nearestQuakeMag !== null
          ? `Nearest seismic M${telemetry.nearestQuakeMag.toFixed(1)} at ${telemetry.nearestQuakeKm} km; seismic risk ${telemetry.earthquakeRiskPct}%.`
          : `Continuous crust & volcanic baseline tracking (${telemetry.earthquakeRiskPct}%).`,
      channel: 'USGS-ShakeAlert / Geohazard Relay',
      isEmergencyAuthority: false,
    });
  }

  // 4. Meteorology & Wind Operations Department
  recipients.push({
    id: 'dept-meteorology-wind',
    name: 'Meteorological & Aviation Weather Dept',
    department: `${country} Synoptic Wind & Storm Forecasting Division`,
    category: 'meteorology_wind',
    priority,
    reason: `Surface wind ${telemetry.windSpeedKmh} km/h ${telemetry.windCardinal} (gusts ${telemetry.windGustsKmh} km/h), ${telemetry.pressureHpa} hPa.`,
    channel: 'WMO-GTS / Met Telemetry Stream',
    isEmergencyAuthority: false,
  });

  // 5. Mountain / Topographic Basin Dept (when mountainous or valley slope present)
  if (hasMountain || elevationM >= 600 || (geoInspection?.slopeDeg ?? 0) >= 4) {
    recipients.push({
      id: 'dept-terrain-mountain',
      name: 'Mountain & Landslide Engineering Dept',
      department: `${country} Alpine Slope & Highway Clearance Unit`,
      category: 'terrain_basin',
      priority,
      reason: `${geoInspection?.landformClass || 'High-relief terrain'} at ${elevationM} m ASL (${geoInspection?.slopeDeg ?? 0}° slope).`,
      channel: 'Topographic Hazard Relay',
      isEmergencyAuthority: false,
    });
  }

  // 6. Emergency Authorities (activated in case of emergency)
  if (severity.isEmergency) {
    const isPk = country.toLowerCase().includes('pakistan');
    recipients.push(
      {
        id: 'auth-ndma-eoc',
        name: isPk ? 'NDMA National Emergency Operations Center' : `${country} National Disaster Management Authority`,
        department: 'National Emergency Authority · Tier-1 Command',
        category: 'emergency_authority',
        priority: 'EMERGENCY',
        reason: severity.emergencyReason || 'Emergency disaster threshold breached.',
        channel: 'PRIORITY CAP-1.2 / EOC HOTLINE',
        isEmergencyAuthority: true,
      },
      {
        id: 'auth-pdma-regional',
        name: isPk ? 'PDMA Provincial Emergency Authority' : `${geoInspection?.adminRegion || city} Regional Emergency Management`,
        department: 'Regional Crisis & Relief Coordination Authority',
        category: 'emergency_authority',
        priority: 'EMERGENCY',
        reason: `Immediate regional alert for ${city}, ${country} (${telemetry.dominantFactor}).`,
        channel: 'REGIONAL EOC DISPATCH',
        isEmergencyAuthority: true,
      },
      {
        id: 'auth-rescue-civil-defense',
        name: isPk ? 'Rescue 1122 & Civil Defense EOC' : `${city} Emergency Services & Civil Defense`,
        department: 'First Responder Field Dispatch & Evacuation Authority',
        category: 'emergency_authority',
        priority: 'EMERGENCY',
        reason: `Deploy readiness check for ${telemetry.dominantFactor} (${severity.intensityScore}% intensity).`,
        channel: 'FIRST-RESPONDER CAD BRIDGE',
        isEmergencyAuthority: true,
      }
    );
  }

  return recipients;
}

export function buildBriefIncidentPacket(params: {
  telemetry: LiveTelemetryPayload;
  geoInspection: GeoInspectionResult | null;
  comparison?: DisasterComparisonPayload | null;
  regionName: string;
  forceEmergency?: boolean;
  aiNarrativeOverride?: string;
  aiActionOverride?: string;
  modelLabel?: string;
  now?: Date;
}): AgentBriefReport {
  const {
    telemetry,
    geoInspection,
    comparison,
    regionName,
    forceEmergency = false,
    aiNarrativeOverride,
    aiActionOverride,
    modelLabel = 'Orbital Agentic Engine',
    now = new Date(),
  } = params;

  const severity = determineEmergencySeverity(telemetry, forceEmergency);
  const targetAgencies = selectTargetAgencies(telemetry, geoInspection, severity);

  const city = geoInspection?.city || 'Target Sector';
  const country = geoInspection?.country || 'Global Grid';
  const adminRegion = geoInspection?.adminRegion || regionName;
  const lat = geoInspection?.lat ?? telemetry.center.lat;
  const lng = geoInspection?.lng ?? telemetry.center.lng;
  const elevationM = geoInspection?.elevationM ?? 60;
  const landformClass = geoInspection?.landformClass || 'Surface Terrain Basin';
  const coordinatesLabel = `${lat.toFixed(4)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(4)}°${lng >= 0 ? 'E' : 'W'}`;
  const generatedAtIso = now.toISOString();
  const generatedAtUtcLabel = `${generatedAtIso.slice(0, 10)} ${generatedAtIso.slice(11, 19)} UTC`;

  const mostRecent = comparison?.mostRecentRegional || comparison?.mostRecentGlobal;
  const recentSnippet = mostRecent
    ? ` Most recent tracked regional/global event: ${mostRecent.title} (${mostRecent.relativeTime}).`
    : '';

  const defaultNarrative =
    `[${severity.severityLevel}] Disaster intensity ${severity.intensityScore}% (${telemetry.dominantFactor}) ` +
    `observed at ${city}, ${country} (${coordinatesLabel}, ${elevationM} m ASL, ${landformClass}) at ${generatedAtUtcLabel}. ` +
    `Flood ${telemetry.floodPossibilityPct}%, Fire Weather ${telemetry.fireRiskScore}/100 (${telemetry.fireRiskTier}), ` +
    `Wind ${telemetry.windSpeedKmh} km/h ${telemetry.windCardinal} (gusts ${telemetry.windGustsKmh} km/h), Rain 17d ${telemetry.rainfallTotalMm} mm.` +
    recentSnippet;

  const defaultAction = severity.isEmergency
    ? `EMERGENCY ESCALATION ACTIVE: Brief packet routed immediately to ${targetAgencies.filter((a) => a.isEmergencyAuthority).length} Emergency Authorities and ${targetAgencies.filter((a) => !a.isEmergencyAuthority).length} technical departments for rapid response verification.`
    : `Continuous telemetry sharing active across ${targetAgencies.length} hazard-matched technical departments; maintain automated watch for intensity >= 55%.`;

  return {
    reportId: `BRIEF-${now.getTime().toString(36).toUpperCase()}`,
    generatedAtIso,
    generatedAtUtcLabel,
    intensityScore: severity.intensityScore,
    severityLevel: severity.severityLevel,
    isEmergency: severity.isEmergency,
    emergencyReason: severity.emergencyReason,
    dominantDisaster: telemetry.dominantFactor,
    intensityBreakdown: {
      disasterPct: telemetry.disasterPossibilityPct,
      floodPct: telemetry.floodPossibilityPct,
      fireRiskScore: telemetry.fireRiskScore,
      fireRiskTier: telemetry.fireRiskTier,
      windSpeedKmh: telemetry.windSpeedKmh,
      windGustsKmh: telemetry.windGustsKmh,
      rainfallTotalMm: telemetry.rainfallTotalMm,
      nearestQuakeMag: telemetry.nearestQuakeMag,
      nearestQuakeKm: telemetry.nearestQuakeKm,
    },
    location: {
      city,
      country,
      adminRegion,
      regionName,
      lat,
      lng,
      elevationM,
      landformClass,
      coordinatesLabel,
    },
    briefNarrative: aiNarrativeOverride?.trim() || defaultNarrative,
    recommendedAction: aiActionOverride?.trim() || defaultAction,
    modelLabel,
    targetAgencies,
  };
}

export function buildDispatchLogEntry(
  report: AgentBriefReport,
  triggerMode: DispatchLogEntry['triggerMode'],
  webhookResult?: { forwarded: boolean; statusText: string }
): DispatchLogEntry {
  const deliveries: DispatchDeliveryReceipt[] = report.targetAgencies.map((ag) => ({
    agencyId: ag.id,
    agencyName: ag.name,
    department: ag.department,
    isEmergencyAuthority: ag.isEmergencyAuthority,
    priority: ag.priority,
    status: webhookResult?.forwarded ? 'WEBHOOK_SENT' : 'DELIVERED',
    dispatchedAtIso: report.generatedAtIso,
    channel: ag.channel,
  }));

  return {
    dispatchId: `DSP-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
    reportId: report.reportId,
    dispatchedAtIso: report.generatedAtIso,
    dispatchedAtUtcLabel: report.generatedAtUtcLabel,
    triggerMode,
    cityCountry: `${report.location.city}, ${report.location.country}`,
    coordinatesLabel: report.location.coordinatesLabel,
    intensityScore: report.intensityScore,
    severityLevel: report.severityLevel,
    isEmergency: report.isEmergency,
    dominantDisaster: report.dominantDisaster,
    relatedDepartmentCount: deliveries.filter((d) => !d.isEmergencyAuthority).length,
    emergencyAuthorityCount: deliveries.filter((d) => d.isEmergencyAuthority).length,
    briefNarrative: report.briefNarrative,
    deliveries,
    webhookForwarded: webhookResult?.forwarded,
    webhookStatus: webhookResult?.statusText,
  };
}
