import { Analysis, DEFAULT_WALL_COLOR, FLOOR_COLORS, FURNITURE, Floor, Vec2 } from '@archiverse/geometry';
import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { MutableRefObject, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface FloorView { floor: Floor; analysis: Analysis }

/** Plano (x,y) → mundo (x, altura, y): forma em (x,-y); depois `rotateX(-90°)`. */
const shape = (pts: readonly Vec2[]) => new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], -p[1])));
const merge = (list: THREE.BufferGeometry[]) => {
  if (!list.length) return null;
  const m = mergeGeometries(list, false);
  list.forEach((g) => g.dispose()); // as peças individuais não são mais necessárias depois da fusão
  return m;
};

interface Built { walls: { color: string; geo: THREE.BufferGeometry }[]; floor: THREE.BufferGeometry | null; ceiling: THREE.BufferGeometry | null; height: number }

/** Uma malha por cor de parede (em vez de uma por peça) e uma malha de piso por pavimento. */
function build({ floor, analysis }: FloorView): Built {
  const colorOf = new Map(floor.walls.map((w) => [w.id, w.color ?? DEFAULT_WALL_COLOR]));
  const byColor = new Map<string, THREE.BufferGeometry[]>();
  for (const s of analysis.solids) {
    const color = colorOf.get(s.wallId) ?? DEFAULT_WALL_COLOR;
    for (const p of s.pieces) {
      const g = new THREE.ExtrudeGeometry(shape(p.polygon), { depth: p.y1 - p.y0, bevelEnabled: false });
      g.rotateX(-Math.PI / 2); g.translate(0, p.y0, 0);
      byColor.set(color, [...(byColor.get(color) ?? []), g]);
    }
  }
  const walls = [...byColor].flatMap(([color, list]) => { const geo = merge(list); return geo ? [{ color, geo }] : []; });
  const height = Math.max(2.8, ...floor.walls.map((w) => w.height));
  const slab = (y: number) => merge(analysis.rooms.map((r) => {
    const sh = shape(r.interior);
    r.holes.forEach((h) => sh.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p[0], -p[1])))));
    const g = new THREE.ShapeGeometry(sh);
    g.rotateX(-Math.PI / 2); g.translate(0, y, 0);
    return g;
  }));
  return { walls, floor: slab(0.01), ceiling: slab(height), height };
}

const BOX = new THREE.BoxGeometry(1, 1, 1);

function FloorMesh({ view, ceiling }: { view: FloorView; ceiling: boolean }) {
  const built = useMemo(() => build(view), [view]);
  // Libera memória de GPU quando a geometria é substituída ou o componente sai de cena.
  useEffect(() => () => {
    built.walls.forEach((w) => w.geo.dispose()); built.floor?.dispose(); built.ceiling?.dispose();
  }, [built]);
  const { floor } = view;
  return (
    <group position-y={floor.elevation}>
      {built.walls.map((w) => <mesh key={w.color} geometry={w.geo} castShadow receiveShadow><meshStandardMaterial color={w.color} roughness={0.9} /></mesh>)}
      {built.floor && <mesh geometry={built.floor} receiveShadow><meshStandardMaterial color={FLOOR_COLORS[floor.floorMaterial].color} side={THREE.DoubleSide} /></mesh>}
      {ceiling && built.ceiling && <mesh geometry={built.ceiling}><meshStandardMaterial color="#8a98a8" side={THREE.DoubleSide} transparent opacity={0.9} /></mesh>}
      {floor.objects.map((o) => (
        <mesh key={o.id} geometry={BOX} position={[o.x, o.h / 2 + 0.01, o.y]} rotation-y={(-o.rotation * Math.PI) / 180} scale={[o.w, o.h, o.d]} castShadow receiveShadow>
          <meshStandardMaterial color={o.color ?? FURNITURE[o.kind].color} roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
}

/** Expõe uma função de captura PNG: renderiza um quadro e lê o canvas na mesma chamada. */
function Capture({ captureRef }: { captureRef: MutableRefObject<(() => string) | null> }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    captureRef.current = () => { gl.render(scene, camera); return gl.domElement.toDataURL('image/png'); };
    return () => { captureRef.current = null; };
  }, [gl, scene, camera, captureRef]);
  return null;
}

export function Viewer3D({ views, ceiling, captureRef }: { views: FloorView[]; ceiling: boolean; captureRef: MutableRefObject<(() => string) | null> }) {
  const target = useMemo<[number, number, number]>(() => {
    const pts = views.flatMap((v) => v.analysis.graph.nodes);
    if (!pts.length) return [3, 1, 3];
    return [pts.reduce((s, p) => s + p[0], 0) / pts.length, 1, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  }, [views]);
  const top = views[views.length - 1]?.floor.id;
  return (
    <Canvas shadows camera={{ position: [10, 9, 12], fov: 50 }} aria-label="Visualizador 3D">
      <color attach="background" args={['#dfe6ee']} />
      <hemisphereLight args={['#ffffff', '#8899aa', 0.8]} />
      <directionalLight position={[8, 14, 6]} intensity={0.9} castShadow shadow-mapSize={[1024, 1024]} />
      <mesh rotation-x={-Math.PI / 2} position-y={-0.01} receiveShadow><planeGeometry args={[80, 80]} /><meshStandardMaterial color="#b9c3cd" /></mesh>
      <gridHelper args={[80, 80, '#7d8a98', '#9aa6b2']} />
      {views.map((v) => <FloorMesh key={v.floor.id} view={v} ceiling={ceiling && v.floor.id === top} />)}
      <OrbitControls target={target} maxPolarAngle={Math.PI / 2.05} />
      <Capture captureRef={captureRef} />
    </Canvas>
  );
}
