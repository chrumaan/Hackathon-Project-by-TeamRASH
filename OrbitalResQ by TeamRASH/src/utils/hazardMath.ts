import type { RecentDisasterSummary } from '../types/orbital.ts';

const EARTH_RADIUS_KM = 6371;

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 10) / 10;
}

export function degToCardinal(deg: number): string {
  const dirs = [
    'N',
    'NNE',
    'NE',
    'ENE',
    'E',
    'ESE',
    'SE',
    'SSE',
    'S',
    'SSW',
    'SW',
    'WSW',
    'W',
    'WNW',
    'NW',
    'NNW',
  ];
  const normalized = ((deg % 360) + 360) % 360;
  const idx = Math.round(normalized / 22.5) % 16;
  return dirs[idx];
}

export function computeBeaufort(windKmh: number): {
  scale: number;
  label: string;
} {
  if (windKmh < 1) return { scale: 0, label: 'Calm' };
  if (windKmh < 6) return { scale: 1, label: 'Light Air' };
  if (windKmh < 12) return { scale: 2, label: 'Light Breeze' };
  if (windKmh < 20) return { scale: 3, label: 'Gentle Breeze' };
  if (windKmh < 29) return { scale: 4, label: 'Moderate Breeze' };
  if (windKmh < 39) return { scale: 5, label: 'Fresh Breeze' };
  if (windKmh < 50) return { scale: 6, label: 'Strong Breeze' };
  if (windKmh < 62) return { scale: 7, label: 'Near Gale' };
  if (windKmh < 75) return { scale: 8, label: 'Gale' };
  if (windKmh < 89) return { scale: 9, label: 'Strong Gale' };
  if (windKmh < 103) return { scale: 10, label: 'Storm' };
  if (windKmh < 118) return { scale: 11, label: 'Violent Storm' };
  return { scale: 12, label: 'Hurricane Force' };
}

export function computeFireWeatherScore(
  tempC: number,
  humidityPct: number,
  windKmh: number,
  gustsKmh: number,
  drynessOffset = 0
): {
  score: number;
  tier: 'LOW' | 'MODERATE' | 'HIGH' | 'VERY HIGH' | 'EXTREME';
  vpdKpa: number;
  spreadIndex: number;
} {
  const es = 0.6108 * Math.exp((17.27 * tempC) / (tempC + 237.3));
  const ea = es * (Math.max(5, Math.min(100, humidityPct)) / 100);
  const vpdKpa = Math.max(0.05, Math.round((es - ea) * 100) / 100);

  const tempFactor = Math.max(0, Math.min(35, ((tempC - 5) / 38) * 35));
  const drynessFactor = Math.max(
    0,
    Math.min(35, ((100 - humidityPct) / 90) * 35)
  );
  const windFactor = Math.max(
    0,
    Math.min(30, ((windKmh * 0.6 + gustsKmh * 0.4) / 55) * 30)
  );

  const raw = Math.round(tempFactor + drynessFactor + windFactor + drynessOffset);
  const score = Math.max(0, Math.min(100, raw));
  const spreadIndex = Math.round((0.8 + (windKmh + gustsKmh * 0.5) / 22) * 10) / 10;

  let tier: 'LOW' | 'MODERATE' | 'HIGH' | 'VERY HIGH' | 'EXTREME' = 'LOW';
  if (score >= 80) tier = 'EXTREME';
  else if (score >= 62) tier = 'VERY HIGH';
  else if (score >= 42) tier = 'HIGH';
  else if (score >= 22) tier = 'MODERATE';

  return { score, tier, vpdKpa, spreadIndex };
}

