import type { StudyAoi, TerrainFeature } from '../types/orbital.ts';

export const STUDY_AOIS: StudyAoi[] = [
  {
    id: 'all-pakistan',
    name: 'All Pakistan — National Multi-Hazard Grid',
    city: 'Multan',
    country: 'Pakistan',
    regionLabel: 'National Corridor · Indus & Mountains',
    description:
      'National multi-hazard grid covering the Indus River alluvial plains, Karakoram-Himalayan mountains, Lake Manchar basin, and Makran coastal grounds.',
    center: { lat: 30.375, lng: 69.345 },
    zoom: 5,
    bounds: { south: 23.8, west: 61.0, north: 37.1, east: 77.5 },
    candidateAreaKm2: 7840,
    baselineScenes: 14,
    comparisonScenes: 16,
    rainfallHistoricalMm: 1025,
    defaultLandform: 'Indus Alluvial Plain, Sulaiman Mountains & Balochistan Plateau',
  },
  {
    id: 'lower-indus-sindh',
    name: 'Lower Indus / Sindh Basin',
    city: 'Sukkur',
    country: 'Pakistan',
    regionLabel: 'Sindh Flood Corridor · Lower Indus',
    description:
      'Primary flood corridor spanning the right-bank Indus paleochannel, Lake Manchar depression, Keenjhar Lake, and Sukkur–Kotri alluvial grounds.',
    center: { lat: 26.85, lng: 68.15 },
    zoom: 7,
    bounds: { south: 24.1, west: 66.6, north: 28.5, east: 70.3 },
    candidateAreaKm2: 7840,
    baselineScenes: 14,
    comparisonScenes: 16,
    rainfallHistoricalMm: 1025,
    defaultLandform: 'Indus Riverine Floodplain, Kirthar Mountains & Lake Manchar Basin',
  },
  {
    id: 'dadu-manchar',
    name: 'Dadu & Lake Manchar Depression',
    city: 'Dadu',
    country: 'Pakistan',
    regionLabel: 'Dadu District · Western Floodplain',
    description:
      'Low-lying drainage sink receiving Kirthar Range hill-torrent runoff into Lake Manchar and the Main Nara Valley Drain.',
    center: { lat: 26.43, lng: 67.68 },
    zoom: 9,
    bounds: { south: 26.05, west: 67.25, north: 26.95, east: 68.05 },
    candidateAreaKm2: 2410,
    baselineScenes: 11,
    comparisonScenes: 13,
    rainfallHistoricalMm: 890,
    defaultLandform: 'Lake Manchar Depression, Kirthar Piedmont & Alluvial Ground',
  },
  {
    id: 'swat-hindukush',
    name: 'Swat & Hindu Kush Mountains',
    city: 'Mingora',
    country: 'Pakistan',
    regionLabel: 'Khyber Pakhtunkhwa · Alpine Watershed',
    description:
      'High-relief alpine watershed where Swat River and Kalam glaciers feed steep valley grounds and glacial lakes.',
    center: { lat: 35.222, lng: 72.425 },
    zoom: 9,
    bounds: { south: 34.6, west: 71.9, north: 35.8, east: 73.1 },
    candidateAreaKm2: 490,
    baselineScenes: 12,
    comparisonScenes: 14,
    rainfallHistoricalMm: 640,
    defaultLandform: 'Hindu Kush Mountain Peaks, Swat River & Glacial Lake Valleys',
  },
  {
    id: 'lahore-ravi',
    name: 'Lahore & Ravi River Plain',
    city: 'Lahore',
    country: 'Pakistan',
    regionLabel: 'Central Punjab · Ravi Floodplain',
    description:
      'Dense urban and agricultural grounds along the Ravi River channel and Bari Doab alluvial plains.',
    center: { lat: 31.5204, lng: 74.3587 },
    zoom: 10,
    bounds: { south: 31.25, west: 74.05, north: 31.78, east: 74.65 },
    candidateAreaKm2: 320,
    baselineScenes: 15,
    comparisonScenes: 15,
    rainfallHistoricalMm: 540,
    defaultLandform: 'Ravi River Alluvial Floodplain & Punjab Agricultural Grounds',
  },
  {
    id: 'karachi-delta',
    name: 'Karachi & Indus Coastal Delta',
    city: 'Karachi',
    country: 'Pakistan',
    regionLabel: 'Arabian Sea Coast · Hub & Malir Basins',
    description:
      'Coastal estuarine grounds, Hub Lake reservoir, Keenjhar Lake watershed, and Kirthar southern ridge lines.',
    center: { lat: 24.8607, lng: 67.0011 },
    zoom: 10,
    bounds: { south: 24.6, west: 66.65, north: 25.25, east: 67.45 },
    candidateAreaKm2: 610,
    baselineScenes: 14,
    comparisonScenes: 16,
    rainfallHistoricalMm: 470,
    defaultLandform: 'Coastal Delta Grounds, Hub Dam Lake & Malir River Basin',
  },
];

