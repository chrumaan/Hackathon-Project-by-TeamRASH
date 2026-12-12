export type ModuleId =
  | 'overview'
  | 'fire'
  | 'wind'
  | 'quake'
  | 'flood'
  | 'comparison'
  | 'prevention'
  | 'history'
  | 'ai'
  | 'dispatch'
  | 'rainfall'
  | 'sos'
  | 'reports'
  | 'challenge';

export interface EventChallengeResult {
  challengeTitle: string;
  constraintSummary: string;
  responsePlan: string;
  recommendedActions: string[];
  googleStackUsed: string[];
  evaluatedAtUtc: string;
  modelLabel: string;
}

export type BaseMapMode = 'satellite' | 'hybrid' | 'terrain';

export type TimeWindowId = 'live' | '24h' | '72h' | '48h_forecast';

export interface BoundingBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface StudyAoi {
  id: string;
  name: string;
  city: string;
  country: string;
  regionLabel: string;
  description: string;
  center: { lat: number; lng: number };
  zoom: number;
  bounds: BoundingBox;
  candidateAreaKm2: number;
  baselineScenes: number;
  comparisonScenes: number;
  rainfallHistoricalMm: number;
  defaultLandform: string;
}

export interface WindSectorPoint {
  sector: string;
  lat: number;
  lng: number;
  speedKmh: number;
  gustsKmh: number;
  directionDeg: number;
}

export interface DailyRainPoint {
  date: string;
  rainMm: number;
  isForecast: boolean;
}

export interface HourlyWindPoint {
  timeIso: string;
  speedKmh: number;
  gustsKmh: number;
  isForecast: boolean;
}

export interface EonetHazardEvent {
  id: string;
  title: string;
  category: 'wildfires' | 'volcanoes' | 'severeStorms' | 'floods' | 'landslides' | 'drought' | 'other';
  categoryLabel: string;
  lat: number;
  lng: number;
  dateIso: string;
  sourceLabel: string;
  sourceUrl: string;
  distanceKm: number;
}

export interface UsgsQuakeEvent {
  id: string;
  place: string;
  mag: number;
  depthKm: number;
  lat: number;
  lng: number;
  timeIso: string;
  url: string;
  distanceKm: number;
}

export type LandformKind = 'mountain' | 'lake' | 'river' | 'ground';

export interface TerrainFeature {
  id: string;
  name: string;
  kind: LandformKind;
  subType: string;
  lat: number;
  lng: number;
  elevationM?: number;
  distanceKm: number;
  description: string;
  path?: Array<[number, number]>;
}

export interface GeoInspectionResult {
  lat: number;
  lng: number;
  city: string;
  country: string;
  adminRegion: string;
  elevationM: number;
  slopeDeg: number;
  landformClass: string;
  landformNarrative: string;
  estimatedSarDeltaDb: number;
  sarStatus: string;
  features: TerrainFeature[];
  source: string;
}

export interface LiveTelemetryPayload {
  fetchedAtIso: string;
  center: { lat: number; lng: number };
  windSpeedKmh: number;
  windGustsKmh: number;
  windDirectionDeg: number;
  windCardinal: string;
  beaufortScale: number;
  beaufortLabel: string;
  temperatureC: number;
  humidityPct: number;
  pressureHpa: number;
  fireRiskScore: number;
  fireRiskTier: 'LOW' | 'MODERATE' | 'HIGH' | 'VERY HIGH' | 'EXTREME';
  vpdKpa: number;
  spreadIndex: number;
  rainfallTotalMm: number;
  maxDailyRainMm: number;
  rainDaysOver20Mm: number;
  floodPossibilityPct: number;
  wildfirePossibilityPct: number;
  earthquakeRiskPct: number;
  volcanoRiskPct: number;
  disasterPossibilityPct: number;
  dominantFactor: string;
  windSectors: WindSectorPoint[];
  dailyRain: DailyRainPoint[];
  hourlyWind: HourlyWindPoint[];
  fires: EonetHazardEvent[];
  volcanoes: EonetHazardEvent[];
  stormsAndFloods: EonetHazardEvent[];
  quakes: UsgsQuakeEvent[];
  nearestFireKm: number | null;
  nearestQuakeMag: number | null;
  nearestQuakeKm: number | null;
  nearestVolcanoKm: number | null;
  nearbyFireCount: number;
}

