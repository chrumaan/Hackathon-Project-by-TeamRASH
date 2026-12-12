export interface TeamMemberCredit {
  name: string;
  roleTitle: string;
  responsibilities: string;
  isLead?: boolean;
}

export const HACKATHON_BANNER_TEXT = 'Project of Team RASH for GDG ISB Hackathon';

export const TEAM_NAME = 'Team RASH';
export const HACKATHON_EVENT = 'GDG ISB Hackathon';

export const TEAM_MEMBERS: TeamMemberCredit[] = [
  {
    name: 'Muhammad Rumaan',
    roleTitle: 'Team Lead · AI & API Architecture',
    responsibilities:
      'AI implementation, multi-hazard model & agent module training, Gemini Live/Chat/Transcribe API integration, and backend telemetry orchestration.',
    isLead: true,
  },
  {
    name: 'Hussain Muhammad',
    roleTitle: 'Demo Videos & Media',
    responsibilities:
      'Product demonstration video production, field scenario walkthroughs, and visual storytelling for real-world disaster response.',
  },
  {
    name: 'Arrosh',
    roleTitle: 'Idea Development & Upgrades',
    responsibilities:
      'Core concept ideation, pre-impact timeline & autonomous precautions design, and continuous system upgrades.',
  },
  {
    name: 'Somia',
    roleTitle: 'Presentation, Reports & Operations',
    responsibilities:
      'Hackathon presentation deck, structured live report handling, PDF briefing standards, and smooth workflow coordination.',
  },
];

export interface JudgingRubricCategory {
  id: number;
  category: string;
  marks: number;
  implementationHighlight: string;
}

export const GDG_JUDGING_RUBRIC: JudgingRubricCategory[] = [
  {
    id: 1,
    category: 'Problem Understanding, Solution & Innovation',
    marks: 20,
    implementationHighlight:
      'Autonomous disaster prediction before impact, T-Minus precaution timeline, and instant multi-agency emergency escalation.',
  },
  {
    id: 2,
    category: 'Functionality, Technical Implementation & Google Ecosystem Integration',
    marks: 35,
    implementationHighlight:
      'Gemini Live API voice agent with tools, Gemini 4 Hydrogen multimodal reasoning, Gemini Transcribe/TTS, Firebase Auth & Firestore, and Google Earth / GEE Sentinel-1.',
  },
  {
    id: 3,
    category: 'Event-Day Challenge Implementation',
    marks: 15,
    implementationHighlight:
      'Dedicated Event Challenge Lab for instant live scenario injection, custom constraint evaluation, prevention protocol synthesis, and dispatch proof.',
  },
  {
    id: 4,
    category: 'UI/UX & User Experience',
    marks: 15,
    implementationHighlight:
      'High-contrast command deck, single-globe crisp map with instant click probing, hands-free voice/chat, and formatted PDF reporting.',
  },
  {
    id: 5,
    category: 'Demo Video & Real-World Potential',
    marks: 15,
    implementationHighlight:
      'Real Open-Meteo/NASA EONET/USGS/OSM pipelines, webhook integration for local authorities, offline resilience, and scalable region-agnostic coverage.',
  },
];
