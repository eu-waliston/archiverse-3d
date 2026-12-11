import type { Floor, PlanObject } from './schema';

export const FURNITURE: Record<PlanObject['kind'], { label: string; w: number; d: number; h: number; color: string }> = {
  bed: { label: 'Cama', w: 1.4, d: 1.9, h: 0.5, color: '#8da9c4' },
  sofa: { label: 'Sofá', w: 2.0, d: 0.9, h: 0.8, color: '#a3836b' },
  table: { label: 'Mesa', w: 1.2, d: 0.8, h: 0.75, color: '#b08d57' },
  chair: { label: 'Cadeira', w: 0.45, d: 0.45, h: 0.9, color: '#7a6a5d' },
  wardrobe: { label: 'Guarda-roupa', w: 1.8, d: 0.6, h: 2.1, color: '#c9b79c' },
};

export const FLOOR_COLORS: Record<Floor['floorMaterial'], { label: string; color: string }> = {
  wood: { label: 'Madeira', color: '#c9a77c' },
  tile: { label: 'Cerâmica', color: '#d9d4cc' },
  concrete: { label: 'Concreto', color: '#9aa0a6' },
};

export const WALL_COLORS = ['#f1ece4', '#e8d9c5', '#cfe0e8', '#d8e4d0', '#e9c9c0', '#b9c7d6'];
export const DEFAULT_WALL_COLOR = WALL_COLORS[0];
