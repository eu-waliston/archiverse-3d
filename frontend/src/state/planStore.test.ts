import { emptyPlan, moveNode, rectangleWalls } from '@archiverse/geometry';
import { describe, expect, it } from 'vitest';
import { Action, PlanState, activeFloor, initialState, reducer } from './planStore';

const run = (s: PlanState, ...as: Action[]) => as.reduce(reducer, s);
const withRoom = () => run(initialState(), { type: 'room', w: 4, d: 3 });

describe('reducer do plano', () => {
  it('gerar cômodo adiciona 4 paredes ao pavimento ativo e marca como sujo', () => {
    const s = withRoom();
    expect(activeFloor(s).walls).toHaveLength(4);
    expect(s.dirty).toBe(true);
    expect(s.past).toHaveLength(1);
  });
  it('segundo cômodo não se sobrepõe ao primeiro', () => {
    const s = run(withRoom(), { type: 'room', w: 2, d: 2 });
    const xs = activeFloor(s).walls.slice(4).flatMap((w) => [w.a[0], w.b[0]]);
    expect(Math.min(...xs)).toBeGreaterThan(4);
  });
  it('desfazer volta ao estado anterior', () => {
    const s = run(withRoom(), { type: 'undo' });
    expect(activeFloor(s).walls).toHaveLength(0);
    expect(run(s, { type: 'undo' })).toEqual(s); // nada a desfazer
  });
  it('um arraste inteiro vira UM passo de histórico', () => {
    let s = withRoom();
    const corner = activeFloor(s).walls[0].a;
    const before = s.past.length;
    for (let i = 1; i <= 20; i++) s = reducer(s, { type: 'drag', fn: (f) => moveNode(f, corner, [i * 0.1, i * 0.1]) });
    expect(s.past).toHaveLength(before); // transitório: histórico intocado
    s = reducer(s, { type: 'endDrag' });
    expect(s.past).toHaveLength(before + 1);
    expect(activeFloor(s).walls[0].a).toEqual([2, 2]); // posição final, sem acúmulo de erro
    expect(activeFloor(run(s, { type: 'undo' })).walls[0].a).toEqual(corner);
  });
  it('arraste sem movimento não suja o histórico; cancelar restaura', () => {
    let s = withRoom();
    const past = s.past.length;
    s = run(s, { type: 'endDrag' });
    expect(s.past).toHaveLength(past);
    const w0 = activeFloor(s).walls[0].a;
    s = run(s, { type: 'drag', fn: (f) => moveNode(f, w0, [9, 9]) }, { type: 'cancelDrag' });
    expect(activeFloor(s).walls[0].a).toEqual(w0);
    expect(s.base).toBeNull();
  });
  it('desfazer é ignorado no meio de um arraste', () => {
    let s = withRoom();
    s = run(s, { type: 'drag', fn: (f) => f });
    expect(run(s, { type: 'undo' })).toBe(s);
  });
  it('pavimentos: adicionar seleciona o novo; remover o último é bloqueado', () => {
    let s = run(withRoom(), { type: 'addFloor' });
    expect(s.plan.floors).toHaveLength(2);
    expect(s.floorId).toBe(s.plan.floors[1].id);
    expect(activeFloor(s).walls).toHaveLength(0); // edição no pavimento novo não toca o térreo
    s = run(s, { type: 'room', w: 3, d: 3 });
    expect(s.plan.floors[0].walls).toHaveLength(4);
    expect(s.plan.floors[1].walls).toHaveLength(4);
    s = run(s, { type: 'removeFloor', id: s.plan.floors[1].id });
    expect(s.floorId).toBe(s.plan.floors[0].id);
    expect(run(s, { type: 'removeFloor', id: s.plan.floors[0].id })).toBe(s);
  });
  it('desfazer a remoção de pavimento restaura o plano', () => {
    let s = run(withRoom(), { type: 'addFloor' });
    s = run(s, { type: 'removeFloor', id: s.floorId }, { type: 'undo' });
    expect(s.plan.floors).toHaveLength(2);
  });
  it('saved: limpa o sujo só se nada mudou durante o salvamento', () => {
    let s = withRoom();
    const sent = s.plan;
    expect(run(s, { type: 'saved', plan: sent, revision: 5 })).toMatchObject({ dirty: false, revision: 5 });
    s = run(s, { type: 'room', w: 2, d: 2 }); // editou enquanto salvava
    expect(run(s, { type: 'saved', plan: sent, revision: 5 }).dirty).toBe(true);
  });
  it('rebase (sobrescrever após conflito) adota a revisão do servidor e mantém as edições', () => {
    const s = run(withRoom(), { type: 'saved', plan: withRoom().plan, revision: 1 }, { type: 'rebase', revision: 9 });
    expect(s).toMatchObject({ revision: 9, dirty: true });
    expect(activeFloor(s).walls).toHaveLength(4);
  });
  it('load reinicia histórico e guarda a revisão do servidor', () => {
    const s = run(withRoom(), { type: 'load', plan: emptyPlan(), revision: 7 });
    expect(s).toMatchObject({ past: [], dirty: false, revision: 7 });
  });
  it('limpar remove paredes, aberturas e móveis só do pavimento ativo', () => {
    let s = withRoom();
    s = run(s, { type: 'floor', fn: (f) => ({ ...f, objects: [{ id: 'o', kind: 'bed', x: 1, y: 1, rotation: 0, w: 1, d: 2, h: 0.5 }] }) }, { type: 'clear' });
    expect(activeFloor(s)).toMatchObject({ walls: [], openings: [], objects: [] });
  });
  it('rectangleWalls é consumido corretamente (sanidade do pacote compartilhado)', () => {
    expect(rectangleWalls(0, 0, 2, 2)).toHaveLength(4);
  });
});
