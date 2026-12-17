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
    pineRear: string;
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
    /** Individually readable idle interior flakes (hero + soft mid/front depth bands). */
    interiorCount: Record<VisualQuality, number>;
    /** Slower exterior window snowfall outside the glass dome. */
    ambientCount: Record<VisualQuality, number>;
    flakeColor: string;
    exteriorFlakeColor: string;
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
    /** Floating cards showcased inside the globe (full set always reachable via Browse tray). */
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

const BLUE_HOUR_BASE: Omit<ThemeConfig, 'id' | 'name' | 'editionLabel' | 'implemented'> = {
  palette: {
    background: '#101E2D',
    backgroundInner: '#31495D',
    pine: '#203B31',
    pineLight: '#2E5345',
    pineRear: '#1E3434',
    burgundy: '#7A2432',
    amber: '#F2B66A',
    brass: '#B58B52',
    wood: '#4B2F21',
    woodDark: '#2D1B16',
    snow: '#F3EFE7',
    ivory: '#F6F0E5',
    slateBlue: '#31495D',
  },
  lighting: {
    ambientIntensity: 0.44,
    keyColor: '#BFD6EE',
    keyIntensity: 1.25,
    fillColor: '#4B6B8A',
    fillIntensity: 0.52,
    hearthColor: '#F5B05A',
    hearthIntensity: 2.55,
  },
  particles: {
    interiorCount: { low: 18, medium: 28, high: 36 },
    ambientCount: { low: 10, medium: 18, high: 26 },
    flakeColor: '#F8F6F0',
    exteriorFlakeColor: '#C9DDF0',
    calmDriftSpeed: 0.12,
    shakeBurstSpeed: 2.55,
    settleSeconds: 2.75,
  },
  base: {
    material: 'walnut',
    plaqueColor: '#B58B52',
  },
  tokenStyle: {
    frameColor: '#F6F0E5',
    backColor: '#E8DEC8',
    ornamentColors: ['#7A2432', '#203B31', '#B58B52'],
    maxResidentTextures: { low: 3, medium: 3, high: 3 },
  },
  transitions: {
    galleryMs: 420,
    shareMs: 360,
    archiveMs: 360,
    arrivalMs: 1350,
    shuffleMs: 1200,
  },
  audioScaleHz: [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5],
};

export const THEME_REGISTRY: Record<ThemeId, ThemeConfig> = {
  snowglobe: {
    ...BLUE_HOUR_BASE,
    id: 'snowglobe',
    name: 'Snowglobe Shuffle',
    editionLabel: 'Blue Hour Edition',
    implemented: true,
  },
  'ornament-tree': {
    ...BLUE_HOUR_BASE,
    id: 'ornament-tree',
    name: 'Heirloom Tree',
    editionLabel: 'Future Edition',
    implemented: false,
  },
  wreath: {
    ...BLUE_HOUR_BASE,
    id: 'wreath',
    name: 'Evergreen Wreath',
    editionLabel: 'Future Edition',
    implemented: false,
  },
  'gift-box': {
    ...BLUE_HOUR_BASE,
    id: 'gift-box',
    name: 'Keepsake Parcel',
    editionLabel: 'Future Edition',
    implemented: false,
  },
  'winter-village': {
    ...BLUE_HOUR_BASE,
    id: 'winter-village',
    name: 'Winter Village',
    editionLabel: 'Future Edition',
    implemented: false,
  },
};

export function resolveTheme(themeId: ThemeId | undefined): ThemeConfig {
  const candidate = themeId ? THEME_REGISTRY[themeId] : undefined;
  if (candidate && candidate.implemented) {
    return candidate;
  }
  return THEME_REGISTRY.snowglobe;
}

export function getDprCapForQuality(quality: VisualQuality): number {
  if (quality === 'high') return 1.75;
  if (quality === 'medium') return 1.4;
  return 1.0;
}
