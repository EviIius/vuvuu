import type { ThemeId } from '@keepsake/shared';

export type VisualQuality = 'low' | 'medium' | 'high';

export interface ThemeConfig {
  id: ThemeId;
  name: string;
  editionLabel: string;
  implemented: boolean;
  /** Optional future GLB asset path (falls back to built-in procedural collectible). */
  modelUrl?: string;
  palette: {
    background: string;
    backgroundInner: string;
    pine: string;
    pineLight: string;
    burgundy: string;
    amber: string;
    brass: string;
    wood: string;
    woodDark: string;
    snow: string;
    ivory: string;
    slateBlue: string;
  };
  lighting: {
    ambientIntensity: number;
    keyColor: string;
    keyIntensity: number;
    fillColor: string;
    fillIntensity: number;
    hearthColor: string;
    hearthIntensity: number;
  };
  particles: {
    interiorCount: Record<VisualQuality, number>;
    ambientCount: Record<VisualQuality, number>;
    flakeColor: string;
    calmDriftSpeed: number;
    shakeBurstSpeed: number;
    settleSeconds: number;
  };
  base: {
    material: 'walnut' | 'ceramic';
    plaqueColor: string;
  };
  tokenStyle: {
    frameColor: string;
    backColor: string;
    ornamentColors: [string, string, string];
    maxResidentTextures: Record<VisualQuality, number>;
  };
  transitions: {
    galleryMs: number;
    shareMs: number;
    archiveMs: number;
    arrivalMs: number;
    shuffleMs: number;
  };
  audioScaleHz: number[];
}