// Curated physical geography features (Mountains, Lakes, Rivers, Grounds) for instant baseline map representation
export const CURATED_LANDFORMS: Array<Omit<TerrainFeature, 'distanceKm'>> = [
  // Mountains
  {
    id: 'mtn-k2',
    name: 'K2 (Mount Godwin-Austen)',
    kind: 'mountain',
    subType: 'Peak · Karakoram Range',
    lat: 35.88,
    lng: 76.515,
    elevationM: 8611,
    description: 'Second-highest mountain peak on Earth in the Karakoram Range.',
  },
  {
    id: 'mtn-nanga-parbat',
    name: 'Nanga Parbat',
    kind: 'mountain',
    subType: 'Peak · Western Himalayas',
    lat: 35.2375,
    lng: 74.5892,
    elevationM: 8126,
    description: 'Massive Himalayan massif rising abruptly above the Indus River gorge.',
  },
  {
    id: 'mtn-tirich-mir',
    name: 'Tirich Mir',
    kind: 'mountain',
    subType: 'Peak · Hindu Kush',
    lat: 36.2525,
    lng: 71.8442,
    elevationM: 7708,
    description: 'Highest mountain in the Hindu Kush range overlooking Chitral.',
  },
  {
    id: 'mtn-kirthar',
    name: 'Kirthar Mountain Range (Kutte Ji Qabar)',
    kind: 'mountain',
    subType: 'Mountain Ridge · Sindh/Balochistan',
    lat: 26.82,
    lng: 67.15,
    elevationM: 2097,
    description: 'North-south limestone mountain range generating monsoon flash runoff into Sindh.',
  },
  {
    id: 'mtn-takht-sulaiman',
    name: 'Takht-e-Sulaiman Peak',
    kind: 'mountain',
    subType: 'Peak · Sulaiman Mountains',
    lat: 31.59,
    lng: 69.98,
    elevationM: 3487,
    description: 'Prominent mountain peak on the Sulaiman Range escarpment.',
  },
  {
    id: 'mtn-margalla',
    name: 'Margalla Hills (Tilla Charouni)',
    kind: 'mountain',
    subType: 'Foothill Ridge · Himalayas',
    lat: 33.745,
    lng: 73.065,
    elevationM: 1604,
    description: 'Limestone mountain foothills bordering Islamabad and Rawal Lake.',
  },
  // Lakes
  {
    id: 'lake-manchar',
    name: 'Lake Manchar',
    kind: 'lake',
    subType: 'Freshwater Floodplain Lake',
    lat: 26.425,
    lng: 67.64,
    elevationM: 34,
    description: 'Largest natural freshwater lake in Pakistan; primary Sindh flood detention basin.',
  },
  {
    id: 'lake-keenjhar',
    name: 'Keenjhar (Kalri) Lake',
    kind: 'lake',
    subType: 'Freshwater Lake · Thatta',
    lat: 24.948,
    lng: 68.046,
    elevationM: 16,
    description: 'Major freshwater lake supplying drinking water to Karachi and Thatta.',
  },
  {
    id: 'lake-tarbela',
    name: 'Tarbela Reservoir Lake',
    kind: 'lake',
    subType: 'Dam Reservoir · Indus Gorge',
    lat: 34.09,
    lng: 72.71,
    elevationM: 472,
    description: 'High-capacity Indus River reservoir regulating northern snowmelt discharge.',
  },
  {
    id: 'lake-mangla',
    name: 'Mangla Lake Reservoir',
    kind: 'lake',
    subType: 'Reservoir · Jhelum Basin',
    lat: 33.145,
    lng: 73.65,
    elevationM: 366,
    description: 'Major reservoir on the Jhelum River in Mirpur.',
  },
  {
    id: 'lake-saiful-muluk',
    name: 'Lake Saiful Muluk',
    kind: 'lake',
    subType: 'Alpine Glacial Lake · Kaghan',
    lat: 34.8722,
    lng: 73.6975,
    elevationM: 3224,
    description: 'High-altitude glacial lake fed by surrounding Himalayan peaks.',
  },
  {
    id: 'lake-hub',
    name: 'Hub Dam Lake',
    kind: 'lake',
    subType: 'Reservoir · Lasbela/Karachi',
    lat: 25.245,
    lng: 67.115,
    elevationM: 105,
    description: 'Earth-fill reservoir on the Hub River between Balochistan and Sindh.',
  },
  // Rivers
  {
    id: 'river-indus',
    name: 'Indus River',
    kind: 'river',
    subType: 'Primary Trunk River (3,180 km)',
    lat: 27.68,
    lng: 68.85,
    elevationM: 58,
    description: 'Mainstem river flowing from the Himalayas through Sukkur & Kotri to the Arabian Sea.',
    path: [
      [35.42, 74.12],
      [34.08, 72.69],
      [32.95, 71.56],
      [30.2, 70.85],
      [28.42, 69.72],
      [27.7, 68.85],
      [26.72, 67.95],
      [25.38, 68.32],
      [24.18, 67.62],
    ],
  },
  {
    id: 'river-chenab',
    name: 'Chenab River',
    kind: 'river',
    subType: 'Major Indus Tributary',
    lat: 31.38,
    lng: 72.18,
    elevationM: 152,
    description: 'Snow- and monsoon-fed Punjab river converging with the Indus at Mithankot.',
    path: [
      [32.62, 74.45],
      [31.78, 73.02],
      [31.18, 72.18],
      [30.15, 71.36],
      [29.15, 70.52],
    ],
  },
  {
    id: 'river-ravi',
    name: 'Ravi River',
    kind: 'river',
    subType: 'Transboundary Tributary',
    lat: 31.56,
    lng: 74.29,
    elevationM: 214,
    description: 'Alluvial river skirting Lahore before joining the Chenab.',
    path: [
      [32.18, 75.15],
      [31.68, 74.45],
      [31.48, 74.15],
      [30.88, 72.95],
      [30.58, 71.85],
    ],
  },
  {
    id: 'river-swat',
    name: 'Swat River',
    kind: 'river',
    subType: 'Alpine Glacial River',
    lat: 34.77,
    lng: 72.34,
    elevationM: 940,
    description: 'Fast-flowing mountain river originating in the Hindu Kush glaciers.',
    path: [
      [35.58, 72.58],
      [35.12, 72.46],
      [34.75, 72.32],
      [34.28, 71.88],
    ],
  },
  // Grounds / Plains / Basins / Deserts
  {
    id: 'ground-kachhi-plain',
    name: 'Kachhi Alluvial Ground & Flood Corridor',
    kind: 'ground',
    subType: 'Low-Gradient Alluvial Ground',
    lat: 28.45,
    lng: 67.85,
    elevationM: 68,
    description: 'Flat piedmont alluvial ground connecting Bolan/Mula torrents to Upper Sindh.',
  },
  {
    id: 'ground-thar-desert',
    name: 'Thar Desert & Sand Dune Grounds',
    kind: 'ground',
    subType: 'Arid Sandy Ground',
    lat: 25.65,
    lng: 70.18,
    elevationM: 75,
    description: 'Arid sandy plain and dune field bordering southeastern Sindh.',
  },
  {
    id: 'ground-potohar-plateau',
    name: 'Potohar Plateau Grounds',
    kind: 'ground',
    subType: 'Dissected Loess Plateau Ground',
    lat: 33.42,
    lng: 72.78,
    elevationM: 495,
    description: 'Elevated undulating plateau ground south of the Margalla Hills.',
  },
  {
    id: 'ground-indus-delta',
    name: 'Indus Tidal Delta & Mudflat Grounds',
    kind: 'ground',
    subType: 'Coastal Deltaic Ground',
    lat: 24.15,
    lng: 67.68,
    elevationM: 4,
    description: 'Low-elevation mangrove, creek, and estuarine mudflat grounds meeting the Arabian Sea.',
  },
  {
    id: 'ground-doab-farmland',
    name: 'Bari Doab Agricultural Grounds',
    kind: 'ground',
    subType: 'Irrigated Alluvial Plain',
    lat: 30.85,
    lng: 73.45,
    elevationM: 174,
    description: 'Fertile canal-irrigated interfluve plain between the Ravi and Sutlej rivers.',
  },
];

