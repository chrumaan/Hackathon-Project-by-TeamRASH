import { jsPDF } from 'jspdf';
import type {
  AgentBriefReport,
  DisasterComparisonPayload,
  DispatchLogEntry,
  GeoInspectionResult,
  LiveTelemetryPayload,
  StudyAoi,
  UpcomingDisasterPlan,
} from '../types/orbital';
import { HACKATHON_BANNER_TEXT, TEAM_MEMBERS } from '../data/teamInfo';

export interface FormattedReportPacket {
  reportId: string;
  generatedAtUtc: string;
  projectBanner: string;
  studyAreaName: string;
  cityCountry: string;
  coordinatesLabel: string;
  elevationLabel: string;
  landformClass: string;
  landformNarrative: string;
  sarStatus: string;
  telemetryRows: Array<{ label: string; value: string }>;
  comparisonSummary: string;
  mostRecentDisasterText: string;
  precautionsSummary: Array<{
    title: string;
    severity: string;
    eta: string;
    progress: string;
    objective: string;
  }>;
  agentNarrative: string;
  dispatchSummary: string;
  recentDispatches: Array<{
    timeUtc: string;
    location: string;
    severity: string;
    intensity: string;
    recipients: string;
  }>;
  teamRoster: Array<{ name: string; roleTitle: string; responsibilities: string }>;
}