export interface ComparisonCategoryRow {
  id: 'floods' | 'wildfires' | 'earthquakes' | 'storms' | 'volcanoes';
  label: string;
  last6MonthsCount: number;
  lastYearCount: number;
  deltaPct: number;
  trend: 'up' | 'down' | 'flat';
  last6MonthsMetric: string;
  lastYearMetric: string;
  notes: string;
}

export interface RecentDisasterSummary {
  id: string;
  category: string;
  title: string;
  dateIso: string;
  relativeTime: string;
  lat: number;
  lng: number;
  distanceKm: number;
  severityLabel: string;
  source: string;
}

export interface DisasterComparisonPayload {
  generatedAtIso: string;
  scope: 'regional' | 'global';
  center: { lat: number; lng: number };
  radiusKm: number;
  periodLabels: {
    recent6m: string;
    priorYear: string;
  };
  weatherComparison: {
    rain6mMm: number;
    rainPriorYearMm: number;
    extremeRainDays6m: number;
    extremeRainDaysPriorYear: number;
    peakDailyRain6mMm: number;
    peakDailyRainPriorYearMm: number;
    highWindDays6m: number;
    highWindDaysPriorYear: number;
    heatFireDays6m: number;
    heatFireDaysPriorYear: number;
  };
  categories: ComparisonCategoryRow[];
  mostRecentRegional: RecentDisasterSummary | null;
  mostRecentGlobal: RecentDisasterSummary | null;
  recentEvents: RecentDisasterSummary[];
  sources: string[];
}

export interface ObservationRecord {
  id: string;
  ownerId: string;
  targetName: string;
  regionLabel: string;
  city: string;
  country: string;
  lat: number;
  lng: number;
  observedIso: string;
  windSpeedKmh: number;
  windGustsKmh: number;
  temperatureC: number;
  humidityPct: number;
  fireRiskScore: number;
  fireRiskTier: 'LOW' | 'MODERATE' | 'HIGH' | 'VERY HIGH' | 'EXTREME';
  rainfallTotalMm: number;
  floodPossibilityPct: number;
  disasterPossibilityPct: number;
  nearestQuakeMag: number;
  nearestQuakeKm: number;
  nearestVolcanoKm: number;
  nearbyFireCount: number;
  operatorNote: string;
  hasImageAnalysis: boolean;
  storageMode: 'cloud' | 'local';
  createdAtIso: string;
  updatedAtIso: string;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestampUtc: string;
  modelLabel?: string;
  imageDataUrl?: string;
  epistemicSections?: Array<{ title: string; content: string }>;
}

export type SeverityLevel = 'ROUTINE' | 'ADVISORY' | 'WARNING' | 'EMERGENCY';

export type AgencyCategory =
  | 'hydrology_flood'
  | 'forestry_wildfire'
  | 'geology_seismic'
  | 'meteorology_wind'
  | 'terrain_basin'
  | 'emergency_authority';

export interface AgencyRecipient {
  id: string;
  name: string;
  department: string;
  category: AgencyCategory;
  priority: 'STANDARD' | 'ELEVATED' | 'EMERGENCY';
  reason: string;
  channel: string;
  isEmergencyAuthority: boolean;
}