// Sentinel-1 SAR candidate water-change polygons (historical 2022 Pakistan floods reference layer)
export const SENTINEL_CANDIDATE_POLYGONS: Array<{
  id: string;
  label: string;
  coords: Array<[number, number]>;
}> = [
  {
    id: 'sar-jacobabad-kambar',
    label: 'Jacobabad–Qambar Candidate Water Change (~2,980 km²)',
    coords: [
      [28.18, 67.78],
      [28.25, 68.45],
      [27.72, 68.58],
      [27.64, 67.85],
    ],
  },
  {
    id: 'sar-dadu-manchar',
    label: 'Dadu–Lake Manchar Depression (~2,410 km²)',
    coords: [
      [27.25, 67.35],
      [27.32, 67.88],
      [26.35, 67.82],
      [26.42, 67.32],
    ],
  },
  {
    id: 'sar-khairpur-sukkur',
    label: 'Sukkur–Khairpur Paleochannel (~1,620 km²)',
    coords: [
      [27.75, 68.62],
      [27.62, 69.08],
      [26.92, 68.55],
      [27.15, 68.22],
    ],
  },
  {
    id: 'sar-jamshoro-thatta',
    label: 'Jamshoro–Thatta Lower Floodplain (~830 km²)',
    coords: [
      [25.95, 67.42],
      [26.02, 67.84],
      [25.32, 67.76],
      [25.41, 67.38],
    ],
  },
];

