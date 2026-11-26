import { addCell, cellKey, directions, reverseDirection, sameCell, type Cell, type Direction } from "@/shared/grid";
import type { Footstep, Level } from "@/shared/world";
import { terrainAt, terrainRules } from "@/features/map";

/** 滑块每回合最多越过的格数（与疾跑同为两格，子步对齐）。 */
export const slideSpeed = 2;
/** 金属面上滑行的噪音音量。 */
export const slideVolume = 4;

export interface SlideObstacles {
  /** 守卫所在格（cellKey → 守卫 id）：正面挡停滑块，侧面把它推向别处。 */
  readonly guards: ReadonlyMap<string, string>;
  /** 玩家在每个子步（1 起）所在的格：只有实际重叠才把滑块挡停。 */
  readonly playerAt?: (step: number) => Cell;
}

export interface SlidePlan {
  /** 依次进入的格（每个子步一格）。 */
  readonly steps: readonly Cell[];
  /** 本回合结束时所在格。 */
  readonly rest: Cell;
  /** 结束时的滑行方向（守卫可能已改变它）。 */
  readonly direction: Direction;
  /** 是否已停稳；false 表示仍在金属面上滑行，下回合继续。 */
  readonly halted: boolean;
  /** 从侧面改变滑行方向的守卫 id。 */
  readonly deflectedBy: string | null;
  /** 滑行沿途发出的噪音。 */
  readonly noise: readonly Footstep[];
}

const sideways: Record<Direction, readonly Direction[]> = {
  north: ["west", "east"],
  east: ["north", "south"],
  south: ["east", "west"],
  west: ["north", "south"]
};

/**
 * 惯性滑块：只有金属面能保持滑行，进入地砖或软垫即停稳，
 * 墙壁、档案架、守卫与（同子步的）玩家都会把它挡停。
 * 守卫与滑块侧面相邻时，会把它推向远离自己的一侧。
 */
export function planSlide(level: Level, start: Cell, initial: Direction,
  obstacles: SlideObstacles, maxSteps = slideSpeed): SlidePlan {
  const steps: Cell[] = [];
  const noise: Footstep[] = [];
  let cell = start;
  let direction = initial;
  let deflectedBy: string | null = null;
  let halted = false;
  for (let step = 1; step <= maxSteps; step++) {
    const next = addCell(cell, directions[direction]);
    const terrain = terrainAt(level, next);
    const blockedByPlayer = obstacles.playerAt ? sameCell(obstacles.playerAt(step), next) : false;
    if (!terrainRules[terrain].passable || obstacles.guards.has(cellKey(next)) || blockedByPlayer) {
      halted = true;
      break;
    }
    cell = next;
    steps.push(cell);
    const volume = terrain === "metal" ? slideVolume : terrain === "floor" ? 1 : 0;
    if (volume > 0) noise.push({ cell, volume });
    if (terrain !== "metal") { halted = true; break; }
    const shoving = sideways[direction].filter((side) => obstacles.guards.has(cellKey(addCell(cell, directions[side]))));
    if (shoving.length === 1) {
      deflectedBy = obstacles.guards.get(cellKey(addCell(cell, directions[shoving[0]]))) ?? null;
      direction = reverseDirection[shoving[0]];
    }
  }
  return { steps, rest: cell, direction, halted, deflectedBy, noise };
}
