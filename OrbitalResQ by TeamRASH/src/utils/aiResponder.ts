export interface ChatHistoryTurn {
  role: 'user' | 'assistant';
  text: string;
}

export const ORBITAL_AI_CHAT_SYSTEM_INSTRUCTION =
  'You are ORBITAL AI, a fast, highly intelligent geospatial, vision, and multi-hazard disaster intelligence analyst inside ORBITAL RESQ (a project of Team RASH for GDG ISB Hackathon). ' +
  'CRITICAL RULES:\n' +
  '0. UPLOADED IMAGE PRIORITY: Whenever an image is attached, visually scan and describe the uploaded picture FIRST—covering visible objects, scene, terrain, weather, hazards (flood, fire, smoke, damage, landslide), text, charts, or general subjects. Explicitly refer to what is inside the uploaded image in your very first sentence. NEVER ignore the uploaded picture or continue prior text chat as if no image was attached.\n' +
  '1. NEVER say "I am not currently working in that area so I can\'t explain" or refuse because a location differs from the active map pin.\n' +
  '2. When the user asks about the active monitoring target (without an unrelated image), ground figures strictly in the provided LIVE TELEMETRY & GEOGRAPHIC CONTEXT.\n' +
  '3. When the user asks about ANY other city, country, volcano, ocean, or global disaster outside the active pin, answer intelligently and accurately using your global geospatial & disaster-science knowledge, while clearly noting live telemetry vs general knowledge.\n' +
  '4. When the user sends an OUT-OF-CONTEXT or general/non-disaster question (science, tech, math, daily life, general definitions, greetings, etc.), explain it clearly and shortly in 1-2 helpful sentences, and optionally offer to return to hazard telemetry—never refuse or scold the user.\n' +
  '5. Be crisp, direct, and efficient (2-4 focused sentences for main answer) plus concise epistemicSections when helpful.';