export function computeMultiHazardComposite(params: {
  fireScore: number;
  rainfallTotalMm: number;
  maxDailyRainMm: number;
  nearestQuakeMag: number | null;
  nearestQuakeKm: number | null;
  nearestVolcanoKm: number | null;
  nearbyFireCount: number;
}): {
  floodPossibilityPct: number;
  wildfirePossibilityPct: number;
  earthquakeRiskPct: number;
  volcanoRiskPct: number;
  disasterPossibilityPct: number;
  dominantFactor: string;
} {
  const floodFromTotal = Math.min(55, (params.rainfallTotalMm / 240) * 55);
  const floodFromPeak = Math.min(45, (params.maxDailyRainMm / 65) * 45);
  const floodPossibilityPct = Math.max(
    4,
    Math.min(98, Math.round(floodFromTotal + floodFromPeak))
  );

  const wildfirePossibilityPct = Math.max(
    4,
    Math.min(
      98,
      Math.round(params.fireScore * 0.85 + Math.min(20, params.nearbyFireCount * 6))
    )
  );

  let earthquakeRiskPct = 3;
  if (params.nearestQuakeMag !== null && params.nearestQuakeKm !== null) {
    const distFactor = Math.max(0, 1 - params.nearestQuakeKm / 1200);
    const magFactor = Math.max(0, (params.nearestQuakeMag - 2.0) / 5.5);
    earthquakeRiskPct = Math.max(
      3,
      Math.min(95, Math.round(4 + distFactor * magFactor * 88))
    );
  }

  let volcanoRiskPct = 1;
  if (params.nearestVolcanoKm !== null) {
    if (params.nearestVolcanoKm <= 150) volcanoRiskPct = 78;
    else if (params.nearestVolcanoKm <= 400) volcanoRiskPct = 42;
    else if (params.nearestVolcanoKm <= 1200) volcanoRiskPct = 14;
    else volcanoRiskPct = 1;
  }

  const weighted = Math.round(
    Math.max(
      floodPossibilityPct,
      wildfirePossibilityPct,
      earthquakeRiskPct,
      volcanoRiskPct
    ) *
      0.55 +
      ((floodPossibilityPct +
        wildfirePossibilityPct +
        earthquakeRiskPct +
        volcanoRiskPct) /
        4) *
        0.45
  );
  const disasterPossibilityPct = Math.max(5, Math.min(98, weighted));

  const pairs = [
    { name: 'Flood & Rainfall Saturation', pct: floodPossibilityPct },
    { name: 'Wildfire & Thermal', pct: wildfirePossibilityPct },
    { name: 'Seismic Activity', pct: earthquakeRiskPct },
    { name: 'Volcanic Activity', pct: volcanoRiskPct },
  ].sort((a, b) => b.pct - a.pct);

  return {
    floodPossibilityPct,
    wildfirePossibilityPct,
    earthquakeRiskPct,
    volcanoRiskPct,
    disasterPossibilityPct,
    dominantFactor: `${pairs[0].name} (${pairs[0].pct}%)`,
  };
}

export function classifyLandformFromElevationAndFeatures(
  elevationM: number,
  slopeDeg: number,
  hasLake: boolean,
  hasRiver: boolean,
  hasMountain: boolean
): string {
  if (elevationM >= 2200 || (hasMountain && slopeDeg >= 12)) {
    return 'High Mountain Range & Alpine Ridge';
  }
  if (elevationM >= 750 || slopeDeg >= 6) {
    return 'Foothills, Escarpment & Highland Ground';
  }
  if (hasLake && elevationM < 450) {
    return 'Lake Basin & Depression Ground';
  }
  if (hasRiver && elevationM < 250) {
    return 'Riverine Floodplain & Alluvial Ground';
  }
  if (elevationM <= 18) {
    return 'Coastal Delta & Low-Lying Estuarine Ground';
  }
  return 'Alluvial Plain & Open Arid Ground';
}

export function formatComparisonDelta(
  currentVal: number,
  previousVal: number
): { deltaPct: number; trend: 'up' | 'down' | 'flat' } {
  if (currentVal === previousVal) {
    return { deltaPct: 0, trend: 'flat' };
  }
  if (previousVal === 0) {
    return { deltaPct: currentVal > 0 ? 100 : 0, trend: currentVal > 0 ? 'up' : 'flat' };
  }
  const pct = Math.round(((currentVal - previousVal) / previousVal) * 100);
  if (pct > 0) return { deltaPct: pct, trend: 'up' };
  if (pct < 0) return { deltaPct: pct, trend: 'down' };
  return { deltaPct: 0, trend: 'flat' };
}

export function formatRelativeTime(dateIso: string, nowMs = Date.now()): string {
  const ts = Date.parse(dateIso);
  if (Number.isNaN(ts)) return 'Unknown date';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 48) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 60) return `${diffDays}d ago`;
  const diffMonths = Math.floor(diffDays / 30);
  return `${diffMonths}mo ago`;
}

export function determineMostRecentDisaster<T extends Pick<RecentDisasterSummary, 'dateIso'>>(
  events: T[]
): T | null {
  if (!events || events.length === 0) return null;
  let best: T | null = null;
  let bestTime = -Infinity;
  for (const ev of events) {
    const t = Date.parse(ev.dateIso);
    if (!Number.isNaN(t) && t > bestTime) {
      bestTime = t;
      best = ev;
    }
  }
  return best;
}

export const SINGLE_WORLD_BOUNDS: [[number, number], [number, number]] = [
  [-85, -180],
  [85, 180],
];

export function normalizeLongitude(lng: number): number {
  if (!Number.isFinite(lng)) return 0;
  let wrapped = ((lng + 180) % 360 + 360) % 360 - 180;
  if (wrapped === -180 && lng > 0) wrapped = 180;
  return Math.round(wrapped * 100000) / 100000;
}

export function normalizeMapCoords(lat: number, lng: number): { lat: number; lng: number } {
  const safeLat = Number.isFinite(lat) ? Math.max(-85, Math.min(85, lat)) : 0;
  return {
    lat: Math.round(safeLat * 100000) / 100000,
    lng: normalizeLongitude(lng),
  };
}