export const JRC_HISTORICAL_WATER_BAND: Array<[number, number]> = [
  [28.45, 69.52],
  [27.72, 68.86],
  [26.85, 68.02],
  [25.45, 68.31],
  [24.22, 67.68],
  [24.22, 67.56],
  [25.45, 68.18],
  [26.85, 67.9],
  [27.72, 68.74],
  [28.45, 69.4],
];

export const GEE_REFERENCE_SCRIPT = `// ORBITAL RESQ — Sentinel-1 SAR Flood Water-Change & Terrain Pipeline
// Google Earth Engine JavaScript API (COPERNICUS/S1_GRD + JRC/GSW1_4 + SRTM)

var aoi = ee.Geometry.Rectangle([66.6, 24.1, 70.3, 28.5]);
Map.centerObject(aoi, 7);

var baseline = ee.ImageCollection('COPERNICUS/S1_GRD')
  .filterBounds(aoi)
  .filterDate('2022-07-01', '2022-08-01')
  .filter(ee.Filter.eq('instrumentMode', 'IW'))
  .filter(ee.Filter.listContains('transmitterReceiverPolarisation', 'VV'))
  .filter(ee.Filter.eq('orbitProperties_pass', 'DESCENDING'))
  .select('VV');

var eventCol = ee.ImageCollection('COPERNICUS/S1_GRD')
  .filterBounds(aoi)
  .filterDate('2022-08-20', '2022-09-20')
  .filter(ee.Filter.eq('instrumentMode', 'IW'))
  .filter(ee.Filter.listContains('transmitterReceiverPolarisation', 'VV'))
  .filter(ee.Filter.eq('orbitProperties_pass', 'DESCENDING'))
  .select('VV');

var diffDb = eventCol.median().subtract(baseline.median());
var jrcWater = ee.Image('JRC/GSW1_4/GlobalSurfaceWater').select('occurrence').gte(80);
var slope = ee.Terrain.slope(ee.Image('USGS/SRTMGL1_003'));

var candidateWater = diffDb.lte(-3.0)
  .and(jrcWater.not())
  .and(slope.lte(5))
  .selfMask();

Map.addLayer(candidateWater, {palette: ['06E4FF']}, 'Candidate Flood-Related Water Change');
`;
