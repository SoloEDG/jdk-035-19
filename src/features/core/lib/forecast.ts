import { addCell, cellKey, directions, reverseDirection, sameCell, type Cell, type Direction } from "@/shared/grid";
import type { Level } from "@/shared/world";
import { isWalkable, terrainAt } from "@/features/map";
import { planSlide } from "../model/slide";

export interface DropForecast {
  readonly direction: Direction;
  /** 卸下后的落点（第一格）。 */
  readonly target: Cell;
  /** 卸下后直到首次停稳之间经过的格（含落点与停稳格）。 */
  readonly path: readonly Cell[];
  /** 不考虑守卫推动时的停稳格。 */
  readonly rest: Cell;
  /** 路径中当前处于守卫视野的格（滑过时会短暂可见）。 */
  readonly exposed: readonly Cell[];
  /** 守卫可能从侧面推动后形成的新落点。 */
  readonly alternatives: readonly { cell: Cell; guard: string }[];
}

/** 预演某个卸放方向：名义轨迹只按地形滑行，守卫推动作为可能分支标出。 */
export function forecastDrop(level: Level, player: Cell, direction: Direction,
  guards: readonly { id: string; cell: Cell }[], vision: ReadonlySet<string>): DropForecast | null {
  const target = addCell(player, directions[direction]);
  if (!isWalkable(level, target) || guards.some((guard) => sameCell(guard.cell, target))) return null;
  const sliding = terrainAt(level, target) === "metal";
  const plan = sliding ? planSlide(level, target, direction, { guards: new Map() }, 24) : null;
  const path = plan ? [target, ...plan.steps] : [target];
  const rest = plan?.rest ?? target;
  const exposed = path.filter((cell) => !sameCell(cell, rest) && vision.has(cellKey(cell)));
  const alternatives: { cell: Cell; guard: string }[] = [];
  if (plan) {
    const slidingCells = plan.steps.filter((cell) => terrainAt(level, cell) === "metal");
    for (const guard of guards) {
      for (const cell of slidingCells) {
        const dx = guard.cell.x - cell.x;
        const dy = guard.cell.y - cell.y;
        if (Math.abs(dx) + Math.abs(dy) !== 1) continue;
        const toward: Direction = dx === 1 ? "east" : dx === -1 ? "west" : dy === 1 ? "south" : "north";
        if (toward === direction || toward === reverseDirection[direction]) continue;
        const alt = planSlide(level, cell, reverseDirection[toward], { guards: new Map() }, 24);
        if (!sameCell(alt.rest, rest) && !alternatives.some((known) => sameCell(known.cell, alt.rest))) {
          alternatives.push({ cell: alt.rest, guard: guard.id });
        }
        break;
      }
    }
  }
  return { direction, target, path, rest, exposed, alternatives };
}
