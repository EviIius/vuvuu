import * as THREE from 'three';
import {
  DEMO_PROP_MEMORY_MAP,
  type DemoPropAnchorId,
} from '../demo/sampleMemories';

export type SceneAnchorId = DemoPropAnchorId | 'frontSnow';

export interface AnchorRegistry {
  /** World-tracked 3D Object3D anchors inside the rotating/rocking globe hierarchy. */
  objects: Partial<Record<SceneAnchorId, THREE.Object3D | null>>;
  /** Opaque occluder meshes (cabin walls, roof, trees, base) checked when testing prop visibility. */
  occluders: THREE.Object3D[];
}

export interface ProjectedViewportPoint {
  x: number;
  y: number;
  ndcX: number;
  ndcY: number;
  visible: boolean;
  distance: number;
}

export interface PropHitResult {
  anchorId: DemoPropAnchorId;
  memoryId: string;
  screenX: number;
  screenY: number;
}

const WORLD_POS = new THREE.Vector3();
const NDC_POS = new THREE.Vector3();
const CAM_DIR = new THREE.Vector3();
const RAYCASTER = new THREE.Raycaster();

/**
 * Projects a tracked 3D anchor into viewport CSS pixels using exact camera & viewport transforms,
 * testing frustum bounds and raycast occlusion against opaque village geometry (ignoring glass).
 */
export function projectSceneAnchor(
  registry: AnchorRegistry,
  anchorId: SceneAnchorId,
  camera: THREE.Camera,
  rect: DOMRect
): ProjectedViewportPoint | null {
  const obj = registry.objects[anchorId];
  if (!obj || rect.width <= 0 || rect.height <= 0) return null;

  obj.updateWorldMatrix(true, false);
  WORLD_POS.setFromMatrixPosition(obj.matrixWorld);

  NDC_POS.copy(WORLD_POS).project(camera);
  const inFrustum =
    NDC_POS.z >= -1 &&
    NDC_POS.z <= 1 &&
    Math.abs(NDC_POS.x) <= 0.98 &&
    Math.abs(NDC_POS.y) <= 0.98;

  const x = rect.left + ((NDC_POS.x + 1) * rect.width) / 2;
  const y = rect.top + ((1 - NDC_POS.y) * rect.height) / 2;
  const distToCam = camera.position.distanceTo(WORLD_POS);

  if (!inFrustum) {
    return {
      x,
      y,
      ndcX: NDC_POS.x,
      ndcY: NDC_POS.y,
      visible: false,
      distance: distToCam,
    };
  }

  // Occlusion test: shoot ray from camera toward anchor against opaque village occluders
  let occluded = false;
  if (registry.occluders.length > 0 && anchorId !== 'frontSnow') {
    CAM_DIR.copy(WORLD_POS).sub(camera.position).normalize();
    RAYCASTER.set(camera.position, CAM_DIR);
    RAYCASTER.far = Math.max(0.05, distToCam - 0.14);
    const hits = RAYCASTER.intersectObjects(registry.occluders, true);
    for (const hit of hits) {
      // Ignore hits belonging to the anchor's own subtree
      let cur: THREE.Object3D | null = hit.object;
      let isSelf = false;
      while (cur) {
        if (cur === obj || cur.userData?.propAnchorId === anchorId) {
          isSelf = true;
          break;
        }
        cur = cur.parent;
      }
      if (!isSelf && hit.distance < distToCam - 0.14) {
        occluded = true;
        break;
      }
    }
  }

  return {
    x,
    y,
    ndcX: NDC_POS.x,
    ndcY: NDC_POS.y,
    visible: !occluded,
    distance: distToCam,
  };
}

/**
 * Resolves the best visible demo prop hit at viewport coordinates (clientX, clientY),
 * enforcing at least a 44×44 CSS px target around each visible anchor and preferring
 * closer foreground anchors if targets overlap at narrow angles.
 */
export function pickVisibleDemoProp(
  registry: AnchorRegistry,
  camera: THREE.Camera,
  rect: DOMRect,
  clientX: number,
  clientY: number,
  eligibleMemoryIds: ReadonlySet<string>,
  hitRadiusPx = 26
): PropHitResult | null {
  const candidates: Array<PropHitResult & { depth: number; pixelDist: number }> = [];
  const propIds: DemoPropAnchorId[] = ['gift', 'window', 'lantern', 'ornament'];

  for (const anchorId of propIds) {
    const memoryId = DEMO_PROP_MEMORY_MAP[anchorId];
    if (!eligibleMemoryIds.has(memoryId)) continue;
    const proj = projectSceneAnchor(registry, anchorId, camera, rect);
    if (!proj || !proj.visible) continue;
    const dx = clientX - proj.x;
    const dy = clientY - proj.y;
    const pixelDist = Math.hypot(dx, dy);
    if (pixelDist <= hitRadiusPx) {
      candidates.push({
        anchorId,
        memoryId,
        screenX: proj.x,
        screenY: proj.y,
        depth: proj.distance,
        pixelDist,
      });
    }
  }

  if (candidates.length === 0) return null;
  // Prefer closer foreground target when projections collapse near each other; tie-break by center distance
  candidates.sort((a, b) => {
    if (Math.abs(a.depth - b.depth) > 0.35) {
      return a.depth - b.depth;
    }
    return a.pixelDist - b.pixelDist;
  });

  const best = candidates[0]!;
  return {
    anchorId: best.anchorId,
    memoryId: best.memoryId,
    screenX: best.screenX,
    screenY: best.screenY,
  };
}
