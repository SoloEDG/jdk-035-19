import { addCell, cellKey, directions, sameCell, type Cell, type Direction } from "@/shared/grid";
import type { Level } from "@/shared/world";
import { isWalkable, neighbors, terrainAt } from "@/features/map";
import { planSlide } from "../model/slide";

export interface DropPlan {
  readonly direction: Direction;
  /** 按当前守卫位置推演，核心首次停稳的格。 */
  readonly rest: Cell;
  /** 玩家应前往取回核心的格（核心所在格或相邻格）。 */
  readonly retrieveAt: Cell | null;
  /** 玩家走到取回点所需回合；-1 表示不可达。 */
  readonly toCore: number;
  /** 从取回点到撤离格所需回合；-1 表示不可达。 */
  readonly toExit: number;
  /** 该方向能否在局部回合预算内取回核心并抵达撤离格。 */
  readonly feasible: boolean;
}

/** 局部操作的回合预算：卸放 + 取回 + 撤离的总步数上限。 */
const budget = 30;

function shortest(level: Level, from: Cell, targets: readonly Cell[], blocked: ReadonlySet<string>) {
  if (targets.some((target) => sameCell(target, from))) return { cell: from, distance: 0 };
  const seen = new Set([cellKey(from)]);
  const queue: { cell: Cell; distance: number }[] = [{ cell: from, distance: 0 }];
  for (let i = 0; i < queue.length; i++) {
    const { cell, distance } = queue[i];
    for (const next of neighbors(level, cell)) {
      const key = cellKey(next);
      if (seen.has(key) || blocked.has(key)) continue;
      if (targets.some((target) => sameCell(target, next))) return { cell: next, distance: distance + 1 };
      seen.add(key);
      queue.push({ cell: next, distance: distance + 1 });
    }
  }
  return null;
}

/**
 * 评估每个可卸放方向（通常只有两种），找出能让玩家取回核心
 * 并抵达撤离格的局部操作。守卫按当前位置近似推演，属于局部规划。
 */
export function planDrops(level: Level, player: Cell,
  guards: readonly { id: string; cell: Cell }[], exit: Cell): DropPlan[] {
  const guardPosts = new Map(guards.map((guard) => [cellKey(guard.cell), guard.id]));
  const blocked = new Set(guardPosts.keys());
  const options: DropPlan[] = [];
  for (const direction of Object.keys(directions) as Direction[]) {
    const target = addCell(player, directions[direction]);
    if (!isWalkable(level, target) || blocked.has(cellKey(target))) continue;
    const rest = terrainAt(level, target) === "metal"
      ? planSlide(level, target, direction, { guards: guardPosts }, 24).rest
      : target;
    const retrieval = [rest, ...neighbors(level, rest)];
    const toCore = shortest(level, player, retrieval, blocked);
    const toExit = toCore ? shortest(level, toCore.cell, [exit], blocked) : null;
    const feasible = !!toCore && !!toExit && toCore.distance + toExit.distance <= budget;
    options.push({
      direction, rest, retrieveAt: toCore?.cell ?? null,
      toCore: toCore?.distance ?? -1, toExit: toExit?.distance ?? -1, feasible
    });
  }
  return options;
}
