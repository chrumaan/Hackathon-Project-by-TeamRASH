import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';
import {
  haversineKm,
  degToCardinal,
  computeBeaufort,
  computeFireWeatherScore,
  computeMultiHazardComposite,
  classifyLandformFromElevationAndFeatures,
  formatComparisonDelta,
  formatRelativeTime,
  determineMostRecentDisaster,
} from './src/utils/hazardMath.ts';
import { CURATED_LANDFORMS, STUDY_AOIS } from './src/data/pakistanBaseline.ts';
import {
  buildBriefIncidentPacket,
  buildDispatchLogEntry,
} from './src/utils/agentDispatch.ts';
import {
  buildFallbackPrecautionPlan,
  predictUpcomingDisastersFromContext,
  type CreateDisasterInput,
} from './src/utils/disasterPrecautions.ts';
import {
  ORBITAL_AI_CHAT_SYSTEM_INSTRUCTION,
  ORBITAL_LIVE_SYSTEM_INSTRUCTION_PREFIX,
  buildIntelligentFallbackResponse,
  detectImageMimeFromBase64,
} from './src/utils/aiResponder.ts';
import type {
  TerrainFeature,
  EonetHazardEvent,
  UsgsQuakeEvent,
  RecentDisasterSummary,
  ComparisonCategoryRow,
  DispatchLogEntry,
  LiveTelemetryPayload,
  GeoInspectionResult,
  DisasterComparisonPayload,
  DisasterTimelineEntry,
  EarlyStagePreventability,
  PreImpactTimelineStage,
  PrecautionPhase,
  UpcomingDisasterCategory,
  UpcomingDisasterPlan,
  StudyAoi,
} from './src/types/orbital.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getTtsGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getLiveGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const aiClient = getGeminiClient();
const ttsClient = getTtsGeminiClient();
const liveAiClient = getLiveGeminiClient();

async function fetchJsonWithTimeout(url: string, timeoutMs = 8000, headers: Record<string, string> = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'OrbitalResq/2.0 (geospatial-intelligence)',
        ...headers,
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from upstream`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function clampCoord(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function mapEonetCategory(id: string): EonetHazardEvent['category'] {
  if (id === 'wildfires') return 'wildfires';
  if (id === 'volcanoes') return 'volcanoes';
  if (id === 'severeStorms') return 'severeStorms';
  if (id === 'floods') return 'floods';
  if (id === 'landslides') return 'landslides';
  if (id === 'drought') return 'drought';
  return 'other';
}

function extractEonetCoords(geom: any): { lat: number; lng: number; dateIso: string } | null {
  if (!geom) return null;
  const dateIso = typeof geom.date === 'string' ? geom.date : new Date().toISOString();
  const coords = geom.coordinates;
  if (!coords) return null;
  if (geom.type === 'Point' && Array.isArray(coords) && coords.length >= 2) {
    return { lng: Number(coords[0]), lat: Number(coords[1]), dateIso };
  }
  if (geom.type === 'Polygon' && Array.isArray(coords?.[0]?.[0])) {
    const ring = coords[0] as number[][];
    const sum = ring.reduce(
      (acc, pt) => ({ lng: acc.lng + Number(pt[0]), lat: acc.lat + Number(pt[1]) }),
      { lng: 0, lat: 0 }
    );
    return {
      lng: sum.lng / ring.length,
      lat: sum.lat / ring.length,
      dateIso,
    };
  }
  return null;
}

function fallbackCityCountryFromCoords(lat: number, lng: number): {
  city: string;
  country: string;
  adminRegion: string;
} {
  let nearest = STUDY_AOIS[0];
  let best = Infinity;
  for (const aoi of STUDY_AOIS) {
    const d = haversineKm(lat, lng, aoi.center.lat, aoi.center.lng);
    if (d < best) {
      best = d;
      nearest = aoi;
    }
  }
  if (lat >= 23.5 && lat <= 37.5 && lng >= 60.8 && lng <= 77.8) {
    return {
      city: best < 180 ? nearest.city : 'Indus Basin Sector',
      country: 'Pakistan',
      adminRegion: nearest.regionLabel,
    };
  }
  return {
    city: `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'} Sector`,
    country: 'International Zone',
    adminRegion: 'Global Telemetry Grid',
  };
}

function formatIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  const telemetryCache = new Map<string, { expiresAt: number; payload: any }>();
  const geoCache = new Map<string, { expiresAt: number; payload: any }>();

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  // 1. Live Multi-Hazard Telemetry (Open-Meteo + NASA EONET + USGS)
  app.get('/api/telemetry/live', async (req, res) => {
    const lat = clampCoord(req.query.lat, -85, 85, 30.375);
    const lng = clampCoord(req.query.lng, -180, 180, 69.345);
    const drynessOffset = clampCoord(req.query.drynessOffset, -25, 25, 0);
    const cacheKey = `${lat.toFixed(2)}:${lng.toFixed(2)}:${drynessOffset}`;
    const cached = telemetryCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return res.json(cached.payload);
    }

    try {
      const sectorOffsets = [
        { sector: 'NW', dLat: 0.75, dLng: -0.75 },
        { sector: 'N', dLat: 0.75, dLng: 0 },
        { sector: 'NE', dLat: 0.75, dLng: 0.75 },
        { sector: 'W', dLat: 0, dLng: -0.75 },
        { sector: 'C', dLat: 0, dLng: 0 },
        { sector: 'E', dLat: 0, dLng: 0.75 },
        { sector: 'SW', dLat: -0.75, dLng: -0.75 },
        { sector: 'S', dLat: -0.75, dLng: 0 },
        { sector: 'SE', dLat: -0.75, dLng: 0.75 },
      ];

      const latsParam = sectorOffsets.map((s) => (lat + s.dLat).toFixed(4)).join(',');
      const lngsParam = sectorOffsets.map((s) => (lng + s.dLng).toFixed(4)).join(',');

      const centerWeatherUrl =
        `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}` +
        `&current=temperature_2m,relative_humidity_2m,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m` +
        `&hourly=wind_speed_10m,wind_gusts_10m&daily=precipitation_sum&past_days=14&forecast_days=3&timezone=UTC`;

      const gridWindUrl =
        `https://api.open-meteo.com/v1/forecast?latitude=${latsParam}&longitude=${lngsParam}` +
        `&current=wind_speed_10m,wind_direction_10m,wind_gusts_10m&timezone=UTC`;

      const eonetUrl = 'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=85';

      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
      const usgsUrl =
        `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=${encodeURIComponent(sevenDaysAgo)}` +
        `&minmagnitude=2.5&limit=250&orderby=time`;

      const [weatherRes, gridRes, eonetRes, usgsRes] = await Promise.allSettled([
        fetchJsonWithTimeout(centerWeatherUrl, 9000),
        fetchJsonWithTimeout(gridWindUrl, 9000),
        fetchJsonWithTimeout(eonetUrl, 9000),
        fetchJsonWithTimeout(usgsUrl, 9000),
      ]);

      // Parse center weather
      const wData = weatherRes.status === 'fulfilled' ? weatherRes.value : null;
      const current = wData?.current || {};
      const windSpeedKmh = Math.round((Number(current.wind_speed_10m) || 6) * 10) / 10;
      const windGustsKmh = Math.round((Number(current.wind_gusts_10m) || windSpeedKmh * 1.5) * 10) / 10;
      const windDirectionDeg = Math.round(Number(current.wind_direction_10m) || 320);
      const temperatureC = Math.round((Number(current.temperature_2m) || 19.5) * 10) / 10;
      const humidityPct = Math.round(Number(current.relative_humidity_2m) || 52);
      const pressureHpa = Math.round(Number(current.surface_pressure) || 1012);

      const beaufort = computeBeaufort(windSpeedKmh);
      const fireMetrics = computeFireWeatherScore(
        temperatureC,
        humidityPct,
        windSpeedKmh,
        windGustsKmh,
        drynessOffset
      );

      // Parse 14d + 3d daily rain
      const dailyDates: string[] = Array.isArray(wData?.daily?.time) ? wData.daily.time : [];
      const dailySums: number[] = Array.isArray(wData?.daily?.precipitation_sum)
        ? wData.daily.precipitation_sum
        : [];
      const todayIso = formatIsoDate(new Date());
      const dailyRain = dailyDates.map((d, i) => ({
        date: d,
        rainMm: Math.round((Number(dailySums[i]) || 0) * 10) / 10,
        isForecast: d > todayIso,
      }));
      const rainfallTotalMm =
        Math.round(dailyRain.reduce((sum, p) => sum + p.rainMm, 0) * 10) / 10;
      const maxDailyRainMm = dailyRain.reduce((mx, p) => Math.max(mx, p.rainMm), 0);
      const rainDaysOver20Mm = dailyRain.filter((p) => p.rainMm >= 20).length;

      // Parse hourly wind (-24h to +48h)
      const hTimes: string[] = Array.isArray(wData?.hourly?.time) ? wData.hourly.time : [];
      const hSpeed: number[] = Array.isArray(wData?.hourly?.wind_speed_10m)
        ? wData.hourly.wind_speed_10m
        : [];
      const hGusts: number[] = Array.isArray(wData?.hourly?.wind_gusts_10m)
        ? wData.hourly.wind_gusts_10m
        : [];
      const nowIsoHour = new Date().toISOString().slice(0, 13);
      const hourlyWind = hTimes
        .map((t, idx) => ({
          timeIso: t,
          speedKmh: Math.round((Number(hSpeed[idx]) || 0) * 10) / 10,
          gustsKmh: Math.round((Number(hGusts[idx]) || 0) * 10) / 10,
          isForecast: t.slice(0, 13) > nowIsoHour,
        }))
        .slice(-72);

      // Parse 9-sector wind grid
      const gridArr = gridRes.status === 'fulfilled' && Array.isArray(gridRes.value)
        ? gridRes.value
        : gridRes.status === 'fulfilled' && gridRes.value
        ? [gridRes.value]
        : [];

      const windSectors = sectorOffsets.map((offset, idx) => {
        const item = gridArr[idx]?.current;
        return {
          sector: offset.sector,
          lat: Number((lat + offset.dLat).toFixed(4)),
          lng: Number((lng + offset.dLng).toFixed(4)),
          speedKmh: Math.round((Number(item?.wind_speed_10m) ?? windSpeedKmh) * 10) / 10,
          gustsKmh: Math.round((Number(item?.wind_gusts_10m) ?? windGustsKmh) * 10) / 10,
          directionDeg: Math.round(Number(item?.wind_direction_10m) ?? windDirectionDeg),
        };
      });

      // Parse NASA EONET events
      const eRaw: any[] =
        eonetRes.status === 'fulfilled' && Array.isArray(eonetRes.value?.events)
          ? eonetRes.value.events
          : [];

      const eonetEvents: EonetHazardEvent[] = [];
      for (const ev of eRaw) {
        const catObj = ev?.categories?.[0];
        const category = mapEonetCategory(catObj?.id || 'other');
        const geom = Array.isArray(ev?.geometry) ? ev.geometry[ev.geometry.length - 1] : null;
        const pt = extractEonetCoords(geom);
        if (!pt || !Number.isFinite(pt.lat) || !Number.isFinite(pt.lng)) continue;
        eonetEvents.push({
          id: String(ev.id),
          title: String(ev.title || 'Unnamed Hazard'),
          category,
          categoryLabel: String(catObj?.title || 'Natural Event'),
          lat: pt.lat,
          lng: pt.lng,
          dateIso: pt.dateIso,
          sourceLabel: String(ev?.sources?.[0]?.id || 'EONET'),
          sourceUrl: String(ev?.sources?.[0]?.url || ev?.link || 'https://eonet.gsfc.nasa.gov/'),
          distanceKm: haversineKm(lat, lng, pt.lat, pt.lng),
        });
      }

      const fires = eonetEvents
        .filter((e) => e.category === 'wildfires')
        .sort((a, b) => a.distanceKm - b.distanceKm);
      const volcanoes = eonetEvents
        .filter((e) => e.category === 'volcanoes')
        .sort((a, b) => a.distanceKm - b.distanceKm);
      const stormsAndFloods = eonetEvents
        .filter((e) => e.category === 'severeStorms' || e.category === 'floods' || e.category === 'landslides')
        .sort((a, b) => a.distanceKm - b.distanceKm);

      // Parse USGS quakes
      const qRaw: any[] =
        usgsRes.status === 'fulfilled' && Array.isArray(usgsRes.value?.features)
          ? usgsRes.value.features
          : [];
      const quakes: UsgsQuakeEvent[] = qRaw
        .map((f) => {
          const c = f?.geometry?.coordinates || [];
          const props = f?.properties || {};
          const qLng = Number(c[0]);
          const qLat = Number(c[1]);
          const depthKm = Math.round((Number(c[2]) || 10) * 10) / 10;
          if (!Number.isFinite(qLat) || !Number.isFinite(qLng)) return null;
          return {
            id: String(f.id),
            place: String(props.place || 'Seismic Event'),
            mag: Math.round((Number(props.mag) || 2.5) * 10) / 10,
            depthKm,
            lat: qLat,
            lng: qLng,
            timeIso: new Date(Number(props.time) || Date.now()).toISOString(),
            url: String(props.url || 'https://earthquake.usgs.gov/'),
            distanceKm: haversineKm(lat, lng, qLat, qLng),
          };
        })
        .filter((q): q is UsgsQuakeEvent => Boolean(q))
        .sort((a, b) => a.distanceKm - b.distanceKm);

      const nearestFireKm = fires[0]?.distanceKm ?? null;
      const nearbyFireCount = fires.filter((f) => f.distanceKm <= 250).length;
      const nearestQuakeMag = quakes[0]?.mag ?? null;
      const nearestQuakeKm = quakes[0]?.distanceKm ?? null;
      const nearestVolcanoKm = volcanoes[0]?.distanceKm ?? null;

      const composite = computeMultiHazardComposite({
        fireScore: fireMetrics.score,
        rainfallTotalMm,
        maxDailyRainMm,
        nearestQuakeMag,
        nearestQuakeKm,
        nearestVolcanoKm,
        nearbyFireCount,
      });

      const telemetryPayload = {
        fetchedAtIso: new Date().toISOString(),
        center: { lat, lng },
        windSpeedKmh,
        windGustsKmh,
        windDirectionDeg,
        windCardinal: degToCardinal(windDirectionDeg),
        beaufortScale: beaufort.scale,
        beaufortLabel: beaufort.label,
        temperatureC,
        humidityPct,
        pressureHpa,
        fireRiskScore: fireMetrics.score,
        fireRiskTier: fireMetrics.tier,
        vpdKpa: fireMetrics.vpdKpa,
        spreadIndex: fireMetrics.spreadIndex,
        rainfallTotalMm,
        maxDailyRainMm,
        rainDaysOver20Mm,
        ...composite,
        windSectors,
        dailyRain,
        hourlyWind,
        fires: fires.slice(0, 40),
        volcanoes: volcanoes.slice(0, 20),
        stormsAndFloods: stormsAndFloods.slice(0, 25),
        quakes: quakes.slice(0, 60),
        nearestFireKm,
        nearestQuakeMag,
        nearestQuakeKm,
        nearestVolcanoKm,
        nearbyFireCount,
      };
      if (telemetryCache.size > 60) telemetryCache.clear();
      telemetryCache.set(cacheKey, { expiresAt: Date.now() + 45_000, payload: telemetryPayload });
      res.json(telemetryPayload);
    } catch (err: any) {
      res.status(502).json({
        error: err?.message || 'Failed to fetch live telemetry feeds',
      });
    }
  });

  // 2. Geo Inspection: City & Country + Elevation/Slope + Mountains, Lakes, Rivers & Grounds
  app.get('/api/geo/inspect', async (req, res) => {
    const lat = clampCoord(req.query.lat, -85, 85, 26.85);
    const lng = clampCoord(req.query.lng, -180, 180, 68.15);
    const geoCacheKey = `${lat.toFixed(3)}:${lng.toFixed(3)}`;
    const cachedGeo = geoCache.get(geoCacheKey);
    if (cachedGeo && cachedGeo.expiresAt > Date.now()) {
      return res.json(cachedGeo.payload);
    }

    try {
      const delta = 0.015;
      const elevLats = [lat, lat + delta, lat - delta, lat, lat].map((v) => v.toFixed(4)).join(',');
      const elevLngs = [lng, lng, lng, lng + delta, lng - delta].map((v) => v.toFixed(4)).join(',');

      const elevUrl = `https://api.open-meteo.com/v1/elevation?latitude=${elevLats}&longitude=${elevLngs}`;
      const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(5)}&lon=${lng.toFixed(5)}&zoom=12&addressdetails=1`;

      // Overpass query for natural peaks, lakes, rivers, and grounds within ~45 km
      const overpassQuery = `
        [out:json][timeout:6];
        (
          node["natural"~"peak|volcano|saddle"](around:55000,${lat.toFixed(4)},${lng.toFixed(4)});
          way["natural"~"water|wetland|sand|heath|grassland|valley"](around:35000,${lat.toFixed(4)},${lng.toFixed(4)});
          way["waterway"~"river|canal"](around:35000,${lat.toFixed(4)},${lng.toFixed(4)});
          node["natural"~"valley|ridge|bay"](around:45000,${lat.toFixed(4)},${lng.toFixed(4)});
        );
        out center tags 25;
      `.trim();
      const overpassUrl = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(overpassQuery)}`;

      const [elevRes, nomRes, overRes] = await Promise.allSettled([
        fetchJsonWithTimeout(elevUrl, 4000),
        fetchJsonWithTimeout(nomUrl, 4000, { 'Accept-Language': 'en' }),
        fetchJsonWithTimeout(overpassUrl, 2800),
      ]);

      // Elevation & slope
      let elevationM = 58;
      let slopeDeg = 1.1;
      if (elevRes.status === 'fulfilled' && Array.isArray(elevRes.value?.elevation)) {
        const els = elevRes.value.elevation.map((e: any) => Number(e) || 0);
        elevationM = Math.round(els[0] * 10) / 10;
        const dzNs = Math.abs((els[1] ?? els[0]) - (els[2] ?? els[0]));
        const dzEw = Math.abs((els[3] ?? els[0]) - (els[4] ?? els[0]));
        const rise = Math.sqrt(dzNs * dzNs + dzEw * dzEw);
        const runM = 2 * delta * 111320;
        slopeDeg = Math.round(((Math.atan2(rise, runM) * 180) / Math.PI) * 10) / 10;
      }

      // City & Country resolution
      const fallback = fallbackCityCountryFromCoords(lat, lng);
      let city = fallback.city;
      let country = fallback.country;
      let adminRegion = fallback.adminRegion;

      if (nomRes.status === 'fulfilled' && nomRes.value?.address) {
        const addr = nomRes.value.address;
        city =
          addr.city ||
          addr.municipality ||
          addr.town ||
          addr.county ||
          addr.village ||
          addr.state_district ||
          addr.state ||
          fallback.city;
        country = addr.country || fallback.country;
        adminRegion = addr.state || addr.region || addr.county || fallback.adminRegion;
      }

      // Parse Overpass terrain features (Mountains, Lakes, Rivers, Grounds)
      const features: TerrainFeature[] = [];
      const seenNames = new Set<string>();

      if (overRes.status === 'fulfilled' && Array.isArray(overRes.value?.elements)) {
        for (const el of overRes.value.elements) {
          const tags = el.tags || {};
          const name = tags['name:en'] || tags.name;
          if (!name || seenNames.has(name.toLowerCase())) continue;

          const fLat = Number(el.lat ?? el.center?.lat);
          const fLng = Number(el.lon ?? el.center?.lon);
          if (!Number.isFinite(fLat) || !Number.isFinite(fLng)) continue;

          let kind: TerrainFeature['kind'] | null = null;
          let subType = '';
          if (tags.natural === 'peak' || tags.natural === 'volcano' || tags.natural === 'ridge') {
            kind = 'mountain';
            subType = tags.natural === 'volcano' ? 'Volcanic Peak' : 'Mountain Peak / Ridge';
          } else if (tags.waterway === 'river' || tags.waterway === 'canal') {
            kind = 'river';
            subType = tags.waterway === 'canal' ? 'Irrigation / Drainage Canal' : 'River Channel';
          } else if (tags.natural === 'water' || tags.water === 'lake' || tags.water === 'reservoir') {
            kind = 'lake';
            subType = tags.water === 'reservoir' ? 'Reservoir Lake' : 'Lake / Water Basin';
          } else if (
            tags.natural === 'wetland' ||
            tags.natural === 'sand' ||
            tags.natural === 'heath' ||
            tags.natural === 'grassland' ||
            tags.natural === 'valley'
          ) {
            kind = 'ground';
            subType = `${String(tags.natural).charAt(0).toUpperCase() + String(tags.natural).slice(1)} Ground`;
          }

          if (!kind) continue;
          seenNames.add(name.toLowerCase());
          const dist = haversineKm(lat, lng, fLat, fLng);
          const elM = tags.ele ? Number(tags.ele) : undefined;
          features.push({
            id: `osm-${el.id}`,
            name: String(name),
            kind,
            subType,
            lat: fLat,
            lng: fLng,
            elevationM: Number.isFinite(elM) ? elM : undefined,
            distanceKm: dist,
            description: `${subType} located ${dist} km from ${city}, ${country}.`,
          });
        }
      }

      // Merge nearest curated physical geography features so Mountains, Lakes, Rivers, Grounds are always represented
      const curatedWithDist = CURATED_LANDFORMS.map((item) => ({
        ...item,
        distanceKm: haversineKm(lat, lng, item.lat, item.lng),
      })).sort((a, b) => a.distanceKm - b.distanceKm);

      const kinds: TerrainFeature['kind'][] = ['mountain', 'lake', 'river', 'ground'];
      for (const k of kinds) {
        const existingOfKind = features.filter((f) => f.kind === k);
        if (existingOfKind.length < 2) {
          const nearestCurated = curatedWithDist
            .filter((c) => c.kind === k && c.distanceKm <= 650 && !seenNames.has(c.name.toLowerCase()))
            .slice(0, 2 - existingOfKind.length);
          for (const nc of nearestCurated) {
            seenNames.add(nc.name.toLowerCase());
            features.push(nc);
          }
        }
      }

      features.sort((a, b) => a.distanceKm - b.distanceKm);

      const hasMountain = features.some((f) => f.kind === 'mountain' && f.distanceKm <= 120);
      const hasLake = features.some((f) => f.kind === 'lake' && f.distanceKm <= 60);
      const hasRiver = features.some((f) => f.kind === 'river' && f.distanceKm <= 60);

      const landformClass = classifyLandformFromElevationAndFeatures(
        elevationM,
        slopeDeg,
        hasLake,
        hasRiver,
        hasMountain
      );

      const nearestMtn = features.find((f) => f.kind === 'mountain');
      const nearestLake = features.find((f) => f.kind === 'lake');
      const nearestRiver = features.find((f) => f.kind === 'river');
      const nearestGround = features.find((f) => f.kind === 'ground');

      const narrativeParts: string[] = [
        `${city}, ${country} sits at ${elevationM} m ASL (${slopeDeg}° terrain slope) on ${landformClass.toLowerCase()}.`,
      ];
      if (nearestMtn) {
        narrativeParts.push(
          `Mountains: ${nearestMtn.name} (${nearestMtn.elevationM ? `${nearestMtn.elevationM} m, ` : ''}${nearestMtn.distanceKm} km away).`
        );
      }
      if (nearestRiver) {
        narrativeParts.push(`Rivers: ${nearestRiver.name} (${nearestRiver.distanceKm} km away).`);
      }
      if (nearestLake) {
        narrativeParts.push(`Lakes: ${nearestLake.name} (${nearestLake.distanceKm} km away).`);
      }
      if (nearestGround) {
        narrativeParts.push(`Grounds: ${nearestGround.name} (${nearestGround.distanceKm} km away).`);
      }

      // Estimate SAR delta based on proximity to floodplain/lake depression
      const isLowBasin = elevationM < 90 && (hasRiver || hasLake);
      const estimatedSarDeltaDb = isLowBasin ? -3.4 : -0.8;
      const sarStatus = isLowBasin
        ? 'Low-Elevation Water/Floodplain Basin'
        : 'Elevated / Upland Surface';

      const geoPayload = {
        lat,
        lng,
        city,
        country,
        adminRegion,
        elevationM,
        slopeDeg,
        landformClass,
        landformNarrative: narrativeParts.join(' '),
        estimatedSarDeltaDb,
        sarStatus,
        features: features.slice(0, 12),
        source: 'Open-Meteo Elevation + OpenStreetMap Nominatim & Overpass',
      };
      if (geoCache.size > 100) geoCache.clear();
      geoCache.set(geoCacheKey, { expiresAt: Date.now() + 120_000, payload: geoPayload });
      res.json(geoPayload);
    } catch (err: any) {
      const fb = fallbackCityCountryFromCoords(lat, lng);
      res.json({
        lat,
        lng,
        city: fb.city,
        country: fb.country,
        adminRegion: fb.adminRegion,
        elevationM: 58,
        slopeDeg: 1.0,
        landformClass: 'Alluvial Plain & Open Ground',
        landformNarrative: `${fb.city}, ${fb.country} — surface terrain telemetry active.`,
        estimatedSarDeltaDb: -1.1,
        sarStatus: 'Surface Terrain',
        features: [],
        source: 'Regional Topographic Baseline',
      });
    }
  });

  // 3. Location / Mountain / Lake / River / City Search
  app.get('/api/geo/search', async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 120);
    if (!q) {
      return res.json({ results: [] });
    }

    try {
      const omUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`;
      const omRes = await fetchJsonWithTimeout(omUrl, 6000);
      const items = Array.isArray(omRes?.results) ? omRes.results : [];

      if (items.length > 0) {
        return res.json({
          results: items.map((r: any) => ({
            id: String(r.id || `${r.latitude}-${r.longitude}`),
            name: String(r.name),
            city: String(r.name),
            country: String(r.country || r.admin1 || 'Global'),
            admin1: String(r.admin1 || ''),
            lat: Number(r.latitude),
            lng: Number(r.longitude),
            featureCode: String(r.feature_code || 'PPL'),
          })),
        });
      }

      const nomUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(q)}&limit=6&addressdetails=1`;
      const nomRes = await fetchJsonWithTimeout(nomUrl, 6000, { 'Accept-Language': 'en' });
      const nomArr = Array.isArray(nomRes) ? nomRes : [];

      return res.json({
        results: nomArr.map((r: any) => ({
          id: String(r.place_id),
          name: String(r.name || r.display_name?.split(',')[0] || q),
          city: String(
            r.address?.city ||
              r.address?.town ||
              r.address?.village ||
              r.name ||
              q
          ),
          country: String(r.address?.country || 'Global'),
          admin1: String(r.address?.state || ''),
          lat: Number(r.lat),
          lng: Number(r.lon),
          featureCode: String(r.type || 'place'),
        })),
      });
    } catch {
      return res.json({ results: [] });
    }
  });

  // 4. Disaster Comparison Window: Last 6 Months vs Last Year + Most Recent Disaster
  app.get('/api/disasters/comparison', async (req, res) => {
    const lat = clampCoord(req.query.lat, -85, 85, 30.375);
    const lng = clampCoord(req.query.lng, -180, 180, 69.345);
    const scope = req.query.scope === 'global' ? 'global' : 'regional';
    const radiusKm = 800;

    try {
      const now = new Date();
      const msDay = 24 * 3600 * 1000;
      const d6mStart = new Date(now.getTime() - 180 * msDay);
      const d1yStart = new Date(now.getTime() - 545 * msDay); // Prior 12 months (6m..18m ago)
      const archiveEnd = new Date(now.getTime() - 5 * msDay); // ERA5 has ~5 day lag
      const priorWindowStart = new Date(now.getTime() - 545 * msDay);
      const priorWindowEnd = new Date(now.getTime() - 181 * msDay);

      // USGS Earthquakes: last 6 months vs prior 12 months
      const minMag = scope === 'global' ? 4.5 : 3.2;
      const geoParams =
        scope === 'regional'
          ? `&latitude=${lat.toFixed(3)}&longitude=${lng.toFixed(3)}&maxradiuskm=${radiusKm}`
          : '';

      const usgs6mUrl = `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=${formatIsoDate(d6mStart)}&endtime=${formatIsoDate(now)}&minmagnitude=${minMag}${geoParams}&limit=400&orderby=time`;
      const usgsPriorUrl = `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=${formatIsoDate(d1yStart)}&endtime=${formatIsoDate(d6mStart)}&minmagnitude=${minMag}${geoParams}&limit=400&orderby=time`;

      // NASA EONET all events (open + closed) over last ~18 months
      const eonetUrl = `https://eonet.gsfc.nasa.gov/api/v3/events?status=all&limit=450&days=550`;

      // Open-Meteo ERA5 Historical Archive at (lat, lng): Last 6 months vs prior 12 months
      const era6mUrl = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}&start_date=${formatIsoDate(d6mStart)}&end_date=${formatIsoDate(archiveEnd)}&daily=precipitation_sum,wind_gusts_10m_max,temperature_2m_max&timezone=UTC`;
      const eraPriorUrl = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}&start_date=${formatIsoDate(priorWindowStart)}&end_date=${formatIsoDate(priorWindowEnd)}&daily=precipitation_sum,wind_gusts_10m_max,temperature_2m_max&timezone=UTC`;

      const [u6m, uPrior, eonetAll, era6m, eraPrior] = await Promise.allSettled([
        fetchJsonWithTimeout(usgs6mUrl, 10000),
        fetchJsonWithTimeout(usgsPriorUrl, 10000),
        fetchJsonWithTimeout(eonetUrl, 10000),
        fetchJsonWithTimeout(era6mUrl, 10000),
        fetchJsonWithTimeout(eraPriorUrl, 10000),
      ]);

      // Process USGS
      const q6Features: any[] = u6m.status === 'fulfilled' && Array.isArray(u6m.value?.features) ? u6m.value.features : [];
      const qPriorFeatures: any[] = uPrior.status === 'fulfilled' && Array.isArray(uPrior.value?.features) ? uPrior.value.features : [];

      const q6MaxMag = q6Features.reduce((m, f) => Math.max(m, Number(f?.properties?.mag) || 0), 0);
      const qPriorMaxMag = qPriorFeatures.reduce((m, f) => Math.max(m, Number(f?.properties?.mag) || 0), 0);

      // Process NASA EONET events
      const eRaw: any[] = eonetAll.status === 'fulfilled' && Array.isArray(eonetAll.value?.events) ? eonetAll.value.events : [];
      const recent6mMs = d6mStart.getTime();
      const prior1yMs = d1yStart.getTime();

      const eonet6m = { wildfires: 0, floods: 0, storms: 0, volcanoes: 0 };
      const eonetPrior = { wildfires: 0, floods: 0, storms: 0, volcanoes: 0 };

      const allDisasterSummaries: RecentDisasterSummary[] = [];

      for (const ev of eRaw) {
        const catId = ev?.categories?.[0]?.id || 'other';
        const catTitle = ev?.categories?.[0]?.title || 'Hazard';
        const geom = Array.isArray(ev?.geometry) ? ev.geometry[ev.geometry.length - 1] : null;
        const pt = extractEonetCoords(geom);
        if (!pt) continue;
        const ts = Date.parse(pt.dateIso);
        if (Number.isNaN(ts) || ts < prior1yMs) continue;

        const distKm = haversineKm(lat, lng, pt.lat, pt.lng);
        const inScope = scope === 'global' || distKm <= radiusKm;

        if (inScope) {
          const target = ts >= recent6mMs ? eonet6m : eonetPrior;
          if (catId === 'wildfires') target.wildfires++;
          else if (catId === 'floods' || catId === 'landslides') target.floods++;
          else if (catId === 'severeStorms') target.storms++;
          else if (catId === 'volcanoes') target.volcanoes++;
        }

        allDisasterSummaries.push({
          id: `eonet-${ev.id}`,
          category: String(catTitle),
          title: String(ev.title || 'Natural Hazard Event'),
          dateIso: pt.dateIso,
          relativeTime: formatRelativeTime(pt.dateIso, now.getTime()),
          lat: pt.lat,
          lng: pt.lng,
          distanceKm: distKm,
          severityLabel: catId === 'volcanoes' ? 'Active Eruption' : 'NASA EONET Tracked',
          source: 'NASA EONET v3',
        });
      }

      for (const f of q6Features.slice(0, 60)) {
        const c = f?.geometry?.coordinates || [];
        const qLng = Number(c[0]);
        const qLat = Number(c[1]);
        const mag = Math.round((Number(f?.properties?.mag) || 3.0) * 10) / 10;
        const timeIso = new Date(Number(f?.properties?.time) || Date.now()).toISOString();
        if (!Number.isFinite(qLat) || !Number.isFinite(qLng)) continue;
        allDisasterSummaries.push({
          id: `usgs-${f.id}`,
          category: 'Earthquake',
          title: `M${mag} Earthquake — ${f?.properties?.place || 'Seismic Zone'}`,
          dateIso: timeIso,
          relativeTime: formatRelativeTime(timeIso, now.getTime()),
          lat: qLat,
          lng: qLng,
          distanceKm: haversineKm(lat, lng, qLat, qLng),
          severityLabel: `M${mag}`,
          source: 'USGS Seismic Catalog',
        });
      }

      // Parse ERA5 weather comparisons
      const parseEraStats = (settled: PromiseSettledResult<any>) => {
        if (settled.status !== 'fulfilled' || !settled.value?.daily) {
          return { totalRain: 0, extremeRainDays: 0, peakDailyRain: 0, highWindDays: 0, heatFireDays: 0 };
        }
        const pArr: number[] = settled.value.daily.precipitation_sum || [];
        const wArr: number[] = settled.value.daily.wind_gusts_10m_max || [];
        const tArr: number[] = settled.value.daily.temperature_2m_max || [];

        let totalRain = 0;
        let extremeRainDays = 0;
        let peakDailyRain = 0;
        let highWindDays = 0;
        let heatFireDays = 0;

        for (let i = 0; i < pArr.length; i++) {
          const p = Number(pArr[i]) || 0;
          const w = Number(wArr[i]) || 0;
          const t = Number(tArr[i]) || 0;
          totalRain += p;
          if (p > peakDailyRain) peakDailyRain = p;
          if (p >= 20) extremeRainDays++;
          if (w >= 45) highWindDays++;
          if (t >= 34 && p < 0.5) heatFireDays++;
        }

        return {
          totalRain: Math.round(totalRain * 10) / 10,
          extremeRainDays,
          peakDailyRain: Math.round(peakDailyRain * 10) / 10,
          highWindDays,
          heatFireDays,
        };
      };

      const era6mStats = parseEraStats(era6m);
      const eraPriorStats = parseEraStats(eraPrior);

      // Build comparison rows (combine real EONET/USGS events with ERA5 meteorological triggers for regional completeness)
      const flood6m = eonet6m.floods + era6mStats.extremeRainDays;
      const floodPrior = eonetPrior.floods + eraPriorStats.extremeRainDays;
      const fire6m = eonet6m.wildfires + (scope === 'regional' ? era6mStats.heatFireDays : 0);
      const firePrior = eonetPrior.wildfires + (scope === 'regional' ? eraPriorStats.heatFireDays : 0);
      const quake6m = q6Features.length;
      const quakePrior = qPriorFeatures.length;
      const storm6m = eonet6m.storms + (scope === 'regional' ? era6mStats.highWindDays : 0);
      const stormPrior = eonetPrior.storms + (scope === 'regional' ? eraPriorStats.highWindDays : 0);
      const volc6m = eonet6m.volcanoes;
      const volcPrior = eonetPrior.volcanoes;

      const makeRow = (
        id: ComparisonCategoryRow['id'],
        label: string,
        c6m: number,
        cPrior: number,
        m6m: string,
        mPrior: string,
        notes: string
      ): ComparisonCategoryRow => {
        const d = formatComparisonDelta(c6m, cPrior);
        return {
          id,
          label,
          last6MonthsCount: c6m,
          lastYearCount: cPrior,
          deltaPct: d.deltaPct,
          trend: d.trend,
          last6MonthsMetric: m6m,
          lastYearMetric: mPrior,
          notes,
        };
      };

      const categories: ComparisonCategoryRow[] = [
        makeRow(
          'floods',
          'Floods & Heavy Rain (>=20 mm)',
          flood6m,
          floodPrior,
          `${era6mStats.totalRain} mm total · Peak ${era6mStats.peakDailyRain} mm`,
          `${eraPriorStats.totalRain} mm total · Peak ${eraPriorStats.peakDailyRain} mm`,
          'NASA EONET flood events + ERA5 days >= 20 mm precipitation.'
        ),
        makeRow(
          'earthquakes',
          `Earthquakes (M${minMag}+)`,
          quake6m,
          quakePrior,
          q6MaxMag > 0 ? `Max M${q6MaxMag.toFixed(1)}` : 'No M3.2+ events',
          qPriorMaxMag > 0 ? `Max M${qPriorMaxMag.toFixed(1)}` : 'No M3.2+ events',
          scope === 'regional' ? `USGS seismic catalog within ${radiusKm} km.` : 'Global USGS M4.5+ seismic catalog.'
        ),
        makeRow(
          'wildfires',
          'Wildfires & Heat-Dry Spikes',
          fire6m,
          firePrior,
          `${eonet6m.wildfires} EONET fires · ${era6mStats.heatFireDays} hot-dry days`,
          `${eonetPrior.wildfires} EONET fires · ${eraPriorStats.heatFireDays} hot-dry days`,
          'NASA EONET wildfire detections + ERA5 >=34°C dry days.'
        ),
        makeRow(
          'storms',
          'Severe Storms & High Wind (>=45 km/h)',
          storm6m,
          stormPrior,
          `${eonet6m.storms} EONET storms · ${era6mStats.highWindDays} gale days`,
          `${eonetPrior.storms} EONET storms · ${eraPriorStats.highWindDays} gale days`,
          'NASA EONET severe storms + ERA5 peak gust >= 45 km/h days.'
        ),
        makeRow(
          'volcanoes',
          'Volcanic Eruptions',
          volc6m,
          volcPrior,
          `${volc6m} active episodes`,
          `${volcPrior} prior episodes`,
          'NASA EONET volcanic eruption alerts.'
        ),
      ];

      // Add ERA5 peak extreme weather event to recent list if notable
      const regionalEvents = allDisasterSummaries.filter((e) => e.distanceKm <= radiusKm);
      const mostRecentRegional = determineMostRecentDisaster(regionalEvents);
      const mostRecentGlobal = determineMostRecentDisaster(allDisasterSummaries);

      const sortedRecent = [...(scope === 'regional' && regionalEvents.length > 0 ? regionalEvents : allDisasterSummaries)]
        .sort((a, b) => Date.parse(b.dateIso) - Date.parse(a.dateIso))
        .slice(0, 12);

      res.json({
        generatedAtIso: now.toISOString(),
        scope,
        center: { lat, lng },
        radiusKm,
        periodLabels: {
          recent6m: `${formatIsoDate(d6mStart)} to ${formatIsoDate(now)}`,
          priorYear: `${formatIsoDate(d1yStart)} to ${formatIsoDate(d6mStart)}`,
        },
        weatherComparison: {
          rain6mMm: era6mStats.totalRain,
          rainPriorYearMm: eraPriorStats.totalRain,
          extremeRainDays6m: era6mStats.extremeRainDays,
          extremeRainDaysPriorYear: eraPriorStats.extremeRainDays,
          peakDailyRain6mMm: era6mStats.peakDailyRain,
          peakDailyRainPriorYearMm: eraPriorStats.peakDailyRain,
          highWindDays6m: era6mStats.highWindDays,
          highWindDaysPriorYear: eraPriorStats.highWindDays,
          heatFireDays6m: era6mStats.heatFireDays,
          heatFireDaysPriorYear: eraPriorStats.heatFireDays,
        },
        categories,
        mostRecentRegional,
        mostRecentGlobal,
        recentEvents: sortedRecent,
        sources: [
          'USGS Earthquake Hazards Program (FDSNWS)',
          'NASA Earth Observatory Natural Event Tracker (EONET v3)',
          'Open-Meteo ERA5 Historical Reanalysis Archive',
        ],
      });
    } catch (err: any) {
      res.status(502).json({
        error: err?.message || 'Failed to compute disaster comparison window',
      });
    }
  });

  // 5. ORBITAL AI Multi-Turn & Image Analysis (Server-side @google/genai)
  app.post('/api/ai/chat', async (req, res) => {
    const message = String(req.body?.message || '').trim().slice(0, 2000);
    const contextSummary = String(req.body?.contextSummary || '').slice(0, 6000);
    const rawImageInput = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
    const cleanImageBase64 = rawImageInput.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
    const hasImage = cleanImageBase64.length > 0;
    const imageMimeType = typeof req.body?.imageMimeType === 'string' ? req.body.imageMimeType : 'image/jpeg';
    const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];

    if (!message && !hasImage) {
      return res.status(400).json({ error: 'Please provide a question or upload an image.' });
    }

    if (hasImage && cleanImageBase64.length > 14_000_000) {
      return res.status(413).json({ error: 'Uploaded image exceeds 10 MB limit. Please choose a smaller image.' });
    }

    if (!aiClient) {
      if (hasImage) {
        return res.status(503).json({
          error: 'Image scanning requires an active Gemini API key in Settings > Secrets.',
        });
      }
      return res.json(buildIntelligentFallbackResponse(message, contextSummary));
    }

    const safeImgMime = hasImage ? detectImageMimeFromBase64(cleanImageBase64, imageMimeType) : 'image/jpeg';

    const historyBlock = rawHistory
      .slice(-6)
      .filter((h: any) => h && typeof h.text === 'string' && h.text.trim())
      .map((h: any) => `${h.role === 'assistant' ? 'ORBITAL AI' : 'Operator'}: ${String(h.text).slice(0, 400)}`)
      .join('\n');

    const parts: any[] = [];
    if (hasImage) {
      parts.push({
        inlineData: {
          mimeType: safeImgMime,
          data: cleanImageBase64,
        },
      });
      parts.push({
        text:
          `UPLOADED IMAGE INSPECTION TASK: Visually scan and describe what is actually shown inside this attached image FIRST (scene, objects, terrain, hazards, flood/fire/damage, weather, or visible text/diagrams). Do NOT ignore this image or continue earlier map conversation as if no image was uploaded.\n\n` +
          `USER PROMPT ABOUT IMAGE:\n${message || 'Scan this uploaded image thoroughly: describe everything visible in the picture and assess any hazards, risks, or key details.'}\n\n` +
          `BACKGROUND MAP TELEMETRY (reference only if relevant to the picture):\n${contextSummary}` +
          (historyBlock ? `\n\nPRIOR CHAT (secondary background only):\n${historyBlock}` : ''),
      });
    } else {
      parts.push({
        text:
          `ACTIVE MAP TELEMETRY & GEOGRAPHIC CONTEXT:\n${contextSummary}\n\n` +
          (historyBlock ? `RECENT CONVERSATION:\n${historyBlock}\n\n` : '') +
          `USER MESSAGE:\n${message}`,
      });
    }

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        answer: {
          type: Type.STRING,
          description: hasImage
            ? 'Direct visual description and analysis of the uploaded image in 2-4 crisp sentences, referencing visible details first.'
            : 'Smart, concise 2-3 sentence answer. If off-topic, briefly answer in 1-2 clear sentences. Never refuse other locations.',
        },
        epistemicSections: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              content: { type: Type.STRING },
            },
          },
        },
      },
      required: ['answer'],
    };

    const candidateModels: Array<{ model: string; label: string; thinkingLevel?: ThinkingLevel }> = [
      {
        model: 'gemini-4-hydrogen',
        label: 'Gemini 4 Hydrogen',
        thinkingLevel: hasImage ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
      },
      {
        model: 'gemini-3.5-flash-lite',
        label: 'Gemini 3.5 Flash Lite',
        thinkingLevel: ThinkingLevel.MINIMAL,
      },
    ];

    let lastErr: any = null;
    for (const candidate of candidateModels) {
      try {
        const response = await aiClient.models.generateContent({
          model: candidate.model,
          contents: { parts },
          config: {
            systemInstruction: ORBITAL_AI_CHAT_SYSTEM_INSTRUCTION,
            ...(candidate.thinkingLevel
              ? { thinkingConfig: { thinkingLevel: candidate.thinkingLevel } }
              : {}),
            responseMimeType: 'application/json',
            responseSchema,
          },
        });

        const raw = (response.text || '{}').trim();
        let parsed: any;
        try {
          parsed = JSON.parse(raw);
        } catch {
          parsed = { answer: raw, epistemicSections: [] };
        }

        const answerText = String(parsed.answer || '').trim();
        if (!answerText) {
          throw new Error('Empty model response');
        }

        return res.json({
          answer: answerText,
          epistemicSections: Array.isArray(parsed.epistemicSections) ? parsed.epistemicSections : [],
          modelLabel: candidate.label,
        });
      } catch (err: any) {
        lastErr = err;
      }
    }

    if (hasImage) {
      const status = Number(lastErr?.status) || 502;
      const errMsg = String(lastErr?.message || '');
      const friendlyError =
        status === 429 || errMsg.includes('RESOURCE_EXHAUSTED')
          ? 'Gemini image-scanning quota is temporarily exhausted. Wait a moment or check your billing-enabled API key in Settings > Secrets.'
          : status === 400 || status === 403 || errMsg.includes('API_KEY_INVALID') || errMsg.includes('PERMISSION_DENIED')
          ? 'Unable to scan the uploaded image: check your Gemini API key in Settings > Secrets or try a standard PNG/JPEG image.'
          : 'Image scanning failed due to an upstream Gemini API error. Please retry with a PNG or JPEG image.';
      return res.status(status >= 400 && status < 600 ? status : 502).json({ error: friendlyError });
    }

    return res.json(buildIntelligentFallbackResponse(message, contextSummary));
  });

  // 6. Solve Microphone Error: Universal Audio Transcription via Gemini 3.5 Transcribe + Hydrogen fallback
  app.post('/api/ai/transcribe', async (req, res) => {
    if (!aiClient) {
      return res.status(503).json({
        error: 'Gemini API key is not configured for audio transcription.',
      });
    }

    const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : '';
    const rawMime = typeof req.body?.mimeType === 'string' ? req.body.mimeType.split(';')[0].trim().toLowerCase() : 'audio/webm';
    const mimeAliases: Record<string, string> = {
      'audio/x-wav': 'audio/wav',
      'audio/wave': 'audio/wav',
      'audio/x-m4a': 'audio/mp4',
      'audio/m4a': 'audio/mp4',
    };
    const normalizedMime = mimeAliases[rawMime] || rawMime;
    const allowedAudio = new Set([
      'audio/webm',
      'audio/mp3',
      'audio/mpeg',
      'audio/wav',
      'audio/ogg',
      'audio/mp4',
      'audio/aac',
      'audio/flac',
    ]);
    const mimeType = allowedAudio.has(normalizedMime) ? normalizedMime : 'audio/webm';

    if (!audioBase64 || audioBase64.length > 10_000_000) {
      return res.status(400).json({ error: 'Invalid or empty audio recording.' });
    }

    try {
      let transcript = '';
      try {
        const response = await aiClient.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: audioBase64,
                },
              },
              {
                text: 'Transcribe the spoken question or command accurately into plain text. Return only the transcribed words.',
              },
            ],
          },
        });
        transcript = (response.text || '').trim();
      } catch {
        const fallbackResp = await aiClient.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: audioBase64,
                },
              },
              {
                text: 'Listen to this audio clip and return ONLY the exact spoken words transcribed as plain text. If silent, return empty string.',
              },
            ],
          },
          config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
        });
        transcript = (fallbackResp.text || '').trim();
      }

      res.json({ transcript });
    } catch (err: any) {
      res.status(err?.status || 502).json({
        error: err?.message || 'Audio transcription failed.',
      });
    }
  });

  // 7. Voice Readout (Gemini 3.8 Flash Lite TTS)
  app.post('/api/ai/tts', async (req, res) => {
    if (!ttsClient) {
      return res.status(503).json({ error: 'TTS service unavailable without GEMINI_API_KEY.' });
    }
    const text = String(req.body?.text || '').trim().slice(0, 900);
    if (!text) {
      return res.status(400).json({ error: 'Missing text for speech synthesis.' });
    }

    try {
      const response = await ttsClient.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style: 'Clear, calm, authoritative mission-control intelligence briefer',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      const audioBase64 = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!audioBase64) {
        return res.status(502).json({ error: 'No audio returned by TTS model.' });
      }
      res.json({ audioBase64, mimeType: 'audio/wav' });
    } catch (err: any) {
      res.status(err?.status || 502).json({
        error: err?.message || 'Speech synthesis failed.',
      });
    }
  });

  // 8. Agentic AI Brief Disaster Report & Instant Agency / Emergency Authority Dispatch
  const recentDispatches: DispatchLogEntry[] = [];

  const isSafeExternalWebhook = (rawUrl: string): boolean => {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:') return false;
      const h = parsed.hostname.toLowerCase();
      if (
        h === 'localhost' ||
        h.endsWith('.local') ||
        h.startsWith('127.') ||
        h.startsWith('10.') ||
        h.startsWith('192.168.') ||
        h.startsWith('169.254.') ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
      ) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  };

  app.get('/api/agent/dispatches', (_req, res) => {
    res.json({ dispatches: recentDispatches });
  });

  app.post('/api/agent/report-and-share', async (req, res) => {
    const telemetry = req.body?.telemetry as LiveTelemetryPayload | undefined;
    const geoInspection = (req.body?.geoInspection || null) as GeoInspectionResult | null;
    const comparison = (req.body?.comparison || null) as DisasterComparisonPayload | null;
    const regionName = String(req.body?.regionName || 'Active Monitoring Sector').slice(0, 140);
    const emergencyOverride = Boolean(req.body?.emergencyOverride);
    const customWebhookUrl = typeof req.body?.customWebhookUrl === 'string' ? req.body.customWebhookUrl.trim() : '';
    const rawTriggerMode = req.body?.triggerMode;
    const triggerMode: DispatchLogEntry['triggerMode'] =
      emergencyOverride || rawTriggerMode === 'emergency_escalation'
        ? 'emergency_escalation'
        : rawTriggerMode === 'manual'
        ? 'manual'
        : 'auto';

    if (!telemetry || typeof telemetry.disasterPossibilityPct !== 'number') {
      return res.status(400).json({ error: 'Valid live telemetry payload is required to generate and share a brief report.' });
    }

    const now = new Date();
    const baseReport = buildBriefIncidentPacket({
      telemetry,
      geoInspection,
      comparison,
      regionName,
      forceEmergency: emergencyOverride,
      modelLabel: 'Telemetry Grounded Agent',
      now,
    });

    let aiNarrativeOverride: string | undefined;
    let aiActionOverride: string | undefined;
    let modelLabel = 'Telemetry Grounded Agent';

    if (aiClient) {
      try {
        const agenciesSummary = baseReport.targetAgencies
          .map((a) => `${a.name} [${a.priority}${a.isEmergencyAuthority ? ' - EMERGENCY AUTHORITY' : ''}]`)
          .join('; ');
        const promptText =
          `Generate a crisp operational brief disaster report packet containing EXACTLY:\n` +
          `1) Disaster Intensity & Severity: ${baseReport.intensityScore}% (${baseReport.severityLevel}), Dominant: ${baseReport.dominantDisaster}, Flood ${telemetry.floodPossibilityPct}%, Fire Weather ${telemetry.fireRiskScore}/100 (${telemetry.fireRiskTier}), Wind ${telemetry.windSpeedKmh} km/h ${telemetry.windCardinal} (gusts ${telemetry.windGustsKmh} km/h), Rain 17d ${telemetry.rainfallTotalMm} mm.\n` +
          `2) Location: ${baseReport.location.city}, ${baseReport.location.country} (${baseReport.location.coordinatesLabel}, ${baseReport.location.elevationM} m ASL, Landform: ${baseReport.location.landformClass}).\n` +
          `3) Time: ${baseReport.generatedAtUtcLabel}.\n` +
          `4) Target Agencies & Emergency Authorities (${baseReport.isEmergency ? 'EMERGENCY ACTIVE' : 'Standard Routing'}): ${agenciesSummary}.\n` +
          `Keep briefNarrative to 2-3 clear sentences explicitly mentioning intensity, location, and UTC time, and recommendedAction to 1-2 concrete coordination sentences.`;

        const aiCall = aiClient.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: promptText,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            systemInstruction:
              'You are an autonomous ORBITAL RESQ emergency telemetry reporting agent. ' +
              'Write concise, factual disaster brief packets grounded strictly in the provided measurements, location, and UTC time.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                briefNarrative: { type: Type.STRING },
                recommendedAction: { type: Type.STRING },
              },
            },
          },
        });
        const aiResp = await Promise.race([
          aiCall,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 2200)),
        ]);
        if (aiResp) {
          const parsed = JSON.parse((aiResp.text || '{}').trim());
          if (typeof parsed.briefNarrative === 'string' && parsed.briefNarrative.trim().length > 20) {
            aiNarrativeOverride = parsed.briefNarrative.trim();
          }
          if (typeof parsed.recommendedAction === 'string' && parsed.recommendedAction.trim().length > 10) {
            aiActionOverride = parsed.recommendedAction.trim();
          }
          modelLabel = 'Gemini 4 Flash Agent';
        }
      } catch {
        // Retain grounded telemetry packet
      }
    }

    const report = buildBriefIncidentPacket({
      telemetry,
      geoInspection,
      comparison,
      regionName,
      forceEmergency: emergencyOverride,
      aiNarrativeOverride,
      aiActionOverride,
      modelLabel,
      now,
    });

    let webhookResult: { forwarded: boolean; statusText: string } | undefined;
    if (customWebhookUrl) {
      if (!isSafeExternalWebhook(customWebhookUrl)) {
        webhookResult = { forwarded: false, statusText: 'Webhook skipped (requires public https:// endpoint)' };
      } else {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 4500);
          const whResp = await fetch(customWebhookUrl, {
            method: 'POST',
            signal: controller.signal,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              source: 'ORBITAL_RESQ_AGENTIC_DISPATCH',
              report,
            }),
          });
          clearTimeout(timer);
          webhookResult = {
            forwarded: whResp.ok,
            statusText: whResp.ok ? `Webhook HTTP ${whResp.status}` : `Webhook error HTTP ${whResp.status}`,
          };
        } catch (err: any) {
          webhookResult = {
            forwarded: false,
            statusText: err?.message || 'Webhook delivery failed',
          };
        }
      }
    }

    const dispatchEntry = buildDispatchLogEntry(report, triggerMode, webhookResult);
    recentDispatches.unshift(dispatchEntry);
    if (recentDispatches.length > 50) {
      recentDispatches.length = 50;
    }

    res.json({
      report,
      dispatchEntry,
    });
  });

  // 8b. Upcoming Disaster & Whole Precautions Protocol Generator
  app.post('/api/disasters/precautions', async (req, res) => {
    const allowedCats = new Set<UpcomingDisasterCategory>([
      'flood',
      'wildfire',
      'earthquake',
      'windstorm',
      'landslide',
      'volcano',
      'custom',
    ]);
    const allowedSev = new Set<'ADVISORY' | 'WARNING' | 'EMERGENCY'>(['ADVISORY', 'WARNING', 'EMERGENCY']);
    const rawCat = String(req.body?.category || 'flood') as UpcomingDisasterCategory;
    const rawSev = String(req.body?.severity || 'WARNING').toUpperCase() as 'ADVISORY' | 'WARNING' | 'EMERGENCY';

    const input: CreateDisasterInput = {
      title: String(req.body?.title || '').trim().slice(0, 140),
      category: allowedCats.has(rawCat) ? rawCat : 'custom',
      locationLabel: String(req.body?.locationLabel || '').trim().slice(0, 160),
      city: String(req.body?.city || 'Selected Sector').trim().slice(0, 80),
      country: String(req.body?.country || 'Pakistan').trim().slice(0, 80),
      lat: clampCoord(req.body?.lat, -85, 85, 30.375),
      lng: clampCoord(req.body?.lng, -180, 180, 69.345),
      landformContext: String(req.body?.landformContext || '').trim().slice(0, 350),
      leadTime: String(req.body?.leadTime || '24 Hours').trim().slice(0, 60),
      severity: allowedSev.has(rawSev) ? rawSev : 'WARNING',
      triggerNotes: String(req.body?.triggerNotes || '').trim().slice(0, 500),
    };

    if (!input.title || !input.locationLabel) {
      return res.status(400).json({ error: 'Disaster title and location are required.' });
    }

    const telemetrySummary = String(req.body?.telemetrySummary || '').slice(0, 2000);
    const baselinePlan = buildFallbackPrecautionPlan(input, 'Domain Prevention Protocol');

    if (!aiClient) {
      return res.json({ plan: baselinePlan });
    }

    try {
      const response = await aiClient.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text:
                  `Create a complete, actionable pre-disaster timeline and prevention protocol specifically focused on:\n` +
                  `1) Estimating approximately how long until the blast / eruption / peak disaster impact happens.\n` +
                  `2) Showing what early-stage warning signs exist right now and what precautions to take BEFORE the disaster happens so it can be stopped or contained at the early stage.\n` +
                  `3) Providing complete step-by-step instructions across immediate_stop, structural_terrain, community_readiness, and escalation_triggers phases.\n\n` +
                  `- Disaster Title: ${input.title}\n` +
                  `- Category: ${input.category}\n` +
                  `- Location: ${input.locationLabel} (${input.lat.toFixed(4)}, ${input.lng.toFixed(4)})\n` +
                  `- Landforms (mountains/lakes/rivers/grounds): ${input.landformContext || 'Regional terrain'}\n` +
                  `- Lead Window: ${input.leadTime} | Severity: ${input.severity}\n` +
                  `- Trigger Observations: ${input.triggerNotes || 'Standard multi-hazard precursor watch'}\n` +
                  `- Live Telemetry Context: ${telemetrySummary || 'Active sensor monitoring'}\n\n` +
                  `Provide 4 chronological timeline stages (early_precursor, prevention_window, pre_blast_cutoff, fallback_containment) plus 6 to 8 numbered precaution checklist items.`,
              },
            ],
          },
        ],
        config: {
          systemInstruction:
            'You are ORBITAL RESQ Civil Protection & Preventive Engineering AI. ' +
            'Estimate a realistic pre-impact / pre-blast timeframe based on the precursors and lead time, clearly state whether the disaster can be stopped at its early stage or how secondary destruction can be prevented before blast/impact, and tailor every step to the specified mountains, lakes, rivers, and ground landforms.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              estimatedImpactWindowLabel: { type: Type.STRING },
              estimatedImpactHoursMin: { type: Type.NUMBER },
              estimatedImpactHoursMax: { type: Type.NUMBER },
              earlyStagePreventability: {
                type: Type.STRING,
                enum: ['PREVENTABLE_NOW', 'PARTIAL_CONTAINMENT', 'MITIGATE_IMPACT_ONLY'],
              },
              preventabilitySummary: { type: Type.STRING },
              timeline: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    stage: {
                      type: Type.STRING,
                      enum: [
                        'early_precursor',
                        'prevention_window',
                        'pre_blast_cutoff',
                        'fallback_containment',
                      ],
                    },
                    tMinusLabel: { type: Type.STRING },
                    windowHoursRange: { type: Type.STRING },
                    title: { type: Type.STRING },
                    earlyWarningSigns: { type: Type.STRING },
                    precautionBeforeDisaster: { type: Type.STRING },
                    preventiveIntervention: { type: Type.STRING },
                    canPreventAtThisStage: { type: Type.BOOLEAN },
                  },
                  required: [
                    'stage',
                    'tMinusLabel',
                    'windowHoursRange',
                    'title',
                    'earlyWarningSigns',
                    'precautionBeforeDisaster',
                    'preventiveIntervention',
                    'canPreventAtThisStage',
                  ],
                },
              },
              preventionObjective: { type: Type.STRING },
              rootCauseMitigation: { type: Type.STRING },
              stopThresholdSummary: { type: Type.STRING },
              precautions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    phase: {
                      type: Type.STRING,
                      enum: ['immediate_stop', 'structural_terrain', 'community_readiness', 'escalation_triggers'],
                    },
                    title: { type: Type.STRING },
                    instruction: { type: Type.STRING },
                    responsibleUnit: { type: Type.STRING },
                    timeframe: { type: Type.STRING },
                  },
                  required: ['phase', 'title', 'instruction', 'responsibleUnit', 'timeframe'],
                },
              },
            },
            required: [
              'estimatedImpactWindowLabel',
              'estimatedImpactHoursMin',
              'estimatedImpactHoursMax',
              'earlyStagePreventability',
              'preventabilitySummary',
              'timeline',
              'preventionObjective',
              'rootCauseMitigation',
              'stopThresholdSummary',
              'precautions',
            ],
          },
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const parsed = JSON.parse(response.text || '{}');
      const allowedPhases = new Set<PrecautionPhase>([
        'immediate_stop',
        'structural_terrain',
        'community_readiness',
        'escalation_triggers',
      ]);
      const allowedStages = new Set<PreImpactTimelineStage>([
        'early_precursor',
        'prevention_window',
        'pre_blast_cutoff',
        'fallback_containment',
      ]);
      const allowedPreventability = new Set<EarlyStagePreventability>([
        'PREVENTABLE_NOW',
        'PARTIAL_CONTAINMENT',
        'MITIGATE_IMPACT_ONLY',
      ]);

      const steps = Array.isArray(parsed.precautions)
        ? parsed.precautions
            .slice(0, 10)
            .map((s: any, idx: number) => ({
              id: `ai-step-${Date.now()}-${idx}`,
              phase: allowedPhases.has(s.phase) ? (s.phase as PrecautionPhase) : 'immediate_stop',
              title: String(s.title || `Prevention Step ${idx + 1}`).slice(0, 120),
              instruction: String(s.instruction || '').slice(0, 480),
              responsibleUnit: String(s.responsibleUnit || 'District Operations').slice(0, 80),
              timeframe: String(s.timeframe || 'Immediate').slice(0, 40),
              completed: false,
            }))
            .filter((s: any) => s.instruction.length > 0)
        : [];

      const timelineEntries: DisasterTimelineEntry[] = Array.isArray(parsed.timeline)
        ? parsed.timeline
            .slice(0, 6)
            .map((t: any, idx: number) => ({
              id: `ai-tl-${Date.now()}-${idx}`,
              stage: allowedStages.has(t.stage)
                ? (t.stage as PreImpactTimelineStage)
                : 'early_precursor',
              tMinusLabel: String(t.tMinusLabel || `Stage ${idx + 1}`).slice(0, 80),
              windowHoursRange: String(t.windowHoursRange || 'Pre-impact').slice(0, 60),
              title: String(t.title || 'Pre-Disaster Action').slice(0, 140),
              earlyWarningSigns: String(t.earlyWarningSigns || '').slice(0, 320),
              precautionBeforeDisaster: String(t.precautionBeforeDisaster || '').slice(0, 420),
              preventiveIntervention: String(t.preventiveIntervention || '').slice(0, 360),
              canPreventAtThisStage: Boolean(t.canPreventAtThisStage),
            }))
            .filter((t: DisasterTimelineEntry) => t.precautionBeforeDisaster.length > 0)
        : [];

      const aiMin = Number(parsed.estimatedImpactHoursMin);
      const aiMax = Number(parsed.estimatedImpactHoursMax);
      const validMin = Number.isFinite(aiMin) && aiMin >= 1 ? Math.round(aiMin) : baselinePlan.estimatedImpactHoursMin;
      const validMax = Number.isFinite(aiMax) && aiMax > validMin ? Math.round(aiMax) : Math.max(validMin + 2, baselinePlan.estimatedImpactHoursMax);
      const midMs = ((validMin + validMax) / 2) * 3600 * 1000;
      const targetIso = new Date(Date.parse(baselinePlan.createdAtIso) + midMs).toISOString();

      const plan: UpcomingDisasterPlan = {
        ...baselinePlan,
        estimatedImpactWindowLabel:
          String(parsed.estimatedImpactWindowLabel || '').trim() || baselinePlan.estimatedImpactWindowLabel,
        estimatedImpactHoursMin: validMin,
        estimatedImpactHoursMax: validMax,
        estimatedImpactTargetIso: targetIso,
        earlyStagePreventability: allowedPreventability.has(parsed.earlyStagePreventability)
          ? (parsed.earlyStagePreventability as EarlyStagePreventability)
          : baselinePlan.earlyStagePreventability,
        preventabilitySummary:
          String(parsed.preventabilitySummary || '').trim() || baselinePlan.preventabilitySummary,
        timeline: timelineEntries.length >= 3 ? timelineEntries : baselinePlan.timeline,
        preventionObjective:
          String(parsed.preventionObjective || '').trim() || baselinePlan.preventionObjective,
        rootCauseMitigation:
          String(parsed.rootCauseMitigation || '').trim() || baselinePlan.rootCauseMitigation,
        stopThresholdSummary:
          String(parsed.stopThresholdSummary || '').trim() || baselinePlan.stopThresholdSummary,
        precautions: steps.length >= 4 ? steps : baselinePlan.precautions,
        modelLabel: 'Gemini 4 Hydrogen · Prevention Protocol',
      };

      return res.json({ plan });
    } catch {
      return res.json({ plan: baselinePlan });
    }
  });

  // 8c. Autonomous Upcoming Disaster & Timeline Predictor (zero manual user input required)
  app.post('/api/disasters/predict', async (req, res) => {
    const telemetry = req.body?.telemetry as LiveTelemetryPayload | null;
    const geoInspection = req.body?.geoInspection as GeoInspectionResult | null;
    const comparison = req.body?.comparison as DisasterComparisonPayload | null;
    const activeAoi = (req.body?.activeAoi as StudyAoi | null) || STUDY_AOIS[0];

    const baselinePlans = predictUpcomingDisastersFromContext({
      telemetry,
      geoInspection,
      comparison,
      activeAoi,
    });

    if (!aiClient || !telemetry) {
      return res.json({ plans: baselinePlans });
    }

    try {
      const loc = `${geoInspection?.city || activeAoi.city}, ${geoInspection?.country || activeAoi.country}`;
      const baselineSummary = baselinePlans
        .map(
          (p, i) =>
            `#${i + 1} [${p.category}] ${p.title} | Confidence ${p.predictionConfidencePct}% | ETA ${p.estimatedImpactWindowLabel} | Trigger: ${p.predictionReason}`
        )
        .join('\n');

      const response = await Promise.race([
        aiClient.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text:
                    `You are autonomously predicting upcoming disasters at ${loc} (${geoInspection?.lat ?? activeAoi.center.lat}, ${geoInspection?.lng ?? activeAoi.center.lng}) from live telemetry & landforms WITHOUT asking the user anything.\n` +
                    `Live Telemetry: Flood ${telemetry.floodPossibilityPct}%, Fire Weather ${telemetry.fireRiskScore}/100 (${telemetry.humidityPct}% RH), Wind ${telemetry.windSpeedKmh} km/h (gusts ${telemetry.windGustsKmh} km/h), Rain 17d ${telemetry.rainfallTotalMm} mm, Seismic ${telemetry.earthquakeRiskPct}%, Volcano ${telemetry.volcanoRiskPct}%.\n` +
                    `Landforms: ${geoInspection?.landformNarrative || activeAoi.defaultLandform}\n\n` +
                    `Baseline Predictions to refine (keep same 3 categories in order):\n${baselineSummary}\n\n` +
                    `For each of the 3 predicted threats, refine:\n` +
                    `- title & predictionReason grounded in this exact terrain/telemetry\n` +
                    `- estimatedImpactWindowLabel & estimatedImpactHoursMin / Max (how long until blast / surge / peak impact)\n` +
                    `- preventabilitySummary (what early-stage action prevents it before it happens, or limits damage)\n` +
                    `- preventionObjective & stopThresholdSummary`,
                },
              ],
            },
          ],
          config: {
            systemInstruction:
              'You are ORBITAL RESQ Autonomous Hazard Predictor. Never ask the user questions. Predict emerging threats directly from sensor and landform data with realistic pre-impact timeframes and early-stage prevention strategies.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                predictions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      category: { type: Type.STRING },
                      title: { type: Type.STRING },
                      predictionReason: { type: Type.STRING },
                      estimatedImpactWindowLabel: { type: Type.STRING },
                      estimatedImpactHoursMin: { type: Type.NUMBER },
                      estimatedImpactHoursMax: { type: Type.NUMBER },
                      preventabilitySummary: { type: Type.STRING },
                      preventionObjective: { type: Type.STRING },
                      stopThresholdSummary: { type: Type.STRING },
                    },
                    required: [
                      'category',
                      'title',
                      'predictionReason',
                      'estimatedImpactWindowLabel',
                      'estimatedImpactHoursMin',
                      'estimatedImpactHoursMax',
                      'preventabilitySummary',
                      'preventionObjective',
                      'stopThresholdSummary',
                    ],
                  },
                },
              },
              required: ['predictions'],
            },
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 4500)),
      ]);

      if (!response) {
        return res.json({ plans: baselinePlans });
      }

      const parsed = JSON.parse(response.text || '{}');
      const aiList = Array.isArray(parsed.predictions) ? parsed.predictions : [];

      const enriched = baselinePlans.map((base, idx) => {
        const match =
          aiList.find((item: any) => item.category === base.category) || aiList[idx];
        if (!match) return base;
        const aiMin = Number(match.estimatedImpactHoursMin);
        const aiMax = Number(match.estimatedImpactHoursMax);
        const validMin = Number.isFinite(aiMin) && aiMin >= 1 ? Math.round(aiMin) : base.estimatedImpactHoursMin;
        const validMax =
          Number.isFinite(aiMax) && aiMax > validMin
            ? Math.round(aiMax)
            : Math.max(validMin + 2, base.estimatedImpactHoursMax);
        const targetIso = new Date(
          Date.parse(base.createdAtIso) + ((validMin + validMax) / 2) * 3600 * 1000
        ).toISOString();

        return {
          ...base,
          title: String(match.title || '').trim().slice(0, 140) || base.title,
          predictionReason:
            String(match.predictionReason || '').trim().slice(0, 320) || base.predictionReason,
          estimatedImpactWindowLabel:
            String(match.estimatedImpactWindowLabel || '').trim().slice(0, 120) ||
            base.estimatedImpactWindowLabel,
          estimatedImpactHoursMin: validMin,
          estimatedImpactHoursMax: validMax,
          estimatedImpactTargetIso: targetIso,
          preventabilitySummary:
            String(match.preventabilitySummary || '').trim().slice(0, 360) ||
            base.preventabilitySummary,
          preventionObjective:
            String(match.preventionObjective || '').trim().slice(0, 420) ||
            base.preventionObjective,
          stopThresholdSummary:
            String(match.stopThresholdSummary || '').trim().slice(0, 360) ||
            base.stopThresholdSummary,
          modelLabel: 'Gemini 4 Hydrogen · Autonomous Predictor',
        };
      });

      return res.json({ plans: enriched });
    } catch {
      return res.json({ plans: baselinePlans });
    }
  });

  // 8d. Event-Day Challenge Evaluator (GDG ISB Hackathon Event-Day Challenge Implementation)
  app.post('/api/challenge/evaluate', async (req, res) => {
    const challengeTitle = String(req.body?.challengeTitle || 'Event-Day Live Challenge').trim().slice(0, 140);
    const constraintSummary = String(req.body?.constraintSummary || '').trim().slice(0, 1500);
    const contextSummary = String(req.body?.contextSummary || '').slice(0, 5000);

    if (!constraintSummary) {
      return res.status(400).json({ error: 'Please describe the event-day challenge prompt or constraint.' });
    }

    const fallbackChallengeResult = {
      challengeTitle,
      constraintSummary,
      responsePlan:
        `Applied ORBITAL RESQ live satellite telemetry, pre-impact T-Minus precautions, and autonomous agency routing to solve "${challengeTitle}" under constraint: ${constraintSummary}.`,
      recommendedActions: [
        'Fuse live Open-Meteo, NASA EONET v3, and USGS feeds against local topography.',
        'Generate T-Minus pre-impact precautions checklist before escalation threshold.',
        'Trigger instant brief report dispatch with UTC timestamp, coordinates, and hazard intensity.',
      ],
      googleStackUsed: [
        'Gemini 4 Hydrogen',
        'Gemini Live API',
        'Firebase Auth & Firestore',
        'Google Earth Engine (SAR)',
      ],
      evaluatedAtUtc: new Date().toISOString().slice(11, 19) + ' UTC',
      modelLabel: 'Telemetry Grounding',
    };

    if (!aiClient) {
      return res.json({ result: fallbackChallengeResult });
    }

    try {
      const response = await Promise.race([
        aiClient.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text:
                    `HACKATHON EVENT-DAY CHALLENGE:\nTitle: ${challengeTitle}\nChallenge Constraint: ${constraintSummary}\n\n` +
                    `LIVE SYSTEM CONTEXT:\n${contextSummary}\n\n` +
                    'Provide an actionable technical & operational response plan showing how ORBITAL RESQ solves this exact event-day challenge using Google technologies.',
                },
              ],
            },
          ],
          config: {
            systemInstruction:
              'You are ORBITAL RESQ Lead Architect evaluating a live GDG ISB Hackathon event-day challenge. Be concise, technical, practical, and directly cite live telemetry and Google technologies.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                responsePlan: { type: Type.STRING },
                recommendedActions: { type: Type.ARRAY, items: { type: Type.STRING } },
                googleStackUsed: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['responsePlan', 'recommendedActions', 'googleStackUsed'],
            },
          },
        }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 4500)),
      ]);

      if (!response) {
        return res.json({ result: fallbackChallengeResult });
      }
      const parsed = JSON.parse(response.text || '{}');
      return res.json({
        result: {
          challengeTitle,
          constraintSummary,
          responsePlan: String(parsed.responsePlan || fallbackChallengeResult.responsePlan),
          recommendedActions: Array.isArray(parsed.recommendedActions) && parsed.recommendedActions.length > 0
            ? parsed.recommendedActions.slice(0, 5).map(String)
            : fallbackChallengeResult.recommendedActions,
          googleStackUsed: Array.isArray(parsed.googleStackUsed) && parsed.googleStackUsed.length > 0
            ? parsed.googleStackUsed.slice(0, 5).map(String)
            : fallbackChallengeResult.googleStackUsed,
          evaluatedAtUtc: new Date().toISOString().slice(11, 19) + ' UTC',
          modelLabel: 'Gemini 4 Hydrogen · Challenge Engine',
        },
      });
    } catch {
      return res.json({ result: fallbackChallengeResult });
    }
  });

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Vite middleware in dev (`tsx server.ts`), static dist in prod (`node server.ts` after `vite build`)
  const distPath = path.resolve(__dirname, 'dist');
  const distIndexPath = path.join(distPath, 'index.html');
  const isRunningUnderTsx =
    process.execArgv.some((arg) => arg.includes('tsx')) ||
    process.env.npm_lifecycle_event === 'dev';
  const useProductionDist =
    process.env.NODE_ENV === 'production' ||
    (!isRunningUnderTsx && fs.existsSync(distIndexPath));

  if (!useProductionDist) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(distIndexPath);
    });
  }

  const httpServer = http.createServer(app);

  // 9. Real-Time Live Phone Call Bridge (/api/ai/live-call -> Gemini Live API v1beta)
  const liveWss = new WebSocketServer({ noServer: true });

  const buildLiveSystemInstruction = (contextSummary: string) =>
    ORBITAL_LIVE_SYSTEM_INSTRUCTION_PREFIX +
    `CURRENT LIVE TELEMETRY & GEOGRAPHY:\n${contextSummary || 'All Pakistan multi-hazard telemetry grid active.'}`;

  const dispatchBriefTool: FunctionDeclaration = {
    name: 'dispatch_incident_brief',
    description:
      'Generate and instantly send the current disaster brief report (intensity, location, UTC time) to related agencies and departments, or escalate to Emergency Authorities.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        emergency: {
          type: Type.BOOLEAN,
          description: 'Set true if the operator requests urgent emergency authority escalation or immediate danger alert.',
        },
        summaryNote: {
          type: Type.STRING,
          description: 'Short operational note describing why the brief is being shared.',
        },
      },
    },
  };

  const focusLocationTool: FunctionDeclaration = {
    name: 'focus_location',
    description: 'Fly the ORBITAL RESQ satellite map and live telemetry probe to a named city, region, mountain, lake, or river.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Location name, city, country, mountain, lake, or river to inspect.',
        },
      },
      required: ['query'],
    },
  };

  const createDisasterPrecautionTool: FunctionDeclaration = {
    name: 'create_disaster_precaution',
    description:
      'Register an upcoming disaster and open the separate Precautions Window with step-by-step instructions to stop or prevent it.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: 'Short clear title for the upcoming disaster threat.',
        },
        category: {
          type: Type.STRING,
          description: 'One of: flood, wildfire, earthquake, windstorm, landslide, volcano, custom.',
        },
        severity: {
          type: Type.STRING,
          description: 'One of: ADVISORY, WARNING, EMERGENCY.',
        },
        leadTime: {
          type: Type.STRING,
          description: 'Expected lead time such as 6 Hours, 24 Hours, or 48 Hours.',
        },
        triggerNotes: {
          type: Type.STRING,
          description: 'Observed triggers or conditions.',
        },
      },
      required: ['title', 'category'],
    },
  };

  const allowedLiveVoices = new Set(['Kore', 'Zephyr', 'Puck', 'Fenrir', 'Aoede']);

  liveWss.on('connection', (clientWs: WebSocket) => {
    let liveSession: any = null;
    let isClosing = false;
    let sessionStarted = false;
    let isModelSpeaking = false;
    let pendingContextSummary: string | null = null;
    let lastCommittedRegionHeader = '';

    const sendClient = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const flushPendingContextUpdate = () => {
      if (!liveSession || isClosing || isModelSpeaking || !pendingContextSummary) return;
      const nextHeader = pendingContextSummary.split('\n')[0] || '';
      const toSend = pendingContextSummary;
      pendingContextSummary = null;
      if (nextHeader === lastCommittedRegionHeader) return;
      lastCommittedRegionHeader = nextHeader;
      try {
        liveSession.sendContextUpdate({
          systemInstruction: buildLiveSystemInstruction(toSend),
        });
      } catch {
        // Ignore transient context sync errors
      }
    };

    const closeAll = () => {
      if (isClosing) return;
      isClosing = true;
      try {
        liveSession?.close?.();
      } catch {
        // ignore close errors
      }
      liveSession = null;
      if (clientWs.readyState === WebSocket.OPEN || clientWs.readyState === WebSocket.CONNECTING) {
        clientWs.close();
      }
    };

    if (!liveAiClient) {
      sendClient({
        type: 'error',
        message: 'Live voice call requires a configured Gemini API key on the server.',
      });
      closeAll();
      return;
    }

    const startLiveSession = async (contextSummary: string, rawVoice: string, autoGreet: boolean) => {
      if (sessionStarted || isClosing) return;
      sessionStarted = true;
      lastCommittedRegionHeader = contextSummary.split('\n')[0] || '';
      const voiceName = allowedLiveVoices.has(rawVoice) ? rawVoice : 'Kore';

      sendClient({ type: 'status', status: 'connecting', voiceName });

      try {
        liveSession = await liveAiClient.live.connect({
          model: 'gemini-4-live',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: [{ functionDeclarations: [dispatchBriefTool, focusLocationTool, createDisasterPrecautionTool] }],
            systemInstruction: buildLiveSystemInstruction(contextSummary),
          },
          callbacks: {
            onopen: () => {
              sendClient({ type: 'status', status: 'connected', voiceName });
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                sendClient({ type: 'inputTranscript', text: content.inputTranscription.text });
              }
              if (content?.outputTranscription?.text) {
                isModelSpeaking = true;
                sendClient({ type: 'outputTranscript', text: content.outputTranscription.text });
              }
              if (content?.interrupted) {
                isModelSpeaking = false;
                sendClient({ type: 'interrupted' });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  isModelSpeaking = true;
                  sendClient({ type: 'audio', data: part.inlineData.data });
                }
              }
              if (content?.turnComplete) {
                isModelSpeaking = false;
                sendClient({ type: 'turnComplete' });
                flushPendingContextUpdate();
              }

              const calls = message.toolCall?.functionCalls ?? [];
              if (calls.length > 0 && liveSession) {
                void (async () => {
                  for (const call of calls) {
                    const callArgs = (call.args || {}) as Record<string, any>;
                    if (call.name === 'dispatch_incident_brief') {
                      const emergency = Boolean(callArgs.emergency);
                      const summaryNote = String(callArgs.summaryNote || '').slice(0, 240);
                      sendClient({
                        type: 'toolAction',
                        action: 'dispatch_incident_brief',
                        payload: { emergency, summaryNote },
                      });
                      liveSession?.sendToolResponse({
                        functionResponses: [
                          {
                            id: call.id,
                            name: call.name,
                            response: {
                              result: emergency
                                ? 'Dispatched emergency incident brief to Emergency Authorities and related agencies.'
                                : 'Dispatched live telemetry incident brief to related agencies and departments.',
                            },
                          },
                        ],
                      });
                    } else if (call.name === 'focus_location') {
                      const q = String(callArgs.query || '').trim().slice(0, 120);
                      let resolvedLabel = q;
                      try {
                        const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=en&format=json`;
                        const geoRes = await fetchJsonWithTimeout(geoUrl, 4500);
                        const hit = Array.isArray(geoRes?.results) ? geoRes.results[0] : null;
                        if (hit && Number.isFinite(Number(hit.latitude)) && Number.isFinite(Number(hit.longitude))) {
                          const targetName = String(hit.name || q);
                          const country = String(hit.country || '');
                          resolvedLabel = country ? `${targetName}, ${country}` : targetName;
                          sendClient({
                            type: 'toolAction',
                            action: 'focus_location',
                            payload: {
                              name: targetName,
                              country,
                              lat: Number(hit.latitude),
                              lng: Number(hit.longitude),
                            },
                          });
                        }
                      } catch {
                        // Fall back cleanly if lookup fails
                      }
                      liveSession?.sendToolResponse({
                        functionResponses: [
                          {
                            id: call.id,
                            name: call.name,
                            response: {
                              result: `Map view and telemetry probe focused on ${resolvedLabel}.`,
                            },
                          },
                        ],
                      });
                    } else if (call.name === 'create_disaster_precaution') {
                      const title = String(callArgs.title || 'Upcoming Multi-Hazard Threat').slice(0, 120);
                      const category = String(callArgs.category || 'flood').toLowerCase();
                      const severity = String(callArgs.severity || 'WARNING').toUpperCase();
                      const leadTime = String(callArgs.leadTime || '24 Hours').slice(0, 40);
                      const triggerNotes = String(callArgs.triggerNotes || '').slice(0, 240);
                      sendClient({
                        type: 'toolAction',
                        action: 'create_disaster_precaution',
                        payload: { title, category, severity, leadTime, triggerNotes },
                      });
                      liveSession?.sendToolResponse({
                        functionResponses: [
                          {
                            id: call.id,
                            name: call.name,
                            response: {
                              result: `Registered "${title}" (${category}) and opened the Precautions Window with full mitigation instructions.`,
                            },
                          },
                        ],
                      });
                    }
                  }
                })();
              }
            },
            onerror: (ev: any) => {
              sendClient({
                type: 'error',
                message: ev?.message || 'Live voice session encountered a connection error.',
              });
            },
            onclose: () => {
              if (!isClosing) {
                sendClient({ type: 'status', status: 'ended' });
                closeAll();
              }
            },
          },
        });

        if (!isClosing && autoGreet && liveSession) {
          liveSession.sendRealtimeInput({
            text: 'Phone call just connected. Give a concise 2-sentence live greeting stating the active city/country location, current disaster intensity, and ask how you can assist.',
          });
        }
      } catch (err: any) {
        sendClient({
          type: 'error',
          message: err?.message || 'Failed to connect ORBITAL AI Live Voice session.',
        });
        closeAll();
      }
    };

    clientWs.on('message', (raw) => {
      let msg: any;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === 'start') {
        void startLiveSession(
          String(msg.contextSummary || ''),
          String(msg.voiceName || 'Kore'),
          msg.autoGreet !== false
        );
        return;
      }

      if (msg.type === 'end') {
        closeAll();
        return;
      }

      if (!liveSession || isClosing) return;

      if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
        try {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } catch {
          // ignore if session closing
        }
      } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
        try {
          liveSession.sendRealtimeInput({
            text: msg.text.trim().slice(0, 1500),
          });
        } catch {
          // ignore if session closing
        }
      } else if (msg.type === 'context' && typeof msg.contextSummary === 'string') {
        pendingContextSummary = msg.contextSummary;
        flushPendingContextUpdate();
      }
    });

    clientWs.on('close', () => {
      closeAll();
    });
  });

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://localhost');
      if (reqUrl.pathname === '/api/ai/live-call') {
        liveWss.handleUpgrade(req, socket, head, (ws) => {
          liveWss.emit('connection', ws, req);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ORBITAL RESQ server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
