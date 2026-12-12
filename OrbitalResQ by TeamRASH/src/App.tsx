import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Activity,
  Bot,
  CalendarRange,
  CloudRain,
  Code2,
  Compass,
  Copy,
  Check,
  ExternalLink,
  FileText,
  Flame,
  History,
  Info,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Radio,
  RefreshCw,
  Satellite,
  ShieldAlert,
  ShieldCheck,
  Trophy,
  Users,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import {
  auth,
  deleteCloudRecord,
  deleteLocalRecord,
  fetchCloudRecords,
  loadLocalRecords,
  saveCloudRecord,
  saveLocalRecord,
  signInWithGoogleOperator,
  signOutOperator,
} from './firebase';
import { GEE_REFERENCE_SCRIPT, STUDY_AOIS } from './data/pakistanBaseline';
import { HACKATHON_BANNER_TEXT, TEAM_MEMBERS } from './data/teamInfo';
import type {
  AgentBriefReport,
  AiChatMessage,
  BaseMapMode,
  BoundingBox,
  DisasterComparisonPayload,
  DispatchLogEntry,
  GeoInspectionResult,
  LiveTelemetryPayload,
  ModuleId,
  ObservationRecord,
  StudyAoi,
  TerrainFeature,
  TimeWindowId,
  UpcomingDisasterCategory,
  UpcomingDisasterPlan,
} from './types/orbital';
import { buildBriefIncidentPacket } from './utils/agentDispatch';
import {
  buildFallbackPrecautionPlan,
  normalizeDisasterPlan,
  predictUpcomingDisastersFromContext,
  type CreateDisasterInput,
} from './utils/disasterPrecautions';
import { formatCallDuration } from './utils/liveAudio';
import { useOrbitalLiveCall } from './hooks/useOrbitalLiveCall';
import { OrbitalMap } from './components/OrbitalMap';
import {
  FireDetectorPanel,
  FloodRadarPanel,
  HistoryRecordsPanel,
  LiveSosFeedPanel,
  OverviewPanel,
  QuakeVolcanoPanel,
  RainfallPanel,
  ReportsPanel,
  WindDetectorPanel,
} from './components/ModulePanels';

const ComparisonWindow = lazy(() =>
  import('./components/ComparisonWindow').then((m) => ({ default: m.ComparisonWindow }))
);
const OrbitalAiPanel = lazy(() =>
  import('./components/OrbitalAiPanel').then((m) => ({ default: m.OrbitalAiPanel }))
);
const AgenticDispatchPanel = lazy(() =>
  import('./components/AgenticDispatchPanel').then((m) => ({ default: m.AgenticDispatchPanel }))
);
const DisasterPreventionPanel = lazy(() =>
  import('./components/DisasterPreventionPanel').then((m) => ({ default: m.DisasterPreventionPanel }))
);
const PrecautionsModalWindow = lazy(() =>
  import('./components/DisasterPreventionPanel').then((m) => ({ default: m.PrecautionsModalWindow }))
);
const EventChallengePanel = lazy(() =>
  import('./components/EventChallengePanel').then((m) => ({ default: m.EventChallengePanel }))
);

interface NavItem {
  id: ModuleId;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', subtitle: 'Landforms & disaster %', icon: Compass },
  { id: 'fire', label: 'Fire Detector', subtitle: 'EONET & fire weather', icon: Flame },
  { id: 'wind', label: 'Wind Detector', subtitle: '9-sector gusts & shear', icon: Wind },
  { id: 'quake', label: 'Quake & Volcano', subtitle: 'USGS & EONET eruptions', icon: Activity },
  { id: 'flood', label: 'Flood / Radar', subtitle: 'Flood % & SAR water', icon: Waves },
  { id: 'comparison', label: '6M vs 1Y Compare', subtitle: 'Recent disaster & trends', icon: CalendarRange },
  { id: 'prevention', label: 'Precautions', subtitle: 'Auto-predict & timeline', icon: ShieldCheck },
  { id: 'history', label: 'History Records', subtitle: 'Saved & ERA5 archives', icon: History },
  { id: 'ai', label: 'ORBITAL AI', subtitle: 'Live call · voice · chat', icon: Bot },
  { id: 'dispatch', label: 'Agentic Dispatch', subtitle: 'Brief & agency sharing', icon: Radio },
  { id: 'rainfall', label: 'Rainfall', subtitle: '14d + 72h forecast mm', icon: CloudRain },
  { id: 'sos', label: 'Live SOS Feed', subtitle: 'Active global hazards', icon: ShieldAlert },
  { id: 'reports', label: 'Reports', subtitle: 'Formatted brief & PDF', icon: FileText },
  { id: 'challenge', label: 'Event Challenge', subtitle: 'GDG ISB rubric lab', icon: Trophy },
];

const TIME_WINDOWS: Array<{ id: TimeWindowId; label: string }> = [
  { id: 'live', label: 'Live Now' },
  { id: '24h', label: '24h Window' },
  { id: '72h', label: '72h Trend' },
  { id: '48h_forecast', label: '48h Forecast' },
];

function formatUtcClock(d: Date): string {
  return d.toISOString().slice(11, 19) + ' UTC';
}

