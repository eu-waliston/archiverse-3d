import { z } from 'zod';

const num = z.number().finite();
const vec = z.tuple([num, num]);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const WallSchema = z.object({
  id: z.string().min(1).max(64),
  a: vec,
  b: vec,
  thickness: num.min(0.05).max(1),
  height: num.min(1).max(10),
  color: hex.optional(),
});

/** Abertura posicionada pelo centro, medido em metros a partir do ponto `a` da parede. */
export const OpeningSchema = z.object({
  id: z.string().min(1).max(64),
  wallId: z.string().min(1).max(64),
  type: z.enum(['door', 'window']),
  offset: num.min(0),
  width: num.min(0.3).max(5),
  height: num.min(0.3).max(5),
  sill: num.min(0).max(5),
});

export const OBJECT_KINDS = ['bed', 'sofa', 'table', 'chair', 'wardrobe'] as const;
export const ObjectSchema = z.object({
  id: z.string().min(1).max(64),
  kind: z.enum(OBJECT_KINDS),
  x: num,
  y: num,
  /** Graus, sentido horário na tela. */
  rotation: num,
  w: num.min(0.1).max(6),
  d: num.min(0.1).max(6),
  h: num.min(0.1).max(3),
  color: hex.optional(),
});

export const FLOOR_MATERIALS = ['wood', 'tile', 'concrete'] as const;
export const FloorSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(40),
  elevation: num.min(-5).max(100),
  floorMaterial: z.enum(FLOOR_MATERIALS).default('wood'),
  walls: z.array(WallSchema).max(2000),
  openings: z.array(OpeningSchema).max(4000),
  objects: z.array(ObjectSchema).max(2000).default([]),
});

export const PlanSchema = z
  .object({
    schemaVersion: z.literal(2),
    unit: z.literal('m'),
    floors: z.array(FloorSchema).min(1).max(10),
  })
  .superRefine((p, ctx) => {
    const ids = new Set<string>();
    p.floors.forEach((f, i) => {
      if (ids.has(f.id)) ctx.addIssue({ code: 'custom', path: ['floors', i, 'id'], message: 'Id de pavimento repetido' });
      ids.add(f.id);
    });
  });

export type Wall = z.infer<typeof WallSchema>;
export type Opening = z.infer<typeof OpeningSchema>;
export type PlanObject = z.infer<typeof ObjectSchema>;
export type Floor = z.infer<typeof FloorSchema>;
export type Plan = z.infer<typeof PlanSchema>;
/** Entrada geométrica do motor para um único pavimento. */
export type FloorPlan = Pick<Floor, 'walls' | 'openings'>;

export const emptyFloor = (id = 'floor_1', name = 'Térreo', elevation = 0): Floor => ({
  id, name, elevation, floorMaterial: 'wood', walls: [], openings: [], objects: [],
});
export const emptyPlan = (): Plan => ({ schemaVersion: 2, unit: 'm', floors: [emptyFloor()] });