export const THEME_REGISTRY: Record<ThemeId, ThemeConfig> = {
  snowglobe: {
    id: 'snowglobe',
    name: 'Snowglobe Shuffle',
    editionLabel: 'Winter Lodge Edition',
    implemented: true,
    palette: {
      background: '#F5F2EC',
      backgroundInner: '#FAF8F3',
      pine: '#1F3D31',
      pineLight: '#2E5646',
      burgundy: '#7A2432',
      amber: '#E8A54B',
      brass: '#C29C59',
      wood: '#5A3A28',
      woodDark: '#3A2317',
      snow: '#FBF8F1',
      ivory: '#F4EDE0',
      slateBlue: '#485B6E',
    },
    lighting: {
      ambientIntensity: 0.72,
      keyColor: '#FFF6E8',
      keyIntensity: 1.45,
      fillColor: '#DCE6F2',
      fillIntensity: 0.55,
      hearthColor: '#FFB85C',
      hearthIntensity: 2.1,
    },
    particles: {
      interiorCount: { low: 250, medium: 500, high: 800 },
      ambientCount: { low: 45, medium: 75, high: 110 },
      flakeColor: '#FFFDF8',
      calmDriftSpeed: 0.14,
      shakeBurstSpeed: 2.4,
      settleSeconds: 3.2,
    },
    base: {
      material: 'walnut',
      plaqueColor: '#CFA863',
    },
    tokenStyle: {
      frameColor: '#FBF8F2',
      backColor: '#EAE1D2',
      ornamentColors: ['#7A2432', '#1F3D31', '#C29C59'],
      maxResidentTextures: { low: 8, medium: 12, high: 16 },
    },
    transitions: {
      galleryMs: 720,
      shareMs: 520,
      archiveMs: 520,
      arrivalMs: 1450,
      shuffleMs: 1500,
    },
    audioScaleHz: [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5],
  },
  'ornament-tree': {
    id: 'ornament-tree',
    name: 'Heirloom Tree',
    editionLabel: 'Future Edition',
    implemented: false,
    palette: {
      background: '#F4F1EA',
      backgroundInner: '#FAF8F2',
      pine: '#1A382C',
      pineLight: '#285241',
      burgundy: '#842430',
      amber: '#E4A34A',
      brass: '#C8A35E',
      wood: '#533524',
      woodDark: '#362015',
      snow: '#FAF7F0',
      ivory: '#F5EFE3',
      slateBlue: '#4C5F72',
    },
    lighting: {
      ambientIntensity: 0.72,
      keyColor: '#FFF6E8',
      keyIntensity: 1.4,
      fillColor: '#DCE6F2',
      fillIntensity: 0.5,
      hearthColor: '#FFB65C',
      hearthIntensity: 1.9,
    },
    particles: {
      interiorCount: { low: 220, medium: 420, high: 680 },
      ambientCount: { low: 45, medium: 75, high: 110 },
      flakeColor: '#FFFDF8',
      calmDriftSpeed: 0.12,
      shakeBurstSpeed: 2.1,
      settleSeconds: 3.0,
    },
    base: { material: 'walnut', plaqueColor: '#C8A35E' },
    tokenStyle: {
      frameColor: '#FBF8F2',
      backColor: '#EAE1D2',
      ornamentColors: ['#842430', '#C8A35E', '#1A382C'],
      maxResidentTextures: { low: 8, medium: 12, high: 16 },
    },
    transitions: {
      galleryMs: 720,
      shareMs: 520,
      archiveMs: 520,
      arrivalMs: 1450,
      shuffleMs: 1500,
    },
    audioScaleHz: [523.25, 659.25, 783.99, 987.77, 1046.5],
  },
  wreath: {
    id: 'wreath',
    name: 'Evergreen Wreath',
    editionLabel: 'Future Edition',
    implemented: false,
    palette: {
      background: '#F5F2EC',
      backgroundInner: '#FAF8F3',
      pine: '#204032',
      pineLight: '#335D4B',
      burgundy: '#7E2430',
      amber: '#DF9B47',
      brass: '#C29C59',
      wood: '#5A3A28',
      woodDark: '#3A2317',
      snow: '#FBF8F1',
      ivory: '#F4EDE0',
      slateBlue: '#4A5C6E',
    },
    lighting: {
      ambientIntensity: 0.75,
      keyColor: '#FFF7EA',
      keyIntensity: 1.4,
      fillColor: '#DDE7F2',
      fillIntensity: 0.55,
      hearthColor: '#FFBA60',
      hearthIntensity: 1.7,
    },
    particles: {
      interiorCount: { low: 200, medium: 400, high: 650 },
      ambientCount: { low: 45, medium: 75, high: 110 },
      flakeColor: '#FFFDF8',
      calmDriftSpeed: 0.13,
      shakeBurstSpeed: 2.0,
      settleSeconds: 3.0,
    },
    base: { material: 'ceramic', plaqueColor: '#C29C59' },
    tokenStyle: {
      frameColor: '#FBF8F2',
      backColor: '#EAE1D2',
      ornamentColors: ['#7E2430', '#204032', '#C29C59'],
      maxResidentTextures: { low: 8, medium: 12, high: 16 },
    },
    transitions: {
      galleryMs: 720,
      shareMs: 520,
      archiveMs: 520,
      arrivalMs: 1450,
      shuffleMs: 1500,
    },
    audioScaleHz: [493.88, 587.33, 739.99, 880.0, 987.77],
  },
  'gift-box': {
    id: 'gift-box',
    name: 'Keepsake Parcel',
    editionLabel: 'Future Edition',
    implemented: false,
    palette: {
      background: '#F5F2EC',
      backgroundInner: '#FAF8F3',
      pine: '#1F3D31',
      pineLight: '#2E5646',
      burgundy: '#7A2432',
      amber: '#E8A54B',
      brass: '#C29C59',
      wood: '#5A3A28',
      woodDark: '#3A2317',
      snow: '#FBF8F1',
      ivory: '#F4EDE0',
      slateBlue: '#485B6E',
    },
    lighting: {
      ambientIntensity: 0.72,
      keyColor: '#FFF6E8',
      keyIntensity: 1.45,
      fillColor: '#DCE6F2',
      fillIntensity: 0.55,
      hearthColor: '#FFB85C',
      hearthIntensity: 1.9,
    },
    particles: {
      interiorCount: { low: 200, medium: 400, high: 650 },
      ambientCount: { low: 45, medium: 75, high: 110 },
      flakeColor: '#FFFDF8',
      calmDriftSpeed: 0.14,
      shakeBurstSpeed: 2.2,
      settleSeconds: 3.0,
    },
    base: { material: 'ceramic', plaqueColor: '#CFA863' },
    tokenStyle: {
      frameColor: '#FBF8F2',
      backColor: '#EAE1D2',
      ornamentColors: ['#7A2432', '#1F3D31', '#C29C59'],
      maxResidentTextures: { low: 8, medium: 12, high: 16 },
    },
    transitions: {
      galleryMs: 720,
      shareMs: 520,
      archiveMs: 520,
      arrivalMs: 1450,
      shuffleMs: 1500,
    },
    audioScaleHz: [523.25, 587.33, 659.25, 783.99, 1046.5],
  },
  'winter-village': {
    id: 'winter-village',
    name: 'Winter Village',
    editionLabel: 'Future Edition',
    implemented: false,
    palette: {
      background: '#F5F2EC',
      backgroundInner: '#FAF8F3',
      pine: '#1F3D31',
      pineLight: '#2E5646',
      burgundy: '#7A2432',
      amber: '#E8A54B',
      brass: '#C29C59',
      wood: '#5A3A28',
      woodDark: '#3A2317',
      snow: '#FBF8F1',
      ivory: '#F4EDE0',
      slateBlue: '#485B6E',
    },
    lighting: {
      ambientIntensity: 0.72,
      keyColor: '#FFF6E8',
      keyIntensity: 1.45,
      fillColor: '#DCE6F2',
      fillIntensity: 0.55,
      hearthColor: '#FFB85C',
      hearthIntensity: 2.1,
    },
    particles: {
      interiorCount: { low: 250, medium: 500, high: 800 },
      ambientCount: { low: 45, medium: 75, high: 110 },
      flakeColor: '#FFFDF8',
      calmDriftSpeed: 0.14,
      shakeBurstSpeed: 2.4,
      settleSeconds: 3.2,
    },
    base: { material: 'walnut', plaqueColor: '#CFA863' },
    tokenStyle: {
      frameColor: '#FBF8F2',
      backColor: '#EAE1D2',
      ornamentColors: ['#7A2432', '#1F3D31', '#C29C59'],
      maxResidentTextures: { low: 8, medium: 12, high: 16 },
    },
    transitions: {
      galleryMs: 720,
      shareMs: 520,
      archiveMs: 520,
      arrivalMs: 1450,
      shuffleMs: 1500,
    },
    audioScaleHz: [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5],
  },
};

export function resolveTheme(themeId: ThemeId | undefined): ThemeConfig {
  const candidate = themeId ? THEME_REGISTRY[themeId] : undefined;
  if (candidate && candidate.implemented) {
    return candidate;
  }
  return THEME_REGISTRY.snowglobe;
}