export function buildFormattedReportPacket(input: {
  activeAoi: StudyAoi;
  telemetry: LiveTelemetryPayload | null;
  geoInspection: GeoInspectionResult | null;
  comparison: DisasterComparisonPayload | null;
  latestBriefReport: AgentBriefReport | null;
  dispatches: DispatchLogEntry[];
  preventionPlans: UpcomingDisasterPlan[];
}): FormattedReportPacket {
  const {
    activeAoi,
    telemetry,
    geoInspection,
    comparison,
    latestBriefReport,
    dispatches,
    preventionPlans,
  } = input;

  const lat = geoInspection?.lat ?? activeAoi.center.lat;
  const lng = geoInspection?.lng ?? activeAoi.center.lng;
  const city = geoInspection?.city || activeAoi.city;
  const country = geoInspection?.country || activeAoi.country;
  const mostRecent = comparison?.mostRecentRegional || comparison?.mostRecentGlobal || null;

  return {
    reportId: latestBriefReport?.reportId || `RPT-${Date.now().toString(36).toUpperCase()}`,
    generatedAtUtc: new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC',
    projectBanner: HACKATHON_BANNER_TEXT,
    studyAreaName: activeAoi.name,
    cityCountry: `${city}, ${country}`,
    coordinatesLabel: `${lat.toFixed(4)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(4)}°${lng >= 0 ? 'E' : 'W'}`,
    elevationLabel: geoInspection ? `${geoInspection.elevationM} m ASL` : 'Pending elevation probe',
    landformClass: geoInspection?.landformClass || 'Satellite Terrain Assessment',
    landformNarrative: geoInspection?.landformNarrative || activeAoi.defaultLandform,
    sarStatus: geoInspection
      ? `${geoInspection.sarStatus} (Est. Δσ° ${geoInspection.estimatedSarDeltaDb} dB)`
      : 'Sentinel-1 SAR water-change model active',
    telemetryRows: [
      {
        label: 'Composite Disaster Possibility',
        value: `${telemetry?.disasterPossibilityPct ?? '--'}% (${latestBriefReport?.severityLevel || 'MONITORING'})`,
      },
      {
        label: 'Flood Possibility Index',
        value: `${telemetry?.floodPossibilityPct ?? '--'}%`,
      },
      {
        label: 'Wildfire Risk / FWI',
        value: `${telemetry?.fireRiskScore ?? '--'}/100 (${telemetry?.fireRiskTier || 'LOW'})`,
      },
      {
        label: 'Surface Wind & Gusts',
        value: `${telemetry?.windSpeedKmh ?? '--'} km/h ${telemetry?.windCardinal || ''} (Gusts ${telemetry?.windGustsKmh ?? '--'} km/h)`,
      },
      {
        label: '14d+3d Accumulated Rainfall',
        value: `${telemetry?.rainfallTotalMm ?? '--'} mm (Max daily ${telemetry?.maxDailyRainMm ?? '--'} mm)`,
      },
      {
        label: 'Temperature & Humidity',
        value: `${telemetry?.temperatureC ?? '--'}°C · ${telemetry?.humidityPct ?? '--'}% RH`,
      },
      {
        label: 'Seismic & Volcanic Activity',
        value: telemetry?.nearestQuakeMag
          ? `M${telemetry.nearestQuakeMag.toFixed(1)} at ${telemetry.nearestQuakeKm} km · Volcano Risk ${telemetry.volcanoRiskPct}%`
          : `No nearby M2.5+ quake · Volcano Risk ${telemetry?.volcanoRiskPct ?? '--'}%`,
      },
    ],
    comparisonSummary: comparison
      ? `ERA5 6-Month Rainfall: ${comparison.weatherComparison.rain6mMm} mm vs Prior Year: ${comparison.weatherComparison.rainPriorYearMm} mm | Extreme Rain Days: ${comparison.weatherComparison.extremeRainDays6m} vs ${comparison.weatherComparison.extremeRainDaysPriorYear} | High-Wind Days: ${comparison.weatherComparison.highWindDays6m} vs ${comparison.weatherComparison.highWindDaysPriorYear}.`
      : '6-Month vs Last Year ERA5 comparison pending sync.',
    mostRecentDisasterText: mostRecent
      ? `${mostRecent.title} (${mostRecent.category}, ${mostRecent.relativeTime}, ${mostRecent.distanceKm} km from target · ${mostRecent.severityLabel}).`
      : 'No active regional disaster alert in catalog window.',
    precautionsSummary: preventionPlans.slice(0, 4).map((p) => ({
      title: p.title,
      severity: p.severity,
      eta: p.estimatedImpactWindowLabel,
      progress: `${p.precautions.filter((s) => s.completed).length}/${p.precautions.length} complete`,
      objective: p.preventionObjective,
    })),
    agentNarrative:
      latestBriefReport?.briefNarrative ||
      `Live multi-hazard watch active for ${city}, ${country}. Continuous telemetry monitoring enabled.`,
    dispatchSummary: latestBriefReport
      ? `Dispatches Logged: ${dispatches.length} · Primary Recipients: ${latestBriefReport.targetAgencies.map((a) => a.name).join(', ')}`
      : `Dispatches Logged: ${dispatches.length}`,
    recentDispatches: dispatches.slice(0, 5).map((d) => ({
      timeUtc: d.dispatchedAtUtcLabel,
      location: d.cityCountry,
      severity: d.severityLevel,
      intensity: `${d.intensityScore}%`,
      recipients: `${d.relatedDepartmentCount} Depts · ${d.emergencyAuthorityCount} Authorities`,
    })),
    teamRoster: TEAM_MEMBERS.map((m) => ({
      name: m.name,
      roleTitle: m.roleTitle,
      responsibilities: m.responsibilities,
    })),
  };
}

