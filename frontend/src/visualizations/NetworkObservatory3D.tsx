import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { MovementAnalysisResponse, Scenario } from '../types/api';

interface Props {
  scenario: Scenario;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
  utilizationPct?: Record<string, number>;
  movement?: MovementAnalysisResponse | null;
  highlightedPath?: string[];
  height?: number;
}

const ROLE_COLORS: Record<string, number> = {
  datacenter: 0xd6e34a, // Quantum Lime
  hybrid: 0x8152a3,     // Electric Purple
  storage: 0xa47bc4,    // Soft Orchid
  compute: 0xf2b544,    // Signal Amber
};

/**
 * Interactive Three.js 3D Distributed Network Observatory.
 * Renders real node positions, live capacity utilization rings, active/disabled
 * edges, shortest-path route highlighting, and animated data packets along
 * active transfer legs (automatically respecting prefers-reduced-motion).
 */
export const NetworkObservatory3D: React.FC<Props> = ({
  scenario,
  selectedNodeId,
  onSelectNode,
  utilizationPct = {},
  movement,
  highlightedPath = [],
  height = 420,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const onSelectRef = useRef(onSelectNode);
  onSelectRef.current = onSelectNode;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 640;
    const h = height;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x130c1a);
    scene.fog = new THREE.FogExp2(0x130c1a, 0.032);

    const camera = new THREE.PerspectiveCamera(44, width / h, 0.1, 120);
    camera.position.set(0, 6.4, 13.5);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 5;
    controls.maxDistance = 26;

    // Subtle scientific grid floor
    const grid = new THREE.GridHelper(22, 22, 0x493553, 0x281c34);
    grid.position.y = -3.4;
    scene.add(grid);

    // Lighting
    const ambient = new THREE.AmbientLight(0xd9c9e8, 0.75);
    scene.add(ambient);
    const keyLight = new THREE.PointLight(0xd6e34a, 1.3, 40);
    keyLight.position.set(6, 9, 8);
    scene.add(keyLight);
    const rimLight = new THREE.PointLight(0x8152a3, 1.5, 40);
    rimLight.position.set(-8, 4, -6);
    scene.add(rimLight);

    const nodePositions: Record<string, THREE.Vector3> = {};
    const clickableMeshes: THREE.Object3D[] = [];

    // Highlighted edge lookup
    const pathEdges = new Set<string>();
    for (let i = 0; i < highlightedPath.length - 1; i++) {
      const a = highlightedPath[i];
      const b = highlightedPath[i + 1];
      pathEdges.add(`${a}|${b}`);
      pathEdges.add(`${b}|${a}`);
    }

    // Build nodes
    for (const node of scenario.nodes) {
      const pos = new THREE.Vector3(node.position.x, node.position.y, node.position.z);
      nodePositions[node.id] = pos;

      const isSelected = node.id === selectedNodeId;
      const baseColor = node.online ? ROLE_COLORS[node.role] ?? 0x8152a3 : 0x5c3c45;
      const util = utilizationPct[node.id] ?? 0;

      let geom: THREE.BufferGeometry;
      if (node.role === 'datacenter') {
        geom = new THREE.OctahedronGeometry(0.62, 0);
      } else if (node.role === 'compute') {
        geom = new THREE.BoxGeometry(0.76, 0.76, 0.76);
      } else if (node.role === 'storage') {
        geom = new THREE.CylinderGeometry(0.45, 0.45, 0.78, 8);
      } else {
        geom = new THREE.IcosahedronGeometry(0.54, 0);
      }

      const mat = new THREE.MeshStandardMaterial({
        color: baseColor,
        emissive: isSelected ? 0xd6e34a : node.online ? baseColor : 0x2a1419,
        emissiveIntensity: isSelected ? 0.55 : node.online ? 0.22 : 0.08,
        roughness: 0.35,
        metalness: 0.55,
      });

      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.copy(pos);
      mesh.userData = { nodeId: node.id };
      scene.add(mesh);
      clickableMeshes.push(mesh);

      // Selection ring
      if (isSelected) {
        const ringGeo = new THREE.RingGeometry(0.82, 0.96, 32);
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xd6e34a,
          side: THREE.DoubleSide,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.copy(pos);
        ring.rotation.x = Math.PI / 2;
        scene.add(ring);
      }

      // Utilization halo ring on storage-capable nodes
      if (node.storage_capacity_tb > 0 && node.online) {
        const arcRatio = Math.max(0.06, Math.min(1, util / 100));
        const uColor = util > 95 ? 0xe06c75 : util > 75 ? 0xf2b544 : 0xd6e34a;
        const arcGeo = new THREE.TorusGeometry(0.72, 0.045, 8, 28, Math.PI * 2 * arcRatio);
        const arcMat = new THREE.MeshBasicMaterial({ color: uColor });
        const arc = new THREE.Mesh(arcGeo, arcMat);
        arc.position.copy(pos);
        arc.rotation.x = -Math.PI / 2;
        scene.add(arc);
      }

      // Crisp Canvas sprite label
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = 'rgba(23, 15, 32, 0.88)';
        ctx.fillRect(10, 12, 236, 40);
        ctx.strokeStyle = isSelected ? '#D6E34A' : node.online ? '#8152A3' : '#E06C75';
        ctx.lineWidth = 2;
        ctx.strokeRect(10, 12, 236, 40);
        ctx.font = 'bold 20px "IBM Plex Mono", monospace';
        ctx.fillStyle = node.online ? '#F3EDF7' : '#F29BA2';
        ctx.textAlign = 'center';
        ctx.fillText(node.id, 128, 39);
      }
      const tex = new THREE.CanvasTexture(canvas);
      const spriteMat = new THREE.SpriteMaterial({ map: tex, transparent: true });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.position.set(pos.x, pos.y + 1.02, pos.z);
      sprite.scale.set(2.4, 0.6, 1);
      scene.add(sprite);
    }

    // Build links
    for (const link of scenario.links) {
      const a = nodePositions[link.source];
      const b = nodePositions[link.target];
      if (!a || !b) continue;
      const srcOnline = scenario.nodes.find((n) => n.id === link.source)?.online ?? false;
      const dstOnline = scenario.nodes.find((n) => n.id === link.target)?.online ?? false;
      const active = link.active && srcOnline && dstOnline;
      const isHighlighted = pathEdges.has(`${link.source}|${link.target}`);
      const isCongested = movement?.congested_links?.includes(link.id) ?? false;

      const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
      const mat = new THREE.LineBasicMaterial({
        color: !active
          ? 0x3b2832
          : isHighlighted
          ? 0xd6e34a
          : isCongested
          ? 0xf2b544
          : 0x6f4a8f,
        transparent: true,
        opacity: !active ? 0.35 : isHighlighted ? 1.0 : 0.72,
      });
      scene.add(new THREE.Line(geo, mat));
    }

    // Animated data packets along active movement transfer paths
    const packetEntries: {
      mesh: THREE.Mesh;
      points: THREE.Vector3[];
      t: number;
      speed: number;
    }[] = [];

    const activeTransfers = movement?.transfers ?? [];
    for (let idx = 0; idx < Math.min(activeTransfers.length, 16); idx++) {
      const leg = activeTransfers[idx];
      const pts = leg.path.map((nid) => nodePositions[nid]).filter(Boolean);
      if (pts.length < 2) continue;
      const pGeo = new THREE.SphereGeometry(0.14, 10, 10);
      const pMat = new THREE.MeshBasicMaterial({
        color: idx % 2 === 0 ? 0xd6e34a : 0xf2b544,
      });
      const pMesh = new THREE.Mesh(pGeo, pMat);
      pMesh.position.copy(pts[0]);
      scene.add(pMesh);
      packetEntries.push({
        mesh: pMesh,
        points: pts,
        t: (idx * 0.23) % 1,
        speed: 0.0045 + (idx % 3) * 0.0014,
      });
    }

    // Click raycasting
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onPointerDown = (ev: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0) {
        const nid = hits[0].object.userData?.nodeId;
        if (typeof nid === 'string') {
          onSelectRef.current(nid);
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);

    const onResize = () => {
      if (!container) return;
      const nw = container.clientWidth || 640;
      camera.aspect = nw / h;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, h);
    };
    window.addEventListener('resize', onResize);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();

      if (!prefersReduced) {
        for (const pe of packetEntries) {
          pe.t = (pe.t + pe.speed) % 1;
          const totalSegs = pe.points.length - 1;
          const scaled = pe.t * totalSegs;
          const segIdx = Math.min(Math.floor(scaled), totalSegs - 1);
          const localT = scaled - segIdx;
          pe.mesh.position.lerpVectors(pe.points[segIdx], pe.points[segIdx + 1], localT);
        }
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      controls.dispose();
      renderer.dispose();
    };
  }, [scenario, selectedNodeId, utilizationPct, movement, highlightedPath, height]);

  return (
    <div style={{ position: 'relative', border: '1px solid var(--border)', borderRadius: 3, overflow: 'hidden' }}>
      <div ref={mountRef} style={{ width: '100%', height }} />
      <div
        className="mono"
        style={{
          position: 'absolute',
          bottom: 8,
          left: 10,
          display: 'flex',
          gap: 12,
          fontSize: 10,
          background: 'rgba(23, 15, 32, 0.82)',
          border: '1px solid var(--border)',
          padding: '4px 9px',
          borderRadius: 2,
          color: 'var(--text-secondary)',
        }}
      >
        <span style={{ color: '#D6E34A' }}>◆ DC</span>
        <span style={{ color: '#C29BE0' }}>⬢ Hybrid</span>
        <span style={{ color: '#A47BC4' }}>● Storage</span>
        <span style={{ color: '#F2B544' }}>■ Compute</span>
        <span>· Drag to orbit · Click node</span>
      </div>
    </div>
  );
};
