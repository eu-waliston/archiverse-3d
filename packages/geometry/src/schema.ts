import { z } from 'zod';

const num = z.number().finite();
const vec = z.tuple([num, num]);

/** Parede: segmento no eixo central, em metros. */
export const WallSchema = z.object({
  id: z.string().min(1).max(64),
  a: vec,
  b: vec,
  thickness: num.min(0.05).max(1),
  height: num.min(1).max(10),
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

export const FloorPlanSchema = z.object({
  schemaVersion: z.literal(1),
  unit: z.literal('m'),
  walls: z.array(WallSchema).max(2000),
  openings: z.array(OpeningSchema).max(4000),
});

export type Wall = z.infer<typeof WallSchema>;
export type Opening = z.infer<typeof OpeningSchema>;
export type FloorPlan = z.infer<typeof FloorPlanSchema>;

export const emptyPlan = (): FloorPlan => ({ schemaVersion: 1, unit: 'm', walls: [], openings: [] });