export function downloadOrbitalReportPdf(packet: FormattedReportPacket): string {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 14;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 16) {
      doc.addPage();
      y = 16;
    }
  };

  const drawSectionHeader = (title: string) => {
    ensureSpace(12);
    doc.setFillColor(12, 22, 38);
    doc.roundedRect(margin, y, contentWidth, 7, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(6, 228, 255);
    doc.text(title.toUpperCase(), margin + 3, y + 4.8);
    y += 10;
  };

  const writeWrappedText = (text: string, fontSize = 9, color: [number, number, number] = [30, 41, 59]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);
    const lines = doc.splitTextToSize(text, contentWidth - 2) as string[];
    for (const line of lines) {
      ensureSpace(5);
      doc.text(line, margin + 1, y);
      y += 4.5;
    }
  };

  // Top Header Banner
  doc.setFillColor(5, 9, 17);
  doc.rect(0, 0, pageWidth, 30, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(237, 244, 252);
  doc.text('ORBITAL RESQ — LIVE SITUATIONAL INTELLIGENCE REPORT', margin, 11.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(6, 228, 255);
  doc.text(packet.projectBanner, margin, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(180, 196, 214);
  doc.text(
    `Report ID: ${packet.reportId}   |   Generated: ${packet.generatedAtUtc}   |   Target: ${packet.cityCountry}`,
    margin,
    24.5
  );

  y = 36;

  // Target & Location Strip
  drawSectionHeader('1. Target Coordinates & Landform Context');
  writeWrappedText(`Study Area: ${packet.studyAreaName}`, 9.5, [15, 23, 42]);
  writeWrappedText(
    `Coordinates: ${packet.coordinatesLabel}  ·  Elevation: ${packet.elevationLabel}  ·  Class: ${packet.landformClass}`,
    9
  );
  writeWrappedText(`SAR Status: ${packet.sarStatus}`, 8.8, [51, 65, 85]);
  writeWrappedText(packet.landformNarrative, 8.8, [51, 65, 85]);
  y += 2;

  // Live Telemetry Table
  drawSectionHeader('2. Live Multi-Hazard Telemetry Metrics');
  for (const row of packet.telemetryRows) {
    ensureSpace(7);
    doc.setDrawColor(218, 226, 236);
    doc.line(margin, y + 5, margin + contentWidth, y + 5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(row.label, margin + 1.5, y + 3.4);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(14, 116, 144);
    const valLines = doc.splitTextToSize(row.value, contentWidth * 0.55) as string[];
    doc.text(valLines[0] || '', margin + contentWidth * 0.44, y + 3.4);
    y += 6.2;
  }
  y += 3;

  // 6M vs 1Y Comparison
  drawSectionHeader('3. 6-Month vs Last Year Comparison & Most Recent Disaster');
  writeWrappedText(`Most Recent Disaster: ${packet.mostRecentDisasterText}`, 9, [180, 50, 20]);
  writeWrappedText(packet.comparisonSummary, 8.8, [51, 65, 85]);
  y += 2;

  // Precautions
  drawSectionHeader('4. Autonomous Disaster Predictions & Precautions');
  if (packet.precautionsSummary.length === 0) {
    writeWrappedText('No custom or predicted precaution protocols currently active.', 9);
  } else {
    for (const p of packet.precautionsSummary) {
      ensureSpace(14);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text(`• ${p.title} [${p.severity}] — ETA ${p.eta} (${p.progress})`, margin + 1, y);
      y += 4.5;
      writeWrappedText(`  Prevention Objective: ${p.objective}`, 8.5, [51, 65, 85]);
    }
  }
  y += 2;

  // Agentic Brief & Dispatches
  drawSectionHeader('5. Agentic AI Brief & Emergency Dispatch Log');
  writeWrappedText(packet.agentNarrative, 9, [15, 23, 42]);
  writeWrappedText(packet.dispatchSummary, 8.5, [14, 116, 144]);
  for (const d of packet.recentDispatches) {
    ensureSpace(6);
    writeWrappedText(
      `  [${d.timeUtc}] ${d.location} — ${d.severity} (${d.intensity}) → ${d.recipients}`,
      8.3,
      [71, 85, 105]
    );
  }
  y += 2;

  // Team RASH Attribution
  drawSectionHeader('6. Hackathon Project & Team RASH Credits');
  writeWrappedText(packet.projectBanner, 9.5, [15, 23, 42]);
  for (const member of packet.teamRoster) {
    ensureSpace(9);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(15, 23, 42);
    doc.text(`${member.name} — ${member.roleTitle}`, margin + 1.5, y);
    y += 4.2;
    writeWrappedText(`  ${member.responsibilities}`, 8.2, [71, 85, 105]);
  }

  // Footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `ORBITAL RESQ · ${packet.projectBanner} · Page ${i} of ${totalPages}`,
      margin,
      pageHeight - 7
    );
  }

  const safeCity = packet.cityCountry
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const fileName = `ORBITAL-RESQ-Report-${safeCity || 'sector'}-${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(fileName);
  return fileName;
}