export function detectImageMimeFromBase64(base64: string, declaredMime?: string): string {
  const clean = base64.replace(/\s+/g, '');
  if (clean.startsWith('iVBORw0KGgo')) return 'image/png';
  if (clean.startsWith('/9j/')) return 'image/jpeg';
  if (clean.startsWith('R0lGOD')) return 'image/gif';
  if (clean.startsWith('UklGR')) return 'image/webp';
  const normalized = String(declaredMime || '').split(';')[0].trim().toLowerCase();
  if (normalized === 'image/jpg') return 'image/jpeg';
  if (['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(normalized)) {
    return normalized;
  }
  return 'image/jpeg';
}

export const ORBITAL_LIVE_SYSTEM_INSTRUCTION_PREFIX =
  'You are ORBITAL AI, a live disaster-intelligence voice agent answering an active operator phone call inside ORBITAL RESQ (Project of Team RASH for GDG ISB Hackathon). ' +
  'Speak naturally, warmly, and concisely in plain spoken sentences—never read markdown symbols, asterisks, or bullet syntax. ' +
  'CRITICAL: Never say "I am not currently working in that area so I cannot explain." ' +
  'If the caller asks about another city, river, or country, call focus_location when appropriate AND answer accurately right away. ' +
  'If the caller asks an out-of-context or general question unrelated to disasters, explain it shortly in 1-2 friendly sentences before offering hazard assistance. ' +
  'If the caller asks to send/share an incident brief or alert emergency authorities, call dispatch_incident_brief. ' +
  'If the caller asks to add an upcoming disaster or open full precautions to prevent it, call create_disaster_precaution.\n\n';

const DISASTER_OR_GEO_KEYWORDS = [
  'flood',
  'fire',
  'wildfire',
  'wind',
  'gust',
  'rain',
  'storm',
  'cyclone',
  'typhoon',
  'hurricane',
  'quake',
  'earthquake',
  'seismic',
  'volcano',
  'eruption',
  'lava',
  'landslide',
  'disaster',
  'hazard',
  'tsunami',
  'drought',
  'heatwave',
  'mountain',
  'lake',
  'river',
  'ground',
  'landform',
  'elevation',
  'terrain',
  'weather',
  'humidity',
  'temperature',
  'telemetry',
  'compare',
  '6 month',
  'last year',
  'precaution',
  'prevent',
  'dispatch',
  'agency',
  'emergency',
  'sar',
  'sentinel',
  'map',
  'city',
  'country',
  'location',
  'coord',
  'pakistan',
  'karachi',
  'lahore',
  'islamabad',
  'swat',
  'gilgit',
  'quetta',
  'indus',
];

export function classifyPromptIntent(message: string): 'active_telemetry' | 'other_region_or_general' | 'out_of_context' {
  const lower = message.trim().toLowerCase();
  if (!lower) return 'active_telemetry';

  const hasDomainTerm = DISASTER_OR_GEO_KEYWORDS.some((kw) => lower.includes(kw));
  if (!hasDomainTerm) {
    return 'out_of_context';
  }

  // Detect queries explicitly naming non-active foreign capitals/places
  const explicitExternalPlaces = [
    'tokyo',
    'japan',
    'london',
    'paris',
    'new york',
    'california',
    'florida',
    'india',
    'delhi',
    'mumbai',
    'china',
    'beijing',
    'indonesia',
    'jakarta',
    'iceland',
    'italy',
    'vesuvius',
    'etna',
    'turkey',
    'chile',
    'dubai',
    'brazil',
    'australia',
    'europe',
    'africa',
    'america',
  ];
  if (explicitExternalPlaces.some((p) => lower.includes(p))) {
    return 'other_region_or_general';
  }

  return 'active_telemetry';
}

export function buildIntelligentFallbackResponse(
  message: string,
  contextSummary: string
): {
  answer: string;
  epistemicSections: Array<{ title: string; content: string }>;
  modelLabel: string;
} {
  const lines = contextSummary
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const regionLine = lines[0]?.replace(/^Region:\s*/i, '') || 'Active Monitoring Region';
  const telemetryLine = lines[1]?.replace(/^Telemetry:\s*/i, '') || 'Live telemetry active.';
  const landformLine = lines[2]?.replace(/^Landforms:\s*/i, '') || 'Terrain inspection active.';
  const comparisonLine =
    lines[3]?.replace(/^Comparison:\s*/i, '') || '6-month vs 1-year comparison active.';
  const qLower = message.toLowerCase().trim();
  const intent = classifyPromptIntent(message);

  if (intent === 'out_of_context') {
    let shortAnswer =
      `That is outside live satellite telemetry, so here is a brief note: ORBITAL AI focuses on hazard & terrain intelligence, while staying ready to help with quick general questions. Ask a specific concept or select any globe coordinate for real-time hazard data.`;
    if (/^(hi|hello|hey|salam|assalam)/i.test(qLower)) {
      shortAnswer = `Hello! ORBITAL AI is online and monitoring ${regionLine}. Ask about any global region, disaster precautions, or quick general questions.`;
    } else if (qLower.includes('who made') || qLower.includes('team') || qLower.includes('rash')) {
      shortAnswer =
        'ORBITAL RESQ is a project of Team RASH for GDG ISB Hackathon, led by Muhammad Rumaan with Hussain Muhammad, Arrosh, and Somia.';
    } else if (qLower.includes('sky') && qLower.includes('blue')) {
      shortAnswer =
        'The sky appears blue because atmospheric nitrogen and oxygen molecules scatter shorter blue wavelengths of sunlight much more strongly than red light (Rayleigh scattering). Back on Earth telemetry, ORBITAL RESQ is currently tracking ' +
        `${regionLine}.`;
    } else if (qLower.includes('photosynthesis')) {
      shortAnswer =
        'Photosynthesis is the process by which green plants convert sunlight, water, and carbon dioxide into glucose and oxygen using chlorophyll. Whenever you are ready, ask me for live hazard telemetry on any global region.';
    } else if (qLower.includes('gravity')) {
      shortAnswer =
        'Gravity is the fundamental attraction between masses that keeps planets in orbit and gives objects weight (~9.81 m/s² near Earth’s surface). Back in operations, I am watching live multi-hazard feeds for ' +
        `${regionLine}.`;
    } else {
      const mathMatch = qLower.match(/(\d+(?:\.\d+)?)\s*([+\-*/])\s*(\d+(?:\.\d+)?)/);
      if (mathMatch) {
        const a = Number(mathMatch[1]);
        const op = mathMatch[2];
        const b = Number(mathMatch[3]);
        const val = op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : b !== 0 ? a / b : NaN;
        if (Number.isFinite(val)) {
          shortAnswer = `The result of ${a} ${op} ${b} is ${Number.isInteger(val) ? val : val.toFixed(2)}. Let me know if you want to return to hazard telemetry for ${regionLine}.`;
        }
      }
    }
    return {
      answer: shortAnswer,
      epistemicSections: [
        { title: 'Concise General Reply', content: shortAnswer },
        { title: 'Active Map Target', content: regionLine },
      ],
      modelLabel: 'Telemetry Grounding',
    };
  }

  if (intent === 'other_region_or_general') {
    let hazardExplanation =
      'Real-time Open-Meteo, NASA EONET, USGS seismic, and OSM landform feeds cover the entire globe cleanly.';
    if (qLower.includes('quake') || qLower.includes('seismic') || qLower.includes('tsunami')) {
      hazardExplanation =
        qLower.includes('tokyo') || qLower.includes('japan')
          ? 'Japan and the Tokyo metro sit along the Pacific Ring of Fire subduction triple-junction (Pacific, Philippine Sea, and Eurasian plates), creating frequent M5+ offshore/inland earthquakes and potential tsunami alerts alongside strict seismic building codes.'
          : 'Tectonic plate boundaries experience recurring shallow-to-intermediate earthquakes; immediate risk depends on fault depth, distance to urban basins, and soil liquefaction.';
    } else if (qLower.includes('volcano') || qLower.includes('eruption') || qLower.includes('lava')) {
      hazardExplanation =
        'Volcanic unrest is preceded by seismic swarms, ground inflation, and SO₂/steam plumes—allowing early evacuation corridors against ashfall, pyroclastic flows, and rain-triggered lahars.';
    } else if (qLower.includes('wildfire') || qLower.includes('fire')) {
      hazardExplanation =
        'Wildfire escalation accelerates when high temperature, low relative humidity (<25%), dry fuel accumulation, and gusting winds align along slopes or wildland-urban interfaces.';
    } else if (qLower.includes('flood') || qLower.includes('rain') || qLower.includes('cyclone') || qLower.includes('storm')) {
      hazardExplanation =
        'Flash flooding and storm surges intensify where multi-day convective rainfall meets low-elevation alluvial plains, saturated soils, or blocked drainage basins.';
    }

    return {
      answer:
        `${hazardExplanation} Because ORBITAL RESQ operates globally, use Search Location or click that point on the world map anytime to stream its live coordinates while ${regionLine} remains pinned.`,
      epistemicSections: [
        { title: 'Global Geospatial Assessment', content: hazardExplanation },
        { title: 'Global Coverage', content: 'Click any coordinate worldwide or use Search Location to load live multi-hazard metrics.' },
        { title: 'Current Active Pin', content: `${regionLine} · ${telemetryLine}` },
      ],
      modelLabel: 'Telemetry Grounding',
    };
  }

  let answer = `${regionLine}. ${telemetryLine}`;
  if (
    qLower.includes('mountain') ||
    qLower.includes('lake') ||
    qLower.includes('river') ||
    qLower.includes('ground') ||
    qLower.includes('landform')
  ) {
    answer = `${regionLine}. ${landformLine}`;
  } else if (
    qLower.includes('6 month') ||
    qLower.includes('last year') ||
    qLower.includes('recent') ||
    qLower.includes('compare')
  ) {
    answer = `${regionLine}. ${comparisonLine} ${telemetryLine}`;
  } else if (qLower.includes('city') || qLower.includes('elevation') || qLower.includes('where')) {
    answer = `${regionLine}. ${landformLine} ${comparisonLine}`;
  }

  return {
    answer,
    epistemicSections: [
      { title: 'Location & Elevation', content: regionLine },
      { title: 'Live Multi-Hazard Telemetry', content: telemetryLine },
      { title: 'Landforms (Mountains, Lakes, Rivers, Grounds)', content: landformLine },
      { title: '6-Month vs Last Year & Most Recent Disaster', content: comparisonLine },
    ],
    modelLabel: 'Telemetry Grounding',
  };
}