export default function App() {
  const [activeModule, setActiveModule] = useState<ModuleId>('overview');
  const [requestedAiTab, setRequestedAiTab] = useState<'call' | 'chat' | 'dispatch'>('call');
  const [activeAoi, setActiveAoi] = useState<StudyAoi>(STUDY_AOIS[0]);
  const [customAois, setCustomAois] = useState<StudyAoi[]>([]);
  const [customBounds, setCustomBounds] = useState<BoundingBox | null>(null);

  const [baseMap, setBaseMap] = useState<BaseMapMode>('satellite');
  const [timeWindow, setTimeWindow] = useState<TimeWindowId>('live');
  const [layers, setLayers] = useState({
    fire: true,
    wind: true,
    quakeVolcano: true,
    water: true,
    landforms: true,
  });

  const [drynessOffset, setDrynessOffset] = useState(0);
  const [telemetry, setTelemetry] = useState<LiveTelemetryPayload | null>(null);
  const [telemetryLoading, setTelemetryLoading] = useState(false);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);

  const [probeCoords, setProbeCoords] = useState<{ lat: number; lng: number }>(
    STUDY_AOIS[0].center
  );
  const [geoInspection, setGeoInspection] = useState<GeoInspectionResult | null>(null);
  const [comparison, setComparison] = useState<DisasterComparisonPayload | null>(null);
  const [comparisonScope, setComparisonScope] = useState<'regional' | 'global'>('regional');
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonError, setComparisonError] = useState<string | null>(null);

  const [flyToCoords, setFlyToCoords] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    seq: number;
  } | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [records, setRecords] = useState<ObservationRecord[]>(() => loadLocalRecords());
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [aiMessages, setAiMessages] = useState<AiChatMessage[]>([]);
  const [aiSending, setAiSending] = useState(false);

  // Agentic AI Brief Report & Continuous Agency / Emergency Authority Dispatch
  const [autoShareEnabled, setAutoShareEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('orbital_resq_autoshare_v1');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [emergencyOverride, setEmergencyOverride] = useState(false);
  const [customWebhookUrl, setCustomWebhookUrl] = useState<string>(() => {
    try {
      return localStorage.getItem('orbital_resq_webhook_v1') || '';
    } catch {
      return '';
    }
  });
  const [serverBriefReport, setServerBriefReport] = useState<AgentBriefReport | null>(null);
  const [dispatchHistory, setDispatchHistory] = useState<DispatchLogEntry[]>(() => {
    try {
      const raw = localStorage.getItem('orbital_resq_dispatches_v1');
      return raw ? (JSON.parse(raw) as DispatchLogEntry[]) : [];
    } catch {
      return [];
    }
  });
  const [isDispatching, setIsDispatching] = useState(false);
  const [dispatchError, setDispatchError] = useState<string | null>(null);
  const lastAutoDispatchKeyRef = useRef<string>('');

  const [showArchModal, setShowArchModal] = useState(false);
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [showGeeModal, setShowGeeModal] = useState(false);
  const [copiedGee, setCopiedGee] = useState(false);

  const [customPlans, setCustomPlans] = useState<UpcomingDisasterPlan[]>(() => {
    try {
      const raw = localStorage.getItem('orbital_resq_prevention_v1');
      if (!raw) return [];
      const parsed = JSON.parse(raw) as UpcomingDisasterPlan[];
      return Array.isArray(parsed)
        ? parsed.filter((p) => !p.isAutoPredicted).map(normalizeDisasterPlan)
        : [];
    } catch {
      return [];
    }
  });
  const [predictedPlans, setPredictedPlans] = useState<UpcomingDisasterPlan[]>(() =>
    predictUpcomingDisastersFromContext({
      telemetry: null,
      geoInspection: null,
      comparison: null,
      activeAoi: STUDY_AOIS[0],
    })
  );
  const [stepCheckMap, setStepCheckMap] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem('orbital_resq_prevention_checks_v1');
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const [activePrecautionsPlanId, setActivePrecautionsPlanId] = useState<string | null>(null);
  const [isPredictingDisasters, setIsPredictingDisasters] = useState(false);
  const [isGeneratingPrecautions, setIsGeneratingPrecautions] = useState(false);
  const [precautionsError, setPrecautionsError] = useState<string | null>(null);
  const lastPredictKeyRef = useRef<string>('');

  const [utcNow, setUtcNow] = useState(() => formatUtcClock(new Date()));
  const probeReqIdRef = useRef(0);

  useEffect(() => {
    try {
      localStorage.setItem('orbital_resq_prevention_v1', JSON.stringify(customPlans.slice(0, 20)));
    } catch {
      // ignore storage quota errors
    }
  }, [customPlans]);

  useEffect(() => {
    try {
      localStorage.setItem('orbital_resq_prevention_checks_v1', JSON.stringify(stepCheckMap));
    } catch {
      // ignore storage quota errors
    }
  }, [stepCheckMap]);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showArchModal) setShowArchModal(false);
        if (showTeamModal) setShowTeamModal(false);
        if (showGeeModal) setShowGeeModal(false);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [showArchModal, showTeamModal, showGeeModal]);

  // Live UTC clock
  useEffect(() => {
    const id = window.setInterval(() => {
      setUtcNow(formatUtcClock(new Date()));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        void fetchCloudRecords(firebaseUser.uid)
          .then((cloudRecs) => setRecords(cloudRecs))
          .catch((err) => {
            setAuthNotice(err instanceof Error ? err.message : 'Unable to fetch cloud records.');
            setRecords(loadLocalRecords());
          });
      } else {
        setRecords(loadLocalRecords());
      }
    });
    return () => unsub();
  }, []);

  const fetchTelemetry = useCallback(
    async (lat: number, lng: number, dryness: number) => {
      setTelemetryLoading(true);
      setTelemetryError(null);
      try {
        const resp = await fetch(
          `/api/telemetry/live?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}&drynessOffset=${encodeURIComponent(dryness)}`
        );
        const data = await resp.json();
        if (!resp.ok) {
          throw new Error(data.error || 'Telemetry fetch failed');
        }
        setTelemetry(data);
      } catch (err: any) {
        setTelemetryError(err?.message || 'Unable to sync live telemetry feeds.');
      } finally {
        setTelemetryLoading(false);
      }
    },
    []
  );

  const inspectLocation = useCallback(async (lat: number, lng: number) => {
    const reqId = ++probeReqIdRef.current;
    try {
      const resp = await fetch(
        `/api/geo/inspect?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`
      );
      const data: GeoInspectionResult = await resp.json();
      if (reqId === probeReqIdRef.current && resp.ok) {
        setGeoInspection(data);
      }
    } catch {
      // Keep previous inspection or fallback
    }
  }, []);

  const fetchComparison = useCallback(
    async (lat: number, lng: number, scope: 'regional' | 'global') => {
      setComparisonLoading(true);
      setComparisonError(null);
      try {
        const resp = await fetch(
          `/api/disasters/comparison?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}&scope=${scope}`
        );
        const data = await resp.json();
        if (!resp.ok) {
          throw new Error(data.error || 'Comparison data unavailable');
        }
        setComparison(data);
      } catch (err: any) {
        setComparisonError(err?.message || 'Unable to load 6-month vs last year comparison.');
      } finally {
        setComparisonLoading(false);
      }
    },
    []
  );

  // Sync live telemetry, blue marker, and geo inspection when Monitoring Region / target changes
  useEffect(() => {
    setProbeCoords(activeAoi.center);
    void inspectLocation(activeAoi.center.lat, activeAoi.center.lng);
    void fetchTelemetry(activeAoi.center.lat, activeAoi.center.lng, drynessOffset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAoi.id, activeAoi.center.lat, activeAoi.center.lng]);

  // Recompute fire weather telemetry when dryness calibration slider changes without moving blue marker
  const drynessInitRef = useRef(true);
  useEffect(() => {
    if (drynessInitRef.current) {
      drynessInitRef.current = false;
      return;
    }
    void fetchTelemetry(probeCoords.lat, probeCoords.lng, drynessOffset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drynessOffset]);

  useEffect(() => {
    void fetchComparison(activeAoi.center.lat, activeAoi.center.lng, comparisonScope);
  }, [activeAoi.id, activeAoi.center.lat, activeAoi.center.lng, comparisonScope, fetchComparison]);

  // Persist auto-share & webhook settings and hydrate server dispatch history on mount
  useEffect(() => {
    try {
      localStorage.setItem('orbital_resq_autoshare_v1', String(autoShareEnabled));
    } catch {
      // ignore storage errors
    }
  }, [autoShareEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem('orbital_resq_webhook_v1', customWebhookUrl);
    } catch {
      // ignore storage errors
    }
  }, [customWebhookUrl]);

  useEffect(() => {
    void fetch('/api/agent/dispatches')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.dispatches) && data.dispatches.length > 0) {
          setDispatchHistory((prev) => {
            const seen = new Set(data.dispatches.map((d: DispatchLogEntry) => d.dispatchId));
            const merged = [...data.dispatches, ...prev.filter((p) => !seen.has(p.dispatchId))].slice(0, 30);
            try {
              localStorage.setItem('orbital_resq_dispatches_v1', JSON.stringify(merged));
            } catch {
              // ignore
            }
            return merged;
          });
        }
      })
      .catch(() => {});
  }, []);

  // Periodic background live telemetry refresh when continuous Auto-Share is active (every 45s)
  useEffect(() => {
    if (!autoShareEnabled) return;
    const id = window.setInterval(() => {
      void fetchTelemetry(probeCoords.lat, probeCoords.lng, drynessOffset);
    }, 45000);
    return () => window.clearInterval(id);
  }, [autoShareEnabled, probeCoords.lat, probeCoords.lng, drynessOffset, fetchTelemetry]);

  const matchingGeo = useMemo(() => {
    if (!telemetry || !geoInspection) return null;
    const sameSpot =
      Math.abs(geoInspection.lat - telemetry.center.lat) < 0.05 &&
      Math.abs(geoInspection.lng - telemetry.center.lng) < 0.05;
    return sameSpot ? geoInspection : null;
  }, [telemetry, geoInspection]);

  const executeAgentDispatch = useCallback(
    async (
      triggerMode: DispatchLogEntry['triggerMode'],
      forceEmergencyVal = emergencyOverride
    ) => {
      if (!telemetry) return;
      setIsDispatching(true);
      setDispatchError(null);
      try {
        const resp = await fetch('/api/agent/report-and-share', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            telemetry,
            geoInspection: matchingGeo,
            comparison,
            regionName: activeAoi.name,
            emergencyOverride: forceEmergencyVal,
            triggerMode,
            customWebhookUrl: customWebhookUrl.trim() || undefined,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          throw new Error(data.error || 'Agentic dispatch failed.');
        }
        if (data.report) {
          setServerBriefReport(data.report);
        }
        if (data.dispatchEntry) {
          setDispatchHistory((prev) => {
            const next = [data.dispatchEntry as DispatchLogEntry, ...prev].slice(0, 30);
            try {
              localStorage.setItem('orbital_resq_dispatches_v1', JSON.stringify(next));
            } catch {
              // ignore
            }
            return next;
          });
        }
      } catch (err: any) {
        setDispatchError(err?.message || 'Unable to reach agency dispatch endpoint.');
      } finally {
        setIsDispatching(false);
      }
    },
    [telemetry, matchingGeo, comparison, activeAoi.name, emergencyOverride, customWebhookUrl]
  );

  // Instant continuous Auto-Share whenever live telemetry, resolved location, or emergency escalation updates
  const prevEmergencyRef = useRef(emergencyOverride);
  useEffect(() => {
    if (!telemetry) return;
    const emergencyTurnedOn = !prevEmergencyRef.current && emergencyOverride;
    prevEmergencyRef.current = emergencyOverride;

    if (!autoShareEnabled && !emergencyTurnedOn) return;

    const dispatchKey = `${telemetry.center.lat.toFixed(3)},${telemetry.center.lng.toFixed(3)}|${telemetry.fetchedAtIso}|${matchingGeo ? matchingGeo.city : 'pending'}|${emergencyOverride ? 'E' : 'S'}`;
    if (lastAutoDispatchKeyRef.current === dispatchKey) return;

    const delayMs = emergencyTurnedOn ? 0 : matchingGeo ? 120 : 1800;
    const timer = window.setTimeout(() => {
      if (lastAutoDispatchKeyRef.current === dispatchKey) return;
      lastAutoDispatchKeyRef.current = dispatchKey;
      void executeAgentDispatch(
        emergencyOverride ? 'emergency_escalation' : 'auto',
        emergencyOverride
      );
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [autoShareEnabled, telemetry, matchingGeo, emergencyOverride, executeAgentDispatch]);

  const handleToggleEmergencyOverride = useCallback(() => {
    setEmergencyOverride((prev) => !prev);
  }, []);

  const activeBriefReport = useMemo(() => {
    if (!telemetry) return serverBriefReport;
    const serverMatches =
      serverBriefReport &&
      Math.abs(serverBriefReport.location.lat - telemetry.center.lat) < 0.05 &&
      Math.abs(serverBriefReport.location.lng - telemetry.center.lng) < 0.05 &&
      serverBriefReport.intensityBreakdown.disasterPct === telemetry.disasterPossibilityPct &&
      Boolean(emergencyOverride ? serverBriefReport.isEmergency : !serverBriefReport.isEmergency || serverBriefReport.intensityScore >= 55);

    if (serverMatches && serverBriefReport) {
      return serverBriefReport;
    }

    return buildBriefIncidentPacket({
      telemetry,
      geoInspection: matchingGeo,
      comparison,
      regionName: activeAoi.name,
      forceEmergency: emergencyOverride,
    });
  }, [telemetry, matchingGeo, comparison, activeAoi.name, emergencyOverride, serverBriefReport]);

  const handleMapProbe = useCallback(
    (lat: number, lng: number) => {
      setProbeCoords({ lat, lng });
      void inspectLocation(lat, lng);
      void fetchTelemetry(lat, lng, drynessOffset);
    },
    [inspectLocation, fetchTelemetry, drynessOffset]
  );

  const triggerFlyTo = useCallback(
    (lat: number, lng: number, zoom = 9) => {
      setFlyToCoords({ lat, lng, zoom, seq: Date.now() + Math.random() });
      setProbeCoords({ lat, lng });
      void inspectLocation(lat, lng);
      void fetchTelemetry(lat, lng, drynessOffset);
    },
    [inspectLocation, fetchTelemetry, drynessOffset]
  );

  const handleSearchSelect = useCallback(
    (target: { name: string; lat: number; lng: number }) => {
      const searchedAoi: StudyAoi = {
        id: `search-${target.lat.toFixed(3)}-${target.lng.toFixed(3)}`,
        name: `Target: ${target.name}`,
        city: target.name,
        country: 'Resolving...',
        regionLabel: 'Live Searched Target',
        description: `Live multi-hazard telemetry and landform inspection centered on ${target.name}.`,
        center: { lat: target.lat, lng: target.lng },
        zoom: 9,
        bounds: {
          south: target.lat - 0.65,
          west: target.lng - 0.75,
          north: target.lat + 0.65,
          east: target.lng + 0.75,
        },
        candidateAreaKm2: 450,
        baselineScenes: 10,
        comparisonScenes: 12,
        rainfallHistoricalMm: 380,
        defaultLandform: 'Inspecting local mountains, lakes, rivers, and grounds...',
      };
      setCustomAois((prev) => [searchedAoi, ...prev.filter((a) => a.id !== searchedAoi.id).slice(0, 3)]);
      setCustomBounds(null);
      setProbeCoords({ lat: target.lat, lng: target.lng });
      setActiveAoi(searchedAoi);
      setFlyToCoords({ lat: target.lat, lng: target.lng, zoom: 9, seq: Date.now() + Math.random() });
    },
    []
  );

  const handleCustomAoiDrawn = useCallback((bounds: BoundingBox) => {
    setCustomBounds(bounds);
    const centerLat = (bounds.south + bounds.north) / 2;
    const centerLng = (bounds.west + bounds.east) / 2;
    const drawnAoi: StudyAoi = {
      id: `custom-aoi-${Date.now()}`,
      name: 'Custom Drawn AOI Sector',
      city: 'Custom AOI',
      country: 'Probing...',
      regionLabel: 'Operator-Drawn Rectangle',
      description: 'Operator-defined bounding box for Sentinel-1 SAR & weather analysis.',
      center: { lat: centerLat, lng: centerLng },
      zoom: 8,
      bounds,
      candidateAreaKm2: 680,
      baselineScenes: 12,
      comparisonScenes: 12,
      rainfallHistoricalMm: 420,
      defaultLandform: 'Inspecting custom bounding sector...',
    };
    setCustomAois((prev) => [drawnAoi, ...prev.slice(0, 3)]);
    setActiveAoi(drawnAoi);
  }, []);

  const handleToggleLayer = useCallback((key: keyof typeof layers) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleSaveRecord = useCallback(
    async (note = '') => {
      if (!telemetry) return;
      const nowIso = new Date().toISOString();
      const rec: ObservationRecord = {
        id: `rec-${Date.now()}`,
        ownerId: user?.uid || 'local-operator',
        targetName: activeAoi.name,
        regionLabel: activeAoi.regionLabel,
        city: geoInspection?.city || activeAoi.city,
        country: geoInspection?.country || activeAoi.country,
        lat: geoInspection?.lat ?? activeAoi.center.lat,
        lng: geoInspection?.lng ?? activeAoi.center.lng,
        observedIso: nowIso,
        windSpeedKmh: telemetry.windSpeedKmh,
        windGustsKmh: telemetry.windGustsKmh,
        temperatureC: telemetry.temperatureC,
        humidityPct: telemetry.humidityPct,
        fireRiskScore: telemetry.fireRiskScore,
        fireRiskTier: telemetry.fireRiskTier,
        rainfallTotalMm: telemetry.rainfallTotalMm,
        floodPossibilityPct: telemetry.floodPossibilityPct,
        disasterPossibilityPct: telemetry.disasterPossibilityPct,
        nearestQuakeMag: telemetry.nearestQuakeMag ?? -1,
        nearestQuakeKm: telemetry.nearestQuakeKm ?? -1,
        nearestVolcanoKm: telemetry.nearestVolcanoKm ?? -1,
        nearbyFireCount: telemetry.nearbyFireCount,
        operatorNote: note,
        hasImageAnalysis: false,
        storageMode: user ? 'cloud' : 'local',
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      };

      if (user) {
        try {
          await saveCloudRecord(user.uid, rec);
          const refreshed = await fetchCloudRecords(user.uid);
          setRecords(refreshed);
          return;
        } catch (err: any) {
          setAuthNotice(err?.message || 'Cloud save fell back to local storage.');
        }
      }
      setRecords(saveLocalRecord(rec));
    },
    [telemetry, user, activeAoi, geoInspection]
  );

  const handleDeleteRecord = useCallback(
    async (id: string) => {
      if (user) {
        try {
          await deleteCloudRecord(user.uid, id);
          setRecords((prev) => prev.filter((r) => r.id !== id));
          return;
        } catch {
          // fallback
        }
      }
      setRecords(deleteLocalRecord(id));
    },
    [user]
  );

  const handleGoogleSync = useCallback(async () => {
    setAuthNotice(null);
    try {
      await signInWithGoogleOperator();
    } catch (err: any) {
      setAuthNotice(err?.message || 'Google sign-in popup was closed or blocked.');
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOutOperator();
    setRecords(loadLocalRecords());
  }, []);

  const handleExportKml = useCallback(() => {
    const b = customBounds || activeAoi.bounds;
    const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${activeAoi.name}</name>
    <Placemark>
      <name>${activeAoi.name}</name>
      <description>${activeAoi.description}</description>
      <Polygon>
        <outerBoundaryIs>
          <LinearRing>
            <coordinates>
              ${b.west},${b.south},0
              ${b.east},${b.south},0
              ${b.east},${b.north},0
              ${b.west},${b.north},0
              ${b.west},${b.south},0
            </coordinates>
          </LinearRing>
        </outerBoundaryIs>
      </Polygon>
    </Placemark>
  </Document>
</kml>`;
    const blob = new Blob([kml], { type: 'application/vnd.google-earth.kml+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeAoi.id}-aoi.kml`;
    a.click();
    URL.revokeObjectURL(url);
  }, [activeAoi, customBounds]);

  const contextSummary = useMemo(() => {
    const locStr = geoInspection
      ? `${geoInspection.city}, ${geoInspection.country} (${geoInspection.lat.toFixed(4)}, ${geoInspection.lng.toFixed(4)}, ${geoInspection.elevationM} m ASL)`
      : `${activeAoi.city}, ${activeAoi.country} (${activeAoi.center.lat}, ${activeAoi.center.lng})`;

    const landformStr = geoInspection
      ? `${geoInspection.landformNarrative} Features: ${geoInspection.features
          .slice(0, 8)
          .map((f) => `${f.kind.toUpperCase()}: ${f.name} (${f.distanceKm} km)`)
          .join('; ')}`
      : activeAoi.defaultLandform;

    const telStr = telemetry
      ? `Disaster Possibility: ${telemetry.disasterPossibilityPct}%, Flood: ${telemetry.floodPossibilityPct}%, Wildfire: ${telemetry.wildfirePossibilityPct}% (FWI ${telemetry.fireRiskScore}/100 ${telemetry.fireRiskTier}), Wind: ${telemetry.windSpeedKmh} km/h ${telemetry.windCardinal} (Gusts ${telemetry.windGustsKmh} km/h), Rain 17d: ${telemetry.rainfallTotalMm} mm, Nearest Quake: ${telemetry.nearestQuakeMag ? `M${telemetry.nearestQuakeMag} at ${telemetry.nearestQuakeKm} km` : 'none nearby'}.`
      : 'Telemetry syncing.';

    const compStr = comparison
      ? `6M vs 1Y Most Recent Disaster (${comparison.scope}): ${
          comparison.mostRecentRegional?.title || comparison.mostRecentGlobal?.title || 'None'
        } (${comparison.mostRecentRegional?.relativeTime || comparison.mostRecentGlobal?.relativeTime || ''}). 6M Rain: ${comparison.weatherComparison.rain6mMm} mm vs Prior Year: ${comparison.weatherComparison.rainPriorYearMm} mm.`
      : '6M vs 1Y comparison syncing.';

    return `Region: ${activeAoi.name} | Location: ${locStr}\nTelemetry: ${telStr}\nLandforms: ${landformStr}\nComparison: ${compStr}`;
  }, [activeAoi, geoInspection, telemetry, comparison]);

  const handleSendAiMessage = useCallback(
    async (text: string, image?: { base64: string; mimeType: string; dataUrl: string }) => {
      const historySnapshot = aiMessages.slice(-6).map((m) => ({
        role: m.role,
        text: m.text,
      }));
      const userMsg: AiChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: text || 'Scan and describe this uploaded image.',
        timestampUtc: formatUtcClock(new Date()),
        imageDataUrl: image?.dataUrl,
      };
      setAiMessages((prev) => [...prev, userMsg]);
      setAiSending(true);

      try {
        const resp = await fetch('/api/ai/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            contextSummary,
            history: historySnapshot,
            imageBase64: image?.base64,
            imageMimeType: image?.mimeType,
          }),
        });
        const data = await resp.json();
        const assistantMsg: AiChatMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: resp.ok
            ? data.answer
            : data.error || 'Unable to reach ORBITAL AI right now. Please try again.',
          timestampUtc: formatUtcClock(new Date()),
          modelLabel: resp.ok ? data.modelLabel || 'Gemini 4 Hydrogen' : 'Image Scan Notice',
          epistemicSections: Array.isArray(data.epistemicSections) ? data.epistemicSections : [],
        };
        setAiMessages((prev) => [...prev, assistantMsg]);
      } catch {
        setAiMessages((prev) => [
          ...prev,
          {
            id: `a-err-${Date.now()}`,
            role: 'assistant',
            text: 'Network error while reaching ORBITAL AI. Check connection and try again.',
            timestampUtc: formatUtcClock(new Date()),
          },
        ]);
      } finally {
        setAiSending(false);
      }
    },
    [contextSummary, aiMessages]
  );

  const applySavedChecksToPlan = useCallback(
    (plan: UpcomingDisasterPlan, checks: Record<string, boolean>): UpcomingDisasterPlan => ({
      ...normalizeDisasterPlan(plan),
      precautions: plan.precautions.map((step) => {
        const key = `${plan.id}::${step.id}`;
        return key in checks ? { ...step, completed: checks[key] } : step;
      }),
    }),
    []
  );

  const runAutonomousPrediction = useCallback(
    async (withServerEnrichment = true) => {
      const baseline = predictUpcomingDisastersFromContext({
        telemetry,
        geoInspection: matchingGeo,
        comparison,
        activeAoi,
      }).map((p) => applySavedChecksToPlan(p, stepCheckMap));

      setPredictedPlans(baseline);

      if (!withServerEnrichment || !telemetry) return;
      setIsPredictingDisasters(true);
      try {
        const resp = await fetch('/api/disasters/predict', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            telemetry,
            geoInspection: matchingGeo,
            comparison,
            activeAoi,
          }),
        });
        if (resp.ok) {
          const data = await resp.json();
          if (Array.isArray(data?.plans) && data.plans.length > 0) {
            setPredictedPlans(
              (data.plans as UpcomingDisasterPlan[]).map((p) =>
                applySavedChecksToPlan(p, stepCheckMap)
              )
            );
          }
        }
      } catch {
        // Keep immediate baseline prediction
      } finally {
        setIsPredictingDisasters(false);
      }
    },
    [telemetry, matchingGeo, comparison, activeAoi, stepCheckMap, applySavedChecksToPlan]
  );

  useEffect(() => {
    const key = `${activeAoi.id}|${telemetry?.fetchedAtIso || 'base'}|${matchingGeo?.city || 'pending'}|${matchingGeo?.lat?.toFixed(2) || ''}`;
    if (lastPredictKeyRef.current === key) return;
    lastPredictKeyRef.current = key;
    void runAutonomousPrediction(Boolean(telemetry));
  }, [activeAoi.id, telemetry, matchingGeo, runAutonomousPrediction]);

  const preventionPlans = useMemo(
    () =>
      [...customPlans, ...predictedPlans].map((p) => applySavedChecksToPlan(p, stepCheckMap)),
    [customPlans, predictedPlans, stepCheckMap, applySavedChecksToPlan]
  );

  const handleCreateDisasterPlan = useCallback(
    async (input: CreateDisasterInput) => {
      setIsGeneratingPrecautions(true);
      setPrecautionsError(null);
      try {
        const resp = await fetch('/api/disasters/precautions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...input,
            telemetrySummary: contextSummary,
          }),
        });
        const data = await resp.json();
        const plan: UpcomingDisasterPlan = normalizeDisasterPlan(
          resp.ok && data?.plan
            ? (data.plan as UpcomingDisasterPlan)
            : buildFallbackPrecautionPlan(input, 'Domain Prevention Protocol')
        );
        setCustomPlans((prev) => [plan, ...prev].slice(0, 20));
        setActivePrecautionsPlanId(plan.id);
      } catch {
        const fallback = buildFallbackPrecautionPlan(input, 'Domain Prevention Protocol');
        setCustomPlans((prev) => [fallback, ...prev].slice(0, 20));
        setActivePrecautionsPlanId(fallback.id);
      } finally {
        setIsGeneratingPrecautions(false);
      }
    },
    [contextSummary]
  );

  const handleTogglePrecautionStep = useCallback((planId: string, stepId: string) => {
    const checkKey = `${planId}::${stepId}`;
    let nextChecked = true;

    const targetPlan = [...customPlans, ...predictedPlans].find((p) => p.id === planId);
    const targetStep = targetPlan?.precautions.find((s) => s.id === stepId);
    if (targetStep) {
      nextChecked = !targetStep.completed;
    }

    setStepCheckMap((prev) => ({
      ...prev,
      [checkKey]: nextChecked,
    }));

    setCustomPlans((prev) =>
      prev.map((plan) =>
        plan.id !== planId
          ? plan
          : {
              ...plan,
              precautions: plan.precautions.map((step) =>
                step.id === stepId ? { ...step, completed: nextChecked } : step
              ),
            }
      )
    );

    setPredictedPlans((prev) =>
      prev.map((plan) =>
        plan.id !== planId
          ? plan
          : {
              ...plan,
              precautions: plan.precautions.map((step) =>
                step.id === stepId ? { ...step, completed: nextChecked } : step
              ),
            }
      )
    );
  }, [customPlans, predictedPlans]);

  const handleDeleteDisasterPlan = useCallback((planId: string) => {
    setCustomPlans((prev) => prev.filter((p) => p.id !== planId));
    setActivePrecautionsPlanId((curr) => (curr === planId ? null : curr));
  }, []);

  const handleSharePlanToDispatch = useCallback(
    async (plan: UpcomingDisasterPlan) => {
      const isEm = plan.severity === 'EMERGENCY';
      if (isEm) {
        setEmergencyOverride(true);
      }
      await executeAgentDispatch(isEm ? 'emergency_escalation' : 'manual', isEm);
    },
    [executeAgentDispatch]
  );

  const liveCall = useOrbitalLiveCall({
    contextSummary,
    onToolDispatchBrief: async (emergency) => {
      if (emergency) {
        setEmergencyOverride(true);
      }
      await executeAgentDispatch(emergency ? 'emergency_escalation' : 'manual', emergency);
    },
    onToolFocusLocation: (target) => {
      handleSearchSelect(target);
    },
    onToolCreatePrecaution: async (payload) => {
      const allowedCats = new Set<UpcomingDisasterCategory>([
        'flood',
        'wildfire',
        'earthquake',
        'windstorm',
        'landslide',
        'volcano',
        'custom',
      ]);
      const cat = allowedCats.has(payload.category as UpcomingDisasterCategory)
        ? (payload.category as UpcomingDisasterCategory)
        : 'flood';
      const sev =
        payload.severity === 'EMERGENCY' || payload.severity === 'ADVISORY'
          ? payload.severity
          : 'WARNING';
      const city = geoInspection?.city || activeAoi.city;
      const country = geoInspection?.country || activeAoi.country;
      await handleCreateDisasterPlan({
        title: payload.title || 'Upcoming Hazard Threat',
        category: cat,
        locationLabel: `${city}, ${country}`,
        city,
        country,
        lat: geoInspection?.lat ?? activeAoi.center.lat,
        lng: geoInspection?.lng ?? activeAoi.center.lng,
        landformContext: geoInspection?.landformNarrative || activeAoi.defaultLandform,
        leadTime: payload.leadTime || '24 Hours',
        severity: sev,
        triggerNotes: payload.triggerNotes || 'Requested via ORBITAL AI Live Voice Agent',
      });
    },
  });

  const handleFlyToFeature = useCallback(
    (feat: TerrainFeature) => {
      triggerFlyTo(feat.lat, feat.lng, feat.kind === 'river' ? 8 : 10);
      void inspectLocation(feat.lat, feat.lng);
    },
    [triggerFlyTo, inspectLocation]
  );

  const allAoiOptions = useMemo(() => [...customAois, ...STUDY_AOIS], [customAois]);

  const activeGeeScript = useMemo(() => {
    const b = customBounds || activeAoi.bounds;
    return GEE_REFERENCE_SCRIPT.replace(
      'ee.Geometry.Rectangle([66.6, 24.1, 70.3, 28.5])',
      `ee.Geometry.Rectangle([${b.west.toFixed(3)}, ${b.south.toFixed(3)}, ${b.east.toFixed(3)}, ${b.north.toFixed(3)}])`
    ).replace('Map.centerObject(aoi, 7);', `Map.centerObject(aoi, ${activeAoi.zoom});`);
  }, [activeAoi, customBounds]);

  const activePrecautionsPlan = useMemo(
    () => preventionPlans.find((p) => p.id === activePrecautionsPlanId) || null,
    [preventionPlans, activePrecautionsPlanId]
  );

  const earthHeaderUrl = `https://earth.google.com/web/@${activeAoi.center.lat.toFixed(4)},${activeAoi.center.lng.toFixed(4)},1500a,45000d,35y,0h,0t,0r`;

  const fireBadgeClass =
    telemetry?.fireRiskTier === 'EXTREME' || telemetry?.fireRiskTier === 'VERY HIGH'
      ? 'border-orbital-fire/60 bg-orbital-fire/20 text-orbital-fire'
      : telemetry?.fireRiskTier === 'MODERATE' || telemetry?.fireRiskTier === 'HIGH'
      ? 'border-orbital-caution/60 bg-orbital-caution/20 text-orbital-caution'
      : 'border-orbital-wind/50 bg-orbital-wind/15 text-orbital-wind';

  return (
    <div className="flex min-h-screen flex-col bg-[#050911] text-orbital-text lg:h-screen lg:overflow-hidden">
      {/* Top Command Header */}
      <header className="no-print flex h-14 shrink-0 items-center justify-between gap-2 border-b border-orbital-border bg-[#070D19] px-3 sm:px-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-orbital-accent/50 bg-orbital-accent/15 text-orbital-accent">
              <Satellite className="h-4 w-4" />
            </div>
            <div className="leading-tight">
              <div className="font-display text-sm sm:text-base font-bold tracking-wider text-orbital-text">
                ORBITAL RESQ
              </div>
              <div
                data-testid="hackathon-top-banner"
                className="text-[10px] font-medium tracking-tight text-orbital-accent/90 truncate max-w-[240px] sm:max-w-none"
              >
                {HACKATHON_BANNER_TEXT}
              </div>
            </div>
          </div>

          <div className="hidden lg:flex items-center gap-2 truncate text-xs text-orbital-muted border-l border-orbital-border pl-3">
            <span className="h-2 w-2 rounded-full bg-orbital-wind shrink-0" />
            <span className="font-mono text-[11px] font-semibold text-orbital-wind shrink-0">
              LIVE TELEMETRY
            </span>
            <span className="text-orbital-muted/60">·</span>
            <span className="truncate text-orbital-text font-medium">{activeAoi.name}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="hidden xl:flex items-center gap-1.5 rounded-lg border border-orbital-border bg-[#0B1322] px-2.5 py-1 font-mono text-[11px] text-orbital-wind tabular-nums">
            <RefreshCw className={`h-3 w-3 ${telemetryLoading ? 'animate-spin' : ''}`} />
            <span>{utcNow}</span>
          </div>

          <button
            type="button"
            onClick={() => setShowTeamModal(true)}
            className="flex items-center gap-1.5 rounded-lg border border-orbital-wind/40 bg-[#0B1322] px-2.5 py-1.5 text-xs font-medium text-orbital-wind hover:border-orbital-wind whitespace-nowrap"
          >
            <Users className="h-3.5 w-3.5" />
            <span>Team RASH</span>
          </button>

          <button
            type="button"
            onClick={() => setShowArchModal(true)}
            className="hidden sm:flex items-center gap-1.5 rounded-lg border border-orbital-border bg-[#0B1322] px-2.5 py-1.5 text-xs text-orbital-muted hover:border-orbital-accent/60 hover:text-orbital-text whitespace-nowrap"
          >
            <Info className="h-3.5 w-3.5" />
            <span>Architecture</span>
          </button>

          <button
            type="button"
            onClick={() => setShowGeeModal(true)}
            className="hidden md:flex items-center gap-1.5 rounded-lg border border-orbital-border bg-[#0B1322] px-2.5 py-1.5 text-xs text-orbital-text hover:border-orbital-accent/60 whitespace-nowrap"
          >
            <Code2 className="h-3.5 w-3.5 text-orbital-accent" />
            <span>GEE Script</span>
          </button>

          <a
            href={earthHeaderUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 rounded-lg bg-orbital-accent px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[#050911] hover:opacity-90 whitespace-nowrap"
          >
            <span>Google Earth</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </header>

      {/* Main 3-Column Command Workspace (Responsive Stack on Mobile) */}
      <div className="flex flex-1 flex-col lg:flex-row lg:overflow-hidden">
        {/* Left Navigation Rail (Horizontal scrollable bar on mobile, sidebar on desktop) */}
        <nav
          aria-label="Primary Hazard Modules"
          className="no-print shrink-0 border-b border-orbital-border bg-[#070D19] lg:flex lg:w-56 lg:flex-col lg:justify-between lg:border-b-0 lg:border-r"
        >
          <div className="flex flex-row gap-1 overflow-x-auto p-2 lg:flex-col lg:overflow-y-auto lg:overflow-x-hidden lg:p-2.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeModule === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveModule(item.id)}
                  className={`flex shrink-0 items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors ${
                    isActive
                      ? 'border-orbital-accent/60 bg-orbital-surface text-orbital-text'
                      : 'border-transparent text-orbital-muted hover:bg-orbital-surface/50 hover:text-orbital-text'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${isActive ? 'text-orbital-accent' : 'text-orbital-muted'}`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold leading-tight whitespace-nowrap">
                      {item.label}
                    </div>
                    <div className="hidden lg:block truncate text-[10px] text-orbital-muted">
                      {item.subtitle}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="hidden lg:block border-t border-orbital-border p-3 space-y-2">
            <button
              type="button"
              onClick={() => {
                void fetchTelemetry(activeAoi.center.lat, activeAoi.center.lng, drynessOffset);
                void fetchComparison(activeAoi.center.lat, activeAoi.center.lng, comparisonScope);
              }}
              disabled={telemetryLoading}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-orbital-accent/40 bg-orbital-surface px-3 py-2 text-xs font-semibold text-orbital-accent hover:bg-orbital-surface-elevated disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${telemetryLoading ? 'animate-spin' : ''}`} />
              <span>Sync Live Telemetry</span>
            </button>
            <p className="text-[10px] leading-snug text-orbital-muted">
              Real-time Open-Meteo, USGS, NASA EONET, OSM Landforms &amp; Firebase History.
            </p>
          </div>
        </nav>

        {/* Center Interactive Satellite Map & Time Window Bar */}
        <main className="no-print flex min-w-0 flex-1 flex-col bg-[#050911]">
          <div className="relative h-[400px] sm:h-[430px] lg:h-auto lg:flex-1">
            <OrbitalMap
              activeAoi={activeAoi}
              customBounds={customBounds}
              probeCoords={probeCoords}
              telemetry={telemetry}
              geoInspection={geoInspection}
              baseMap={baseMap}
              onBaseMapChange={setBaseMap}
              layers={layers}
              onToggleLayer={handleToggleLayer}
              onMapProbe={handleMapProbe}
              onSearchSelect={handleSearchSelect}
              onCustomAoiDrawn={handleCustomAoiDrawn}
              onClearCustomAoi={() => setCustomBounds(null)}
              flyToCoords={flyToCoords}
            />
          </div>

          {/* Bottom Real-Time Window & Quick Comparison Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-orbital-border bg-[#070D19] px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-medium text-orbital-muted">
                Real-Time Window:
              </span>
              {TIME_WINDOWS.map((tw) => (
                <button
                  key={tw.id}
                  type="button"
                  onClick={() => setTimeWindow(tw.id)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    timeWindow === tw.id
                      ? 'border-orbital-accent bg-orbital-accent text-[#050911] font-semibold'
                      : 'border-orbital-border bg-orbital-panel text-orbital-muted hover:text-orbital-text'
                  }`}
                >
                  {tw.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setActiveModule('comparison')}
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  activeModule === 'comparison'
                    ? 'border-orbital-fire bg-orbital-fire/20 text-orbital-fire'
                    : 'border-orbital-accent/50 bg-orbital-accent/10 text-orbital-accent hover:bg-orbital-accent/20'
                }`}
              >
                <CalendarRange className="h-3 w-3" />
                <span>6M vs 1Y Comparison</span>
              </button>
            </div>

            <div className="hidden xl:block font-mono text-[10px] text-orbital-muted">
              Feeds: Open-Meteo · USGS Seismic · NASA EONET v3 · ERA5 · OSM Landforms
            </div>
          </div>
        </main>

        {/* Right Intelligence & Modules Panel */}
        <aside className="flex w-full shrink-0 flex-col border-t border-orbital-border orbital-panel-bg lg:w-[400px] xl:w-[430px] lg:border-l lg:border-t-0 lg:overflow-hidden">
          {/* Top Region Selector & 3-KPI Strip */}
          <div className="no-print shrink-0 border-b border-orbital-border p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="monitoring-region-select"
                className="text-xs font-medium text-orbital-muted"
              >
                Monitoring Region
              </label>
              <span
                className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${fireBadgeClass}`}
              >
                FIRE {telemetry?.fireRiskTier || 'LOW'}
              </span>
            </div>

            <select
              id="monitoring-region-select"
              value={activeAoi.id}
              onChange={(e) => {
                const found = allAoiOptions.find((a) => a.id === e.target.value);
                if (found) {
                  setCustomBounds(null);
                  setActiveAoi(found);
                }
              }}
              className="w-full rounded-lg border border-orbital-border bg-[#050911] px-3 py-2 text-xs font-medium text-orbital-text focus:border-orbital-accent focus:outline-none"
            >
              {allAoiOptions.map((aoi) => (
                <option key={aoi.id} value={aoi.id}>
                  {aoi.name}
                </option>
              ))}
            </select>

            <div className="grid grid-cols-3 gap-2">
              <div className="orbital-telemetry-card rounded-xl p-2.5">
                <div className="flex items-center justify-between text-[10px] text-orbital-muted">
                  <span>Live Wind</span>
                  <Wind className="h-3 w-3 text-orbital-wind" />
                </div>
                <div className="mt-1 font-mono text-base font-bold text-orbital-wind tabular-nums">
                  {telemetry ? Math.round(telemetry.windSpeedKmh) : '--'}{' '}
                  <span className="text-[10px] font-normal text-orbital-muted">km/h</span>
                </div>
                <div className="truncate font-mono text-[10px] text-orbital-muted tabular-nums">
                  {telemetry?.windCardinal || 'N'} · Gust {telemetry ? Math.round(telemetry.windGustsKmh) : '--'}
                </div>
              </div>

              <div className="orbital-telemetry-card rounded-xl p-2.5">
                <div className="flex items-center justify-between text-[10px] text-orbital-muted">
                  <span>Fire Risk</span>
                  <Flame className="h-3 w-3 text-orbital-fire" />
                </div>
                <div className="mt-1 font-mono text-base font-bold text-orbital-fire tabular-nums">
                  {telemetry ? telemetry.fireRiskScore : '--'}{' '}
                  <span className="text-[10px] font-normal text-orbital-muted">/100</span>
                </div>
                <div className="truncate font-mono text-[10px] text-orbital-muted tabular-nums">
                  {telemetry?.nearestFireKm != null ? `Nearest ${telemetry.nearestFireKm} km` : 'No fires nearby'}
                </div>
              </div>

              <div className="orbital-telemetry-card rounded-xl p-2.5">
                <div className="flex items-center justify-between text-[10px] text-orbital-muted">
                  <span>Rain 14d+3d</span>
                  <CloudRain className="h-3 w-3 text-orbital-accent" />
                </div>
                <div className="mt-1 font-mono text-base font-bold text-orbital-accent tabular-nums">
                  {telemetry ? telemetry.rainfallTotalMm : '--'}{' '}
                  <span className="text-[10px] font-normal text-orbital-muted">mm</span>
                </div>
                <div className="truncate font-mono text-[10px] text-orbital-muted tabular-nums">
                  {telemetry ? `${telemetry.temperatureC}°C · ${telemetry.humidityPct}% RH` : 'Syncing...'}
                </div>
              </div>
            </div>

            {(telemetryError || authNotice) && (
              <div className="rounded-lg border border-orbital-caution/50 bg-orbital-caution/10 px-2.5 py-1.5 text-[11px] text-[#FFD58E]">
                {telemetryError || authNotice}
              </div>
            )}

            {(liveCall.status === 'connected' || liveCall.status === 'connecting') && activeModule !== 'ai' && (
              <div
                data-testid="active-live-call-strip"
                className="flex items-center justify-between gap-2 rounded-lg border border-orbital-wind/60 bg-orbital-wind/12 px-2.5 py-1.5 text-[11px]"
              >
                <button
                  type="button"
                  onClick={() => {
                    setRequestedAiTab('call');
                    setActiveModule('ai');
                  }}
                  className="flex min-w-0 items-center gap-1.5 text-left font-semibold text-orbital-wind hover:underline"
                >
                  <PhoneCall className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate font-mono tabular-nums">
                    {liveCall.status === 'connected'
                      ? `LIVE CALL · ${formatCallDuration(liveCall.callSeconds)}`
                      : 'CONNECTING CALL...'}
                  </span>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={liveCall.toggleMicMute}
                    disabled={!liveCall.micActive}
                    aria-label={liveCall.isMicMuted ? 'Unmute call microphone' : 'Mute call microphone'}
                    className="rounded border border-orbital-border bg-[#050911] p-1 text-orbital-text disabled:opacity-40"
                  >
                    {liveCall.isMicMuted || !liveCall.micActive ? (
                      <MicOff className="h-3 w-3" />
                    ) : (
                      <Mic className="h-3 w-3 text-orbital-wind" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={liveCall.endCall}
                    aria-label="End active live call"
                    className="rounded bg-orbital-fire px-2 py-0.5 font-mono text-[10px] font-bold text-white"
                  >
                    <PhoneOff className="inline h-3 w-3" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Scrollable Active Module Content */}
          <div
            className={`min-h-0 flex-1 p-3.5 ${
              activeModule === 'ai'
                ? 'flex flex-col overflow-y-auto lg:overflow-hidden'
                : 'overflow-y-auto'
            }`}
          >
            {activeModule === 'overview' && (
              <OverviewPanel
                activeAoi={activeAoi}
                telemetry={telemetry}
                geoInspection={matchingGeo}
                comparison={comparison}
                latestBriefReport={activeBriefReport}
                dispatchCount={dispatchHistory.length}
                autoShareEnabled={autoShareEnabled}
                preventionCount={preventionPlans.length}
                topPredictedPlan={predictedPlans[0] || preventionPlans[0] || null}
                onSaveSnapshot={() => void handleSaveRecord()}
                onOpenComparison={() => setActiveModule('comparison')}
                onOpenPrevention={() => setActiveModule('prevention')}
                onOpenPlanWindow={(id) => setActivePrecautionsPlanId(id)}
                onOpenAgenticDispatch={() => setActiveModule('dispatch')}
                onOpenGeeModal={() => setShowGeeModal(true)}
                onExportKml={handleExportKml}
                onFlyToFeature={handleFlyToFeature}
              />
            )}

            {activeModule === 'fire' && (
              <FireDetectorPanel
                telemetry={telemetry}
                drynessOffset={drynessOffset}
                onDrynessChange={setDrynessOffset}
                onFlyTo={(lat, lng) => triggerFlyTo(lat, lng, 9)}
              />
            )}

            {activeModule === 'wind' && <WindDetectorPanel telemetry={telemetry} />}

            {activeModule === 'quake' && (
              <QuakeVolcanoPanel
                telemetry={telemetry}
                onFlyTo={(lat, lng) => triggerFlyTo(lat, lng, 8)}
              />
            )}

            {activeModule === 'flood' && (
              <FloodRadarPanel activeAoi={activeAoi} telemetry={telemetry} />
            )}

            <Suspense
              fallback={
                <div className="rounded-xl border border-orbital-border bg-[#070D19] p-4 font-mono text-xs text-orbital-accent">
                  Loading module...
                </div>
              }
            >
              {activeModule === 'comparison' && (
                <ComparisonWindow
                  data={comparison}
                  loading={comparisonLoading}
                  error={comparisonError}
                  scope={comparisonScope}
                  onScopeChange={setComparisonScope}
                  onRefresh={() =>
                    void fetchComparison(activeAoi.center.lat, activeAoi.center.lng, comparisonScope)
                  }
                  onFlyToEvent={(lat, lng) => triggerFlyTo(lat, lng, 8)}
                />
              )}

              {activeModule === 'prevention' && (
                <DisasterPreventionPanel
                  activeAoi={activeAoi}
                  geoInspection={matchingGeo}
                  plans={preventionPlans}
                  isPredicting={isPredictingDisasters}
                  isGenerating={isGeneratingPrecautions}
                  errorMessage={precautionsError}
                  onRefreshPredictions={() => runAutonomousPrediction(true)}
                  onCreatePlan={handleCreateDisasterPlan}
                  onOpenPlanWindow={(id) => setActivePrecautionsPlanId(id)}
                  onDeletePlan={handleDeleteDisasterPlan}
                  onShareToDispatch={handleSharePlanToDispatch}
                />
              )}

              {activeModule === 'history' && (
                <HistoryRecordsPanel
                  activeAoi={activeAoi}
                  telemetry={telemetry}
                  records={records}
                  userEmail={user?.email || null}
                  onGoogleSync={() => void handleGoogleSync()}
                  onSignOut={() => void handleSignOut()}
                  onSaveRecord={(note) => void handleSaveRecord(note)}
                  onDeleteRecord={(id) => void handleDeleteRecord(id)}
                  onFlyToRecord={(rec) => triggerFlyTo(rec.lat, rec.lng, 9)}
                  onOpenComparisonWindow={() => setActiveModule('comparison')}
                />
              )}

              {activeModule === 'ai' && (
                <OrbitalAiPanel
                  messages={aiMessages}
                  isSending={aiSending}
                  contextSummary={contextSummary}
                  onSendMessage={handleSendAiMessage}
                  onClearChat={() => setAiMessages([])}
                  agentReport={activeBriefReport}
                  dispatches={dispatchHistory}
                  autoShareEnabled={autoShareEnabled}
                  onToggleAutoShare={() => setAutoShareEnabled((v) => !v)}
                  emergencyOverride={emergencyOverride}
                  onToggleEmergencyOverride={handleToggleEmergencyOverride}
                  isDispatching={isDispatching}
                  dispatchError={dispatchError}
                  customWebhookUrl={customWebhookUrl}
                  onWebhookUrlChange={setCustomWebhookUrl}
                  onDispatchNow={(forceEm) =>
                    executeAgentDispatch(
                      forceEm ? 'emergency_escalation' : 'manual',
                      Boolean(forceEm)
                    )
                  }
                  liveCall={liveCall}
                  requestedSubTab={requestedAiTab}
                  onSubTabChange={setRequestedAiTab}
                />
              )}

              {activeModule === 'dispatch' && (
                <AgenticDispatchPanel
                  report={activeBriefReport}
                  dispatches={dispatchHistory}
                  autoShareEnabled={autoShareEnabled}
                  onToggleAutoShare={() => setAutoShareEnabled((v) => !v)}
                  emergencyOverride={emergencyOverride}
                  onToggleEmergencyOverride={handleToggleEmergencyOverride}
                  isDispatching={isDispatching}
                  dispatchError={dispatchError}
                  customWebhookUrl={customWebhookUrl}
                  onWebhookUrlChange={setCustomWebhookUrl}
                  onDispatchNow={(forceEm) =>
                    executeAgentDispatch(
                      forceEm ? 'emergency_escalation' : 'manual',
                      Boolean(forceEm)
                    )
                  }
                />
              )}

              {activeModule === 'rainfall' && (
                <RainfallPanel activeAoi={activeAoi} telemetry={telemetry} />
              )}

              {activeModule === 'sos' && (
                <LiveSosFeedPanel
                  telemetry={telemetry}
                  onFlyTo={(lat, lng) => triggerFlyTo(lat, lng, 8)}
                />
              )}

              {activeModule === 'reports' && (
                <ReportsPanel
                  activeAoi={activeAoi}
                  telemetry={telemetry}
                  geoInspection={matchingGeo}
                  comparison={comparison}
                  latestBriefReport={activeBriefReport}
                  dispatches={dispatchHistory}
                  preventionPlans={preventionPlans}
                />
              )}

              {activeModule === 'challenge' && (
                <EventChallengePanel
                  contextSummary={contextSummary}
                  onApplyToAiChat={(prompt) => {
                    setRequestedAiTab('chat');
                    setActiveModule('ai');
                    void handleSendAiMessage(prompt);
                  }}
                />
              )}
            </Suspense>
          </div>
        </aside>
      </div>

      {/* Separate Whole Precautions & Prevention Instructions Window */}
      {activePrecautionsPlan && (
        <Suspense fallback={null}>
          <PrecautionsModalWindow
            plan={activePrecautionsPlan}
            onClose={() => setActivePrecautionsPlanId(null)}
            onToggleStep={handleTogglePrecautionStep}
            onShareToDispatch={handleSharePlanToDispatch}
          />
        </Suspense>
      )}

      {/* Team RASH & GDG ISB Hackathon Credits Modal */}
      {showTeamModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Project of Team RASH for GDG ISB Hackathon"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowTeamModal(false);
          }}
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-2xl border border-orbital-border bg-orbital-panel p-5 shadow-2xl space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-orbital-wind">
                  {HACKATHON_BANNER_TEXT}
                </div>
                <h3 className="mt-0.5 font-display text-base font-bold text-orbital-text">
                  ORBITAL RESQ · Team RASH Roster &amp; Roles
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowTeamModal(false)}
                aria-label="Close Team RASH modal"
                className="rounded-lg p-1 text-orbital-muted hover:bg-orbital-surface hover:text-orbital-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              {TEAM_MEMBERS.map((member) => (
                <div
                  key={member.name}
                  className={`rounded-xl border p-3 ${
                    member.isLead
                      ? 'border-orbital-accent/50 bg-[#081623]'
                      : 'border-orbital-border bg-[#070D19]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-xs font-bold text-orbital-text">
                      {member.name}
                    </span>
                    <span className="rounded border border-orbital-accent/40 bg-orbital-accent/10 px-2 py-0.5 font-mono text-[10px] text-orbital-accent">
                      {member.roleTitle}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-orbital-muted">
                    {member.responsibilities}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Architecture & Google Ecosystem Modal */}
      {showArchModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ORBITAL RESQ System Architecture"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowArchModal(false);
          }}
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-xl rounded-2xl border border-orbital-border bg-orbital-panel p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-mono text-[10px] font-semibold text-orbital-wind">
                  {HACKATHON_BANNER_TEXT}
                </div>
                <h3 className="font-display text-base font-bold text-orbital-text">
                  ORBITAL RESQ · Architecture &amp; Google Ecosystem
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowArchModal(false)}
                aria-label="Close architecture modal"
                className="rounded-lg p-1 text-orbital-muted hover:bg-orbital-surface hover:text-orbital-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs text-orbital-muted leading-relaxed">
              <p>
                <strong className="text-orbital-text">Problem &amp; Solution:</strong> Unifies fragmented satellite hazard alerts, terrain/landform context, preventive action checklists, and automated agency dispatch into one live command deck so emergency teams can prevent and contain disasters before impact.
              </p>
              <p>
                <strong className="text-orbital-text">Google Ecosystem Stack:</strong> Built with{' '}
                <span className="text-orbital-accent">Gemini Live API</span> (two-way live phone voice agent with function-calling tools),{' '}
                <span className="text-orbital-accent">Gemini 4 Hydrogen</span> (multimodal hazard analysis, structured prevention plans &amp; agentic briefs),{' '}
                <span className="text-orbital-accent">Gemini Transcribe &amp; TTS</span>,{' '}
                <span className="text-orbital-accent">Firebase Auth &amp; Cloud Firestore</span>, and{' '}
                <span className="text-orbital-accent">Google Earth &amp; Earth Engine</span> (3D terrain inspection + live AOI Sentinel-1 SAR pipeline).
              </p>
              <p>
                <strong className="text-orbital-text">Live Telemetry &amp; Geography:</strong> Open-Meteo 9-sector wind/precipitation + ERA5 6M vs 1Y reanalysis, NASA EONET v3 wildfires/volcanoes/storms, USGS M2.5+ earthquakes, and OSM Nominatim + Overpass landform mapping (mountains, lakes, rivers, grounds).
              </p>
              <p>
                <strong className="text-orbital-text">Team RASH:</strong> Lead <strong className="text-orbital-text">Muhammad Rumaan</strong> (AI implementation, module training &amp; APIs) · <strong className="text-orbital-text">Hussain Muhammad</strong> (Demo Videos) · <strong className="text-orbital-text">Arrosh</strong> (Idea Development &amp; Upgrades) · <strong className="text-orbital-text">Somia</strong> (Presentation, Report Handling &amp; Operations).
              </p>
            </div>
          </div>
        </div>
      )}

      {/* GEE Script Modal */}
      {showGeeModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Google Earth Engine Reference Script"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGeeModal(false);
          }}
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-orbital-border bg-orbital-panel p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-orbital-text">
                Google Earth Engine · Sentinel-1 SAR ({activeAoi.city}, {activeAoi.country})
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(activeGeeScript);
                    setCopiedGee(true);
                    window.setTimeout(() => setCopiedGee(false), 1800);
                  }}
                  className="flex items-center gap-1 rounded-lg bg-orbital-accent px-3 py-1.5 text-xs font-semibold text-[#050911]"
                >
                  {copiedGee ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedGee ? 'Copied' : 'Copy Script'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowGeeModal(false)}
                  aria-label="Close GEE script modal"
                  className="rounded-lg p-1 text-orbital-muted hover:bg-orbital-surface hover:text-orbital-text"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <pre className="max-h-96 overflow-auto rounded-xl border border-orbital-border bg-[#050911] p-3.5 font-mono text-[11px] leading-relaxed text-orbital-accent">
              {activeGeeScript}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
