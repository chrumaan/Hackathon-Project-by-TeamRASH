import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Crosshair,
  ExternalLink,
  Flame,
  Layers,
  Mountain,
  Plus,
  Minus,
  RotateCcw,
  Search,
  SplitSquareHorizontal,
  SquareDashedMousePointer,
  Waves,
  Wind,
  Activity,
  X,
} from 'lucide-react';
import type {
  BaseMapMode,
  BoundingBox,
  GeoInspectionResult,
  LiveTelemetryPayload,
  StudyAoi,
  TerrainFeature,
} from '../types/orbital';
import { JRC_HISTORICAL_WATER_BAND, SENTINEL_CANDIDATE_POLYGONS } from '../data/pakistanBaseline';
import { normalizeMapCoords, SINGLE_WORLD_BOUNDS } from '../utils/hazardMath';

interface LayerVisibility {
  fire: boolean;
  wind: boolean;
  quakeVolcano: boolean;
  water: boolean;
  landforms: boolean;
}

interface SearchOption {
  id: string;
  name: string;
  city: string;
  country: string;
  admin1: string;
  lat: number;
  lng: number;
}

interface OrbitalMapProps {
  activeAoi: StudyAoi;
  customBounds: BoundingBox | null;
  probeCoords: { lat: number; lng: number };
  telemetry: LiveTelemetryPayload | null;
  geoInspection: GeoInspectionResult | null;
  baseMap: BaseMapMode;
  onBaseMapChange: (mode: BaseMapMode) => void;
  layers: LayerVisibility;
  onToggleLayer: (key: keyof LayerVisibility) => void;
  onMapProbe: (lat: number, lng: number) => void;
  onSearchSelect: (target: { name: string; lat: number; lng: number }) => void;
  onCustomAoiDrawn: (bounds: BoundingBox) => void;
  onClearCustomAoi: () => void;
  flyToCoords: { lat: number; lng: number; zoom?: number; seq: number } | null;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const OrbitalMap: React.FC<OrbitalMapProps> = ({
  activeAoi,
  customBounds,
  probeCoords,
  telemetry,
  geoInspection,
  baseMap,
  onBaseMapChange,
  layers,
  onToggleLayer,
  onMapProbe,
  onSearchSelect,
  onCustomAoiDrawn,
  onClearCustomAoi,
  flyToCoords,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const labelLayerRef = useRef<L.TileLayer | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const landformGroupRef = useRef<L.LayerGroup | null>(null);
  const probeMarkerRef = useRef<L.Marker | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchOption[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const [swipeActive, setSwipeActive] = useState(false);
  const [swipePercent, setSwipePercent] = useState(50);
  const [drawMode, setDrawMode] = useState(false);
  const drawStartRef = useRef<{ lat: number; lng: number } | null>(null);
  const [drawHint, setDrawHint] = useState<string | null>(null);
  const [legendOpen, setLegendOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [mapZoom, setMapZoom] = useState(activeAoi.zoom);

  const onMapProbeRef = useRef(onMapProbe);
  onMapProbeRef.current = onMapProbe;

  const drawModeRef = useRef(drawMode);
  drawModeRef.current = drawMode;

  const onCustomAoiDrawnRef = useRef(onCustomAoiDrawn);
  onCustomAoiDrawnRef.current = onCustomAoiDrawn;

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [activeAoi.center.lat, activeAoi.center.lng],
      zoom: activeAoi.zoom,
      minZoom: 2,
      maxZoom: 18,
      worldCopyJump: false,
      maxBounds: SINGLE_WORLD_BOUNDS,
      maxBoundsViscosity: 1.0,
      zoomControl: false,
      attributionControl: true,
    });

    const overlays = L.layerGroup().addTo(map);
    const landforms = L.layerGroup().addTo(map);

    mapInstanceRef.current = map;
    overlayGroupRef.current = overlays;
    landformGroupRef.current = landforms;

    map.on('click', (e: L.LeafletMouseEvent) => {
      const { lat, lng } = normalizeMapCoords(e.latlng.lat, e.latlng.lng);
      if (drawModeRef.current) {
        if (!drawStartRef.current) {
          drawStartRef.current = { lat, lng };
          setDrawHint('Click opposite corner on map to complete custom AOI rectangle');
        } else {
          const p1 = drawStartRef.current;
          drawStartRef.current = null;
          setDrawMode(false);
          setDrawHint(null);
          onCustomAoiDrawnRef.current({
            south: Math.min(p1.lat, lat),
            west: Math.min(p1.lng, lng),
            north: Math.max(p1.lat, lat),
            east: Math.max(p1.lng, lng),
          });
        }
        return;
      }
      onMapProbeRef.current(lat, lng);
    });

    const handleZoomEnd = () => {
      setMapZoom(map.getZoom());
    };
    map.on('zoomend', handleZoomEnd);

    const handleResize = () => {
      map.invalidateSize();
    };
    window.addEventListener('resize', handleResize);

    return () => {
      map.off('zoomend', handleZoomEnd);
      window.removeEventListener('resize', handleResize);
      map.remove();
      mapInstanceRef.current = null;
      overlayGroupRef.current = null;
      landformGroupRef.current = null;
    };
  }, []);

