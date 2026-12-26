import type { Vec3 } from '../sim/types';
import type { RoadNode } from './cityGenerator';

export function findNearestRoadNode(nodes: RoadNode[], pos: Vec3): number {
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const d = (n.x - pos.x) ** 2 + (n.z - pos.z) ** 2;
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function findRoadPath(nodes: RoadNode[], from: Vec3, to: Vec3): Vec3[] {
  if (nodes.length === 0) return [{ x: to.x, y: to.y, z: to.z }];

  const startIdx = findNearestRoadNode(nodes, from);
  const goalIdx = findNearestRoadNode(nodes, to);
  const nodeAt = (idx: number): RoadNode | undefined => nodes[idx];

  const open: number[] = [startIdx];
  const closed = new Set<number>();
  const gScore = new Map<number, number>();
  const fScore = new Map<number, number>();
  const cameFrom = new Map<number, number>();

  const heuristic = (idx: number): number => {
    const n = nodeAt(idx);
    if (!n) return Infinity;
    return Math.hypot(n.x - to.x, n.z - to.z);
  };

  gScore.set(startIdx, 0);
  fScore.set(startIdx, heuristic(startIdx));

  while (open.length > 0) {
    let bestPos = 0;
    for (let i = 1; i < open.length; i++) {
      if ((fScore.get(open[i]) ?? Infinity) < (fScore.get(open[bestPos]) ?? Infinity)) {
        bestPos = i;
      }
    }
    const current = open.splice(bestPos, 1)[0];
    if (current === goalIdx) break;
    if (closed.has(current)) continue;
    closed.add(current);

    const curNode = nodeAt(current);
    if (!curNode) continue;
    for (const nb of curNode.neighbors) {
      if (closed.has(nb)) continue;
      const nbNode = nodeAt(nb);
      if (!nbNode) continue;
      const tentative =
        (gScore.get(current) ?? Infinity) + Math.hypot(nbNode.x - curNode.x, nbNode.z - curNode.z);
      if (tentative < (gScore.get(nb) ?? Infinity)) {
        cameFrom.set(nb, current);
        gScore.set(nb, tentative);
        fScore.set(nb, tentative + heuristic(nb));
        if (!open.includes(nb)) open.push(nb);
      }
    }
  }

  const path: Vec3[] = [];
  const guard = new Set<number>();
  let cur: number | undefined = goalIdx;
  while (cur !== undefined && !guard.has(cur)) {
    guard.add(cur);
    const n = nodeAt(cur);
    if (n) path.push({ x: n.x, y: 0, z: n.z });
    if (cur === startIdx) break;
    cur = cameFrom.get(cur);
  }
  path.reverse();
  path.push({ x: to.x, y: to.y, z: to.z });
  return path;
}
