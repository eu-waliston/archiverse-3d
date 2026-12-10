import type { Analysis, Vec2 } from '@archiverse/geometry';
import { OrbitControls } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { useMemo } from 'react';
import * as THREE from 'three';

/** Plano (x,y) → mundo (x, altura, y): forma em (x,-y) e rotação -90° em X. */
const shape = (pts: readonly Vec2[]) => new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], -p[1])));

function House({ analysis, ceiling }: { analysis: Analysis; ceiling: boolean }) {
  const walls = useMemo(
    () => analysis.solids.flatMap((s, i) => s.pieces.map((p, j) => ({
      key: `${i}-${j}`, y0: p.y0,
      geo: new THREE.ExtrudeGeometry(shape(p.polygon), { depth: p.y1 - p.y0, bevelEnabled: false }),
    }))),
    [analysis],
  );
  const floors = useMemo(() => analysis.rooms.map((r) => ({ id: r.id, geo: new THREE.ShapeGeometry(shape(r.interior)) })), [analysis]);
  const H = analysis.graph.edges[0]?.height ?? 2.8;
  return (
    <group>
      {walls.map((w) => (
        <mesh key={w.key} geometry={w.geo} rotation-x={-Math.PI / 2} position-y={w.y0} castShadow receiveShadow>
          <meshStandardMaterial color="#f1ece4" roughness={0.9} />
        </mesh>
      ))}
      {floors.map((f) => (
        <mesh key={f.id} geometry={f.geo} rotation-x={-Math.PI / 2} position-y={0.01} receiveShadow>
          <meshStandardMaterial color="#c9a77c" side={THREE.DoubleSide} />
        </mesh>
      ))}
      {ceiling && floors.map((f) => (
        <mesh key={`c${f.id}`} geometry={f.geo} rotation-x={-Math.PI / 2} position-y={H}>
          <meshStandardMaterial color="#8a98a8" side={THREE.DoubleSide} transparent opacity={0.9} />
        </mesh>
      ))}
    </group>
  );
}

export function Viewer3D({ analysis, ceiling }: { analysis: Analysis; ceiling: boolean }) {
  const target = useMemo<[number, number, number]>(() => {
    const n = analysis.graph.nodes;
    if (!n.length) return [3, 1, 3];
    return [n.reduce((s, p) => s + p[0], 0) / n.length, 1, n.reduce((s, p) => s + p[1], 0) / n.length];
  }, [analysis]);
  return (
    <Canvas shadows camera={{ position: [10, 9, 12], fov: 50 }} aria-label="Visualizador 3D">
      <color attach="background" args={['#dfe6ee']} />
      <hemisphereLight args={['#ffffff', '#8899aa', 0.8]} />
      <directionalLight position={[8, 14, 6]} intensity={0.9} castShadow shadow-mapSize={[1024, 1024]} />
      <mesh rotation-x={-Math.PI / 2} position-y={-0.01} receiveShadow><planeGeometry args={[80, 80]} /><meshStandardMaterial color="#b9c3cd" /></mesh>
      <gridHelper args={[80, 80, '#7d8a98', '#9aa6b2']} />
      <House analysis={analysis} ceiling={ceiling} />
      <OrbitControls target={target} maxPolarAngle={Math.PI / 2.05} />
    </Canvas>
  );
}