  // Update Base Map Tile Layer
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }
    if (labelLayerRef.current) {
      map.removeLayer(labelLayerRef.current);
      labelLayerRef.current = null;
    }

    if (baseMap === 'terrain') {
      tileLayerRef.current = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
        maxZoom: 17,
        minZoom: 2,
        noWrap: true,
        bounds: SINGLE_WORLD_BOUNDS,
        attribution: 'Map data: © OpenStreetMap contributors, SRTM | Style: © OpenTopoMap',
      }).addTo(map);
    } else {
      tileLayerRef.current = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 18,
          minZoom: 2,
          noWrap: true,
          bounds: SINGLE_WORLD_BOUNDS,
          attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
        }
      ).addTo(map);

      if (baseMap === 'hybrid') {
        labelLayerRef.current = L.tileLayer(
          'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
          {
            maxZoom: 18,
            minZoom: 2,
            noWrap: true,
            bounds: SINGLE_WORLD_BOUNDS,
            opacity: 0.9,
          }
        ).addTo(map);
      }
    }
  }, [baseMap]);

  // Fly to AOI when activeAoi changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.setView([activeAoi.center.lat, activeAoi.center.lng], activeAoi.zoom, { animate: true });
  }, [activeAoi.id]);

  // Fly to explicit coordinates when triggered
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !flyToCoords) return;
    map.setView([flyToCoords.lat, flyToCoords.lng], flyToCoords.zoom ?? 9, { animate: true });
  }, [flyToCoords?.seq]);

  // Render Hazard Overlays (Water, AOI bounds, Fire, Wind, Quakes, Volcanoes)
  useEffect(() => {
    const group = overlayGroupRef.current;
    const map = mapInstanceRef.current;
    if (!group || !map) return;

    group.clearLayers();

    // Study AOI Boundary Rectangle (non-interactive so clicks always probe map coordinates)
    const bounds = customBounds || activeAoi.bounds;
    L.rectangle(
      [
        [bounds.south, bounds.west],
        [bounds.north, bounds.east],
      ],
      {
        color: customBounds ? '#FFB84D' : '#06E4FF',
        weight: 1.5,
        fillOpacity: 0.03,
        dashArray: customBounds ? '6 4' : undefined,
        interactive: false,
      }
    ).addTo(group);

    // Water & SAR Candidate Change layer
    if (layers.water) {
      L.polygon(JRC_HISTORICAL_WATER_BAND, {
        color: '#2563EB',
        weight: 1.5,
        fillColor: '#2563EB',
        fillOpacity: 0.25,
      })
        .bindPopup(
          '<div class="text-xs"><strong>JRC Historical Surface Water (GSW1_4)</strong><br/>Permanent river channel baseline mask.</div>'
        )
        .addTo(group);

      for (const poly of SENTINEL_CANDIDATE_POLYGONS) {
        L.polygon(poly.coords, {
          color: '#06E4FF',
          weight: 1.5,
          fillColor: '#06E4FF',
          fillOpacity: 0.28,
        })
          .bindPopup(
            `<div class="text-xs"><strong>Candidate Flood-Related Water Change</strong><br/>${escapeHtml(poly.label)}<br/><span class="text-slate-400">Sentinel-1 GRD Δσ° &le; -3.0 dB</span></div>`
          )
          .addTo(group);
      }
    }

    // Wind 9-Sector Vectors (hide crowded inner ring on wide zoom <= 6)
    if (layers.wind && telemetry?.windSectors) {
      const displaySectors =
        activeAoi.zoom <= 6
          ? telemetry.windSectors.filter((s) => ['NW', 'NE', 'C', 'SW', 'SE'].includes(s.sector))
          : telemetry.windSectors;

      for (const sec of displaySectors) {
        const latOffset = activeAoi.zoom <= 6 && sec.sector !== 'C' ? (sec.lat - activeAoi.center.lat) * 2.2 : 0;
        const lngOffset = activeAoi.zoom <= 6 && sec.sector !== 'C' ? (sec.lng - activeAoi.center.lng) * 2.2 : 0;
        const plotLat = activeAoi.zoom <= 6 && sec.sector !== 'C' ? activeAoi.center.lat + latOffset : sec.lat;
        const plotLng = activeAoi.zoom <= 6 && sec.sector !== 'C' ? activeAoi.center.lng + lngOffset : sec.lng;

        const icon = L.divIcon({
          className: 'orbital-custom-div-icon',
          html: `<div style="display:inline-flex;align-items:center;gap:4px;background:#071120f2;border:1px solid #2CE59B99;border-radius:4px;padding:2px 6px;color:#EDF4FC;font-family:'JetBrains Mono',monospace;font-size:10px;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.6);">
            <span style="display:inline-block;transform:rotate(${sec.directionDeg}deg);color:#2CE59B;font-weight:700;">↑</span>
            <span>${Math.round(sec.speedKmh)}</span>
          </div>`,
          iconSize: [42, 22],
          iconAnchor: [21, 11],
        });
        L.marker([plotLat, plotLng], { icon })
          .bindPopup(
            `<div class="text-xs"><strong>Sector ${escapeHtml(sec.sector)} Surface Wind</strong><br/>Speed: ${sec.speedKmh} km/h · Gusts: ${sec.gustsKmh} km/h<br/>Bearing: ${sec.directionDeg}°</div>`
          )
          .addTo(group);
      }
    }

    // Active Fire Hotspots (NASA EONET)
    if (layers.fire && telemetry?.fires) {
      for (const fire of telemetry.fires.slice(0, 25)) {
        const fc = normalizeMapCoords(fire.lat, fire.lng);
        L.circle([fc.lat, fc.lng], {
          radius: 45000,
          color: '#FF5C35',
          weight: 1,
          fillColor: '#FF5C35',
          fillOpacity: 0.14,
          interactive: false,
        }).addTo(group);

        const fireIcon = L.divIcon({
          className: 'orbital-custom-div-icon',
          html: `<div style="width:20px;height:20px;border-radius:9999px;background:#FF5C35;border:2px solid #FFF2EE;display:flex;align-items:center;justify-content:center;font-size:10px;color:#fff;box-shadow:0 0 10px rgba(255,92,53,0.7);">🔥</div>`,
          iconSize: [20, 20],
          iconAnchor: [10, 10],
        });
        L.marker([fc.lat, fc.lng], { icon: fireIcon })
          .bindPopup(
            `<div class="text-xs"><strong>${escapeHtml(fire.title)}</strong><br/>Category: Wildfire (${escapeHtml(fire.sourceLabel)})<br/>Date: ${escapeHtml(fire.dateIso.slice(0, 10))} · ${fire.distanceKm} km from target</div>`
          )
          .addTo(group);
      }
    }

    // Earthquakes & Volcanoes
    if (layers.quakeVolcano && telemetry) {
      for (const q of telemetry.quakes.slice(0, 35)) {
        const qc = normalizeMapCoords(q.lat, q.lng);
        const qIcon = L.divIcon({
          className: 'orbital-custom-div-icon',
          html: `<div style="background:#FFB84D;color:#050911;font-family:'JetBrains Mono',monospace;font-weight:700;font-size:10px;padding:1px 6px;border-radius:999px;border:1px solid #FFF7E6;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.5);">M${q.mag.toFixed(1)}</div>`,
          iconSize: [42, 20],
          iconAnchor: [21, 10],
        });
        L.marker([qc.lat, qc.lng], { icon: qIcon })
          .bindPopup(
            `<div class="text-xs"><strong>Earthquake M${q.mag.toFixed(1)}</strong><br/>${escapeHtml(q.place)}<br/>Depth: ${q.depthKm} km · ${q.distanceKm} km away<br/>Time: ${escapeHtml(q.timeIso.slice(0, 16).replace('T', ' '))} UTC</div>`
          )
          .addTo(group);
      }

      for (const v of telemetry.volcanoes.slice(0, 15)) {
        const vc = normalizeMapCoords(v.lat, v.lng);
        const vIcon = L.divIcon({
          className: 'orbital-custom-div-icon',
          html: `<div style="background:#E11D48;color:#FFFFFF;font-family:'JetBrains Mono',monospace;font-weight:700;font-size:10px;padding:2px 6px;border-radius:4px;border:1px solid #FFE4E6;white-space:nowrap;">▲ VOLC</div>`,
          iconSize: [52, 20],
          iconAnchor: [26, 10],
        });
        L.marker([vc.lat, vc.lng], { icon: vIcon })
          .bindPopup(
            `<div class="text-xs"><strong>${escapeHtml(v.title)}</strong><br/>Active Volcanic Eruption (${escapeHtml(v.sourceLabel)})<br/>Date: ${escapeHtml(v.dateIso.slice(0, 10))} · ${v.distanceKm} km away</div>`
          )
          .addTo(group);
      }
    }
  }, [activeAoi, customBounds, telemetry, layers.fire, layers.wind, layers.quakeVolcano, layers.water]);

  // Render Mountains, Lakes, Rivers & Grounds Layer
  useEffect(() => {
    const lGroup = landformGroupRef.current;
    if (!lGroup) return;
    lGroup.clearLayers();

    if (!layers.landforms || !geoInspection?.features) return;

    const kindBadgeStyle: Record<TerrainFeature['kind'], { symbol: string; bg: string; border: string; label: string }> = {
      mountain: { symbol: '▲', bg: '#2B1E12', border: '#F59E0B', label: 'MTN' },
      lake: { symbol: '◉', bg: '#0B243B', border: '#38BDF8', label: 'LAKE' },
      river: { symbol: '〜', bg: '#0B2942', border: '#06E4FF', label: 'RIVER' },
      ground: { symbol: '▤', bg: '#132A1F', border: '#34D399', label: 'GROUND' },
    };

    // Pick up to 8 well-spaced landform features (prioritizing diversity across mountain, lake, river, ground)
    const picked: TerrainFeature[] = [];
    const kindsOrder: TerrainFeature['kind'][] = ['mountain', 'lake', 'river', 'ground'];
    for (const k of kindsOrder) {
      const match = geoInspection.features.filter((f) => f.kind === k).slice(0, 2);
      picked.push(...match);
    }

    const placedCoords: Array<{ lat: number; lng: number }> = [];
    for (const feat of picked.slice(0, 8)) {
      if (feat.kind === 'river' && feat.path && feat.path.length > 1) {
        L.polyline(feat.path, {
          color: '#38BDF8',
          weight: 2.5,
          opacity: 0.78,
          dashArray: '5 4',
        })
          .bindPopup(
            `<div class="text-xs"><strong>River: ${escapeHtml(feat.name)}</strong><br/>${escapeHtml(feat.subType)}<br/>${escapeHtml(feat.description)}</div>`
          )
          .addTo(lGroup);
      }

      if (feat.kind === 'lake') {
        L.circle([feat.lat, feat.lng], {
          radius: 9000,
          color: '#38BDF8',
          weight: 1.5,
          fillColor: '#0284C7',
          fillOpacity: 0.25,
          interactive: false,
        }).addTo(lGroup);
      }

      if (feat.kind === 'ground') {
        L.circle([feat.lat, feat.lng], {
          radius: 16000,
          color: '#34D399',
          weight: 1,
          dashArray: '4 4',
          fillColor: '#10B981',
          fillOpacity: 0.1,
          interactive: false,
        }).addTo(lGroup);
      }

      const style = kindBadgeStyle[feat.kind];
      if (mapZoom < 6) {
        L.circleMarker([feat.lat, feat.lng], {
          radius: 5,
          color: style.border,
          weight: 1.5,
          fillColor: style.bg,
          fillOpacity: 0.9,
        })
          .bindPopup(
            `<div class="text-xs"><strong>${escapeHtml(style.label)}: ${escapeHtml(feat.name)}</strong><br/>${escapeHtml(feat.subType)}${feat.elevationM ? ` · Elevation: ${feat.elevationM} m` : ''}<br/>Distance: ${feat.distanceKm} km<br/><span class="text-slate-300">${escapeHtml(feat.description)}</span></div>`
          )
          .addTo(lGroup);
        continue;
      }

      // Skip placing a text badge if it would overlap an adjacent label at current zoom
      const latGap = Math.max(0.28, 3.6 / Math.pow(2, mapZoom - 5));
      const lngGap = latGap * 1.9;
      const tooClose = placedCoords.some(
        (p) => Math.abs(p.lat - feat.lat) < latGap && Math.abs(p.lng - feat.lng) < lngGap
      );
      if (tooClose) continue;
      placedCoords.push({ lat: feat.lat, lng: feat.lng });

      const eleTxt = feat.elevationM ? ` · ${feat.elevationM}m` : '';
      const shortName = feat.name.length > 18 ? `${feat.name.slice(0, 17)}…` : feat.name;
      const icon = L.divIcon({
        className: 'orbital-custom-div-icon',
        html: `<div style="display:inline-flex;align-items:center;gap:4px;background:${style.bg}f2;border:1px solid ${style.border};border-radius:5px;padding:2px 6px;color:#EDF4FC;font-size:10px;font-family:'JetBrains Mono',monospace;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.65);">
          <span style="color:${style.border};font-weight:700;">${style.symbol}</span>
          <span>${escapeHtml(shortName)}${eleTxt}</span>
        </div>`,
        iconSize: [115, 22],
        iconAnchor: [57, 11],
      });

      L.marker([feat.lat, feat.lng], { icon })
        .bindPopup(
          `<div class="text-xs"><strong>${escapeHtml(style.label)}: ${escapeHtml(feat.name)}</strong><br/>${escapeHtml(feat.subType)}${feat.elevationM ? ` · Elevation: ${feat.elevationM} m` : ''}<br/>Distance: ${feat.distanceKm} km<br/><span class="text-slate-300">${escapeHtml(feat.description)}</span></div>`
        )
        .addTo(lGroup);
    }
  }, [geoInspection, layers.landforms, mapZoom]);

  // Render active probed point blue marker immediately on coordinate change
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (probeMarkerRef.current) {
      map.removeLayer(probeMarkerRef.current);
      probeMarkerRef.current = null;
    }

    const pinIcon = L.divIcon({
      className: 'orbital-custom-div-icon',
      html: `<div data-testid="active-blue-marker" style="width:16px;height:16px;border-radius:9999px;background:#06E4FF;border:2.5px solid #FFFFFF;box-shadow:0 0 14px rgba(6,228,255,0.95);"></div>`,
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    });
    probeMarkerRef.current = L.marker([probeCoords.lat, probeCoords.lng], {
      icon: pinIcon,
      zIndexOffset: 1000,
      interactive: false,
    }).addTo(map);
  }, [probeCoords.lat, probeCoords.lng]);

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setIsSearching(true);
    try {
      const resp = await fetch(`/api/geo/search?q=${encodeURIComponent(q)}`);
      const data = await resp.json();
      const results: SearchOption[] = Array.isArray(data.results) ? data.results : [];
      setSearchResults(results);
      if (results.length > 0) {
        onSearchSelect({ name: results[0].name, lat: results[0].lat, lng: results[0].lng });
        setSearchOpen(false);
      }
    } finally {
      setIsSearching(false);
    }
  };

  const probeLat = probeCoords.lat;
  const probeLng = probeCoords.lng;
  const isResolvingGeo =
    !geoInspection ||
    Math.abs(geoInspection.lat - probeCoords.lat) > 0.002 ||
    Math.abs(geoInspection.lng - probeCoords.lng) > 0.002;
  const earthUrl = `https://earth.google.com/web/@${probeLat.toFixed(4)},${probeLng.toFixed(4)},${Math.max(150, (geoInspection?.elevationM || 50) + 1200)}a,18000d,35y,0h,0t,0r`;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#050911]" data-testid="orbital-map-stage">
      {/* Leaflet Canvas */}
      <div ref={mapContainerRef} className="h-full w-full z-0" />

      {/* Interactive Swipe Compare Split-Overlay */}
      {swipeActive && (
        <div
          className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
          style={{
            clipPath: `inset(0 ${100 - swipePercent}% 0 0)`,
            background: 'linear-gradient(135deg, rgba(6,228,255,0.12), rgba(5,9,17,0.38))',
            backdropFilter: 'grayscale(35%) contrast(1.08)',
          }}
        >
          <div className="absolute left-4 top-20 rounded border border-orbital-border bg-orbital-panel/90 px-2.5 py-1 font-mono text-[11px] text-orbital-text">
            Baseline (Pre-Event Reference)
          </div>
        </div>
      )}

      {swipeActive && (
        <>
          <div
            className="pointer-events-none absolute bottom-0 top-0 z-20 w-0.5 bg-orbital-accent shadow-[0_0_10px_#06E4FF]"
            style={{ left: `${swipePercent}%` }}
          />
          <div className="pointer-events-none absolute right-4 top-20 z-20 rounded border border-orbital-accent/50 bg-orbital-panel/90 px-2.5 py-1 font-mono text-[11px] text-orbital-accent">
            Live Multi-Hazard &amp; SAR Water Change
          </div>
          <div className="absolute bottom-20 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-lg border border-orbital-border bg-orbital-panel/95 px-3 py-1.5 shadow-lg">
            <span className="font-mono text-[10px] text-orbital-muted">Swipe</span>
            <input
              type="range"
              min={10}
              max={90}
              value={swipePercent}
              onChange={(e) => setSwipePercent(Number(e.target.value))}
              aria-label="Swipe comparison split position"
              className="w-36 accent-[#06E4FF]"
            />
            <span className="font-mono text-[10px] text-orbital-accent tabular-nums">{swipePercent}%</span>
          </div>
        </>
      )}

      {/* Top-Left Map Toolbar */}
      <div className="absolute left-3 top-3 z-20 flex max-w-[calc(100%-64px)] flex-wrap items-center gap-1.5">
        <div className="flex items-center rounded-lg border border-orbital-border bg-orbital-panel/95 p-0.5 backdrop-blur-sm">
          {(['satellite', 'hybrid', 'terrain'] as BaseMapMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => onBaseMapChange(mode)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                baseMap === mode
                  ? 'bg-orbital-accent text-[#050911] font-semibold'
                  : 'text-orbital-muted hover:text-orbital-text'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onToggleLayer('fire')}
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 shadow-md ${
            layers.fire
              ? 'border-orbital-fire bg-[#241013]/95 text-[#FF9B82]'
              : 'border-orbital-border bg-orbital-panel/95 text-orbital-muted hover:text-orbital-text'
          }`}
        >
          <Flame className="h-3.5 w-3.5" />
          <span>Fire</span>
        </button>

        <button
          type="button"
          onClick={() => onToggleLayer('wind')}
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 shadow-md ${
            layers.wind
              ? 'border-orbital-wind bg-[#0A221C]/95 text-orbital-wind'
              : 'border-orbital-border bg-orbital-panel/95 text-orbital-muted hover:text-orbital-text'
          }`}
        >
          <Wind className="h-3.5 w-3.5" />
          <span>Wind</span>
        </button>

        <button
          type="button"
          onClick={() => onToggleLayer('quakeVolcano')}
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 shadow-md ${
            layers.quakeVolcano
              ? 'border-orbital-caution bg-[#241B0D]/95 text-[#FFD27D]'
              : 'border-orbital-border bg-orbital-panel/95 text-orbital-muted hover:text-orbital-text'
          }`}
        >
          <Activity className="h-3.5 w-3.5" />
          <span>Quake/Volcano</span>
        </button>

        <button
          type="button"
          onClick={() => onToggleLayer('water')}
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 shadow-md ${
            layers.water
              ? 'border-orbital-accent bg-[#081F2D]/95 text-[#67F0FF]'
              : 'border-orbital-border bg-orbital-panel/95 text-orbital-muted hover:text-orbital-text'
          }`}
        >
          <Waves className="h-3.5 w-3.5" />
          <span>Water</span>
        </button>

        <button
          type="button"
          onClick={() => onToggleLayer('landforms')}
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 shadow-md ${
            layers.landforms
              ? 'border-amber-400 bg-[#23190B]/95 text-amber-300'
              : 'border-orbital-border bg-orbital-panel/95 text-orbital-muted hover:text-orbital-text'
          }`}
        >
          <Mountain className="h-3.5 w-3.5" />
          <span>Landforms</span>
        </button>

        <button
          type="button"
          onClick={() => setSearchOpen((v) => !v)}
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            searchOpen
              ? 'border-orbital-accent bg-orbital-accent/20 text-orbital-accent'
              : 'border-orbital-border bg-orbital-panel/90 text-orbital-text hover:border-orbital-accent/50'
          }`}
        >
          <Search className="h-3.5 w-3.5" />
          <span>Search Location</span>
        </button>

        <button
          type="button"
          onClick={() => setSwipeActive((v) => !v)}
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            swipeActive
              ? 'border-orbital-accent bg-orbital-accent/20 text-orbital-accent'
              : 'border-orbital-border bg-orbital-panel/90 text-orbital-muted hover:text-orbital-text'
          }`}
        >
          <SplitSquareHorizontal className="h-3.5 w-3.5" />
          <span>Swipe</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (customBounds) {
              onClearCustomAoi();
            } else {
              const next = !drawMode;
              setDrawMode(next);
              drawStartRef.current = null;
              setDrawHint(next ? 'Click first corner on map to start custom AOI box' : null);
            }
          }}
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            drawMode || customBounds
              ? 'border-orbital-caution bg-orbital-caution/20 text-orbital-caution'
              : 'border-orbital-border bg-orbital-panel/90 text-orbital-muted hover:text-orbital-text'
          }`}
        >
          <SquareDashedMousePointer className="h-3.5 w-3.5" />
          <span>{customBounds ? 'Clear Custom AOI' : drawMode ? 'Drawing AOI...' : 'Draw AOI'}</span>
        </button>
      </div>

      {/* Draw AOI Banner */}
      {drawHint && (
        <div className="absolute left-3 top-14 z-20 rounded-lg border border-orbital-caution/60 bg-orbital-panel/95 px-3 py-1.5 text-xs text-orbital-caution shadow-lg">
          {drawHint}
        </div>
      )}

      {/* Search Live Target Box */}
      {searchOpen && (
        <div className="absolute left-3 top-14 z-30 w-80 max-w-[calc(100%-24px)] rounded-xl border border-orbital-border bg-orbital-panel/95 p-3 shadow-2xl backdrop-blur-md">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-orbital-fire">
              SEARCH TARGET · CITY, MOUNTAIN, LAKE, RIVER
            </span>
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              aria-label="Close search panel"
              className="rounded p-1 text-orbital-muted hover:bg-orbital-surface hover:text-orbital-text"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <form onSubmit={handleSearchSubmit} className="flex gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="City, mountain, lake, or river..."
              aria-label="Search city, mountain, lake, or river"
              className="w-full rounded-lg border border-orbital-border bg-[#050911] px-2.5 py-1.5 text-xs text-orbital-text placeholder:text-orbital-muted/60 focus:border-orbital-accent focus:outline-none"
            />
            <button
              type="submit"
              disabled={isSearching}
              className="rounded-lg bg-orbital-accent px-3 py-1.5 text-xs font-semibold text-[#050911] hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isSearching ? '...' : 'Go'}
            </button>
          </form>

          {searchResults.length > 0 && (
            <div className="mt-2 max-h-44 space-y-1 overflow-y-auto border-t border-orbital-border/60 pt-2">
              {searchResults.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSearchSelect({ name: item.name, lat: item.lat, lng: item.lng });
                    setSearchOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs hover:bg-orbital-surface"
                >
                  <span className="font-medium text-orbital-text truncate">{item.name}</span>
                  <span className="ml-2 shrink-0 font-mono text-[10px] text-orbital-muted">
                    {item.admin1 || item.country}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Top-Right Zoom & Reset Controls */}
      <div className="absolute right-3 top-3 z-20 flex flex-col overflow-hidden rounded-lg border border-orbital-border bg-orbital-panel/95">
        <button
          type="button"
          onClick={() => mapInstanceRef.current?.zoomIn()}
          aria-label="Zoom in map"
          className="flex h-8 w-8 items-center justify-center border-b border-orbital-border text-orbital-text hover:bg-orbital-surface"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => mapInstanceRef.current?.zoomOut()}
          aria-label="Zoom out map"
          className="flex h-8 w-8 items-center justify-center border-b border-orbital-border text-orbital-text hover:bg-orbital-surface"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            mapInstanceRef.current?.setView(
              [activeAoi.center.lat, activeAoi.center.lng],
              activeAoi.zoom,
              { animate: true }
            );
            onMapProbeRef.current(activeAoi.center.lat, activeAoi.center.lng);
          }}
          aria-label="Reset map view"
          className="flex h-8 w-8 items-center justify-center text-orbital-text hover:bg-orbital-surface"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* BOTTOM-LEFT CORNER BOX: Dedicated City, Country & Lat/Lng Coordinates Probe */}
      <div
        data-testid="bottom-left-location-box"
        className="absolute bottom-3 left-3 z-20 w-[calc(100%-116px)] max-w-[290px] sm:w-72 rounded-xl border border-orbital-border bg-orbital-panel/95 px-3 py-2 sm:px-3.5 sm:py-2.5 shadow-xl backdrop-blur-md"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Crosshair className="h-3.5 w-3.5 shrink-0 text-orbital-accent" />
            <span className="truncate text-xs font-semibold text-orbital-text">
              {isResolvingGeo
                ? 'Resolving city, country...'
                : `${geoInspection.city}, ${geoInspection.country}`}
            </span>
          </div>
          <a
            href={earthUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 font-mono text-[10px] text-orbital-accent hover:underline shrink-0"
          >
            <span>Earth</span>
            <ExternalLink className="h-2.5 w-2.5" />
          </a>
        </div>

        <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-orbital-accent tabular-nums">
          <span>
            {probeLat.toFixed(4)}°{probeLat >= 0 ? 'N' : 'S'}, {Math.abs(probeLng).toFixed(4)}°
            {probeLng >= 0 ? 'E' : 'W'}
          </span>
          <span className="text-orbital-text">
            {isResolvingGeo ? 'Probing...' : `${geoInspection.elevationM} m ASL`}
          </span>
        </div>

        <div className="mt-1 flex items-center justify-between gap-2 border-t border-orbital-border/70 pt-1 text-[10px] text-orbital-muted">
          <span className="truncate">
            {isResolvingGeo
              ? 'Inspecting mountains, lakes, rivers & grounds...'
              : geoInspection.landformClass}
          </span>
          <span className="hidden sm:inline shrink-0 font-mono text-orbital-muted/90">Click map to probe</span>
        </div>
      </div>

      {/* Bottom-Right Detector & Landform Legend */}
      <div
        className={`absolute bottom-7 right-3 z-20 rounded-xl border border-orbital-border bg-orbital-panel/95 p-2 text-[11px] shadow-xl backdrop-blur-md transition-all ${
          legendOpen ? 'w-56 p-2.5' : 'w-auto'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-semibold text-orbital-text">
            <Layers className="h-3.5 w-3.5 text-orbital-accent" />
            <span className={legendOpen ? '' : 'hidden sm:inline'}>Detector Legend</span>
          </span>
          <button
            type="button"
            onClick={() => setLegendOpen((v) => !v)}
            className="text-[10px] text-orbital-accent hover:underline"
          >
            {legendOpen ? 'Hide' : 'Legend'}
          </button>
        </div>

        {legendOpen && (
          <div className="mt-2 space-y-1 border-t border-orbital-border/60 pt-2 text-[10px] text-orbital-muted">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-orbital-fire shrink-0" />
              <span>NASA EONET Wildfire</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-orbital-caution shrink-0" />
              <span>USGS Earthquake (M2.5+)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-sm bg-orbital-wind shrink-0" />
              <span>Live Wind Vector (km/h)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-sm border border-orbital-accent bg-orbital-accent/30 shrink-0" />
              <span>SAR Radar Water Change</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-amber-400 shrink-0">▲</span>
              <span>Mountains &amp; Peaks</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-sky-400 shrink-0">◉</span>
              <span>Lakes &amp; Water Basins</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-cyan-400 shrink-0">〜</span>
              <span>Rivers &amp; Channels</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-emerald-400 shrink-0">▤</span>
              <span>Grounds, Plains &amp; Valleys</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
