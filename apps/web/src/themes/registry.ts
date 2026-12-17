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
    snowShade: string;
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
    /** Idle interior snow count inside glass dome (Section 7 budgets). */
    interiorCount: Record<VisualQuality, number>;
    /** Extra burst pool lifted from near ground during Shake (Section 8 budgets). */
    shakeBurstCount: Record<VisualQuality, number>;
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
    propRevealMs: number;
  };
  audioScaleHz: number[];
}

const WARM_DAYLIGHT_BASE: Omit<
  ThemeConfig,
  'id' | 'name' | 'editionLabel' | 'implemented'
> = {
  palette: {
    background: '#F6EFE2',
    backgroundInner: '#FAF6EE',
    pine: '#1F4639',
    pineLight: '#2E5B4B',
    pineRear: '#38584F',
    burgundy: '#822F37',
    amber: '#FFC77D',
    brass: '#9D7B46',
    wood: '#563222',
    woodDark: '#361E14',
    snow: '#F7F3EA',
    snowShade: '#B8C8C3',
    ivory: '#FAF6EE',
    slateBlue: '#6D8582',
  },
  lighting: {
    // Warm winter morning daylight through high upper-left window + cool sage room fill + warm hearth accents
    ambientIntensity: 0.68,
    keyColor: '#FFF4E2',
    keyIntensity: 1.55,
    fillColor: '#B8C8C3',
    fillIntensity: 0.64,
    hearthColor: '#FFC77D',
    hearthIntensity: 2.1,
  },
  particles: {
    interiorCount: { low: 12, medium: 22, high: 32 },
    shakeBurstCount: { low: 20, medium: 46, high: 78 },
    flakeColor: '#FFFDF8',
    calmDriftSpeed: 0.16,
    shakeBurstSpeed: 2.35,
    settleSeconds: 2.4,
  },
  base: {
    material: 'walnut',
    plaqueColor: '#9A7843',
  },
  tokenStyle: {
    frameColor: '#FAF6EE',
    backColor: '#EFE7D8',
    ornamentColors: ['#822F37', '#183B32', '#9A7843'],
    maxResidentTextures: { low: 1, medium: 1, high: 1 },
  },
  transitions: {
    galleryMs: 200,
    shareMs: 200,
    archiveMs: 200,
    arrivalMs: 750,
    shuffleMs: 1240,
    propRevealMs: 440,
  },
  audioScaleHz: [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5],
};

export const THEME_REGISTRY: Record<ThemeId, ThemeConfig> = {
  snowglobe: {
    ...WARM_DAYLIGHT_BASE,
    id: 'snowglobe',
    name: 'Snowglobe Shuffle',
    editionLabel: 'Snowglobe Shuffle',
    implemented: true,
  },
  'ornament-tree': {
    ...WARM_DAYLIGHT_BASE,
    id: 'ornament-tree',
    name: 'Heirloom Tree',
    editionLabel: 'Future Edition',
    implemented: false,
  },
  wreath: {
    ...WARM_DAYLIGHT_BASE,
    id: 'wreath',
    name: 'Evergreen Wreath',
    editionLabel: 'Future Edition',
    implemented: false,
  },
  'gift-box': {
    ...WARM_DAYLIGHT_BASE,
    id: 'gift-box',
    name: 'Keepsake Parcel',
    editionLabel: 'Future Edition',
    implemented: false,
  },
  'winter-village': {
    ...WARM_DAYLIGHT_BASE,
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