export interface AgentBriefReport {
  reportId: string;
  generatedAtIso: string;
  generatedAtUtcLabel: string;
  intensityScore: number;
  severityLevel: SeverityLevel;
  isEmergency: boolean;
  emergencyReason: string | null;
  dominantDisaster: string;
  intensityBreakdown: {
    disasterPct: number;
    floodPct: number;
    fireRiskScore: number;
    fireRiskTier: string;
    windSpeedKmh: number;
    windGustsKmh: number;
    rainfallTotalMm: number;
    nearestQuakeMag: number | null;
    nearestQuakeKm: number | null;
  };
  location: {
    city: string;
    country: string;
    adminRegion: string;
    regionName: string;
    lat: number;
    lng: number;
    elevationM: number;
    landformClass: string;
    coordinatesLabel: string;
  };
  briefNarrative: string;
  recommendedAction: string;
  modelLabel: string;
  targetAgencies: AgencyRecipient[];
}

export interface DispatchDeliveryReceipt {
  agencyId: string;
  agencyName: string;
  department: string;
  isEmergencyAuthority: boolean;
  priority: 'STANDARD' | 'ELEVATED' | 'EMERGENCY';
  status: 'DELIVERED' | 'WEBHOOK_SENT' | 'WEBHOOK_FAILED';
  dispatchedAtIso: string;
  channel: string;
}

export interface DispatchLogEntry {
  dispatchId: string;
  reportId: string;
  dispatchedAtIso: string;
  dispatchedAtUtcLabel: string;
  triggerMode: 'auto' | 'manual' | 'emergency_escalation';
  cityCountry: string;
  coordinatesLabel: string;
  intensityScore: number;
  severityLevel: SeverityLevel;
  isEmergency: boolean;
  dominantDisaster: string;
  relatedDepartmentCount: number;
  emergencyAuthorityCount: number;
  briefNarrative: string;
  deliveries: DispatchDeliveryReceipt[];
  webhookForwarded?: boolean;
  webhookStatus?: string;
}

export type LiveCallStatus = 'idle' | 'connecting' | 'connected' | 'error' | 'ended';

export type LiveCallVoice = 'Kore' | 'Zephyr' | 'Puck' | 'Fenrir' | 'Aoede';

export interface LiveCallTranscriptEntry {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  timestampUtc: string;
}

export type UpcomingDisasterCategory =
  | 'flood'
  | 'wildfire'
  | 'earthquake'
  | 'windstorm'
  | 'landslide'
  | 'volcano'
  | 'custom';

export type PrecautionPhase =
  | 'immediate_stop'
  | 'structural_terrain'
  | 'community_readiness'
  | 'escalation_triggers';

export type PreImpactTimelineStage =
  | 'early_precursor'
  | 'prevention_window'
  | 'pre_blast_cutoff'
  | 'fallback_containment';

export interface DisasterTimelineEntry {
  id: string;
  stage: PreImpactTimelineStage;
  tMinusLabel: string;
  windowHoursRange: string;
  title: string;
  earlyWarningSigns: string;
  precautionBeforeDisaster: string;
  preventiveIntervention: string;
  canPreventAtThisStage: boolean;
}

export type EarlyStagePreventability =
  | 'PREVENTABLE_NOW'
  | 'PARTIAL_CONTAINMENT'
  | 'MITIGATE_IMPACT_ONLY';

export interface PrecautionStep {
  id: string;
  phase: PrecautionPhase;
  title: string;
  instruction: string;
  responsibleUnit: string;
  timeframe: string;
  completed: boolean;
}

export interface UpcomingDisasterPlan {
  id: string;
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
  isAutoPredicted?: boolean;
  predictionReason?: string;
  predictionConfidencePct?: number;
  estimatedImpactWindowLabel: string;
  estimatedImpactHoursMin: number;
  estimatedImpactHoursMax: number;
  estimatedImpactTargetIso: string;
  earlyStagePreventability: EarlyStagePreventability;
  preventabilitySummary: string;
  timeline: DisasterTimelineEntry[];
  preventionObjective: string;
  rootCauseMitigation: string;
  stopThresholdSummary: string;
  precautions: PrecautionStep[];
  modelLabel: string;
  createdAtIso: string;
  createdAtUtcLabel: string;
}
