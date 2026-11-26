import { sameCell, type Cell, type Direction } from "@/shared/grid";

/**
 * 档案核心的持有状态：
 * pending  —— 仍在目标格，尚未取得
 * carried  —— 玩家随身携带
 * sliding  —— 已卸下，正在金属面上惯性滑行（此状态下即使相邻也不能取回）
 * resting  —— 已停稳，落在地面，可触及即可取回
 */
export type CoreState =
  | { status: "pending" }
  | { status: "carried" }
  | { status: "sliding"; cell: Cell; direction: Direction }
  | { status: "resting"; cell: Cell };

export const coreLabels: Record<CoreState["status"], string> = {
  pending: "待取得",
  carried: "随身携带",
  sliding: "滑行中",
  resting: "待取回"
};

/** 停稳的核心是否处于玩家可触及范围（同格、正交相邻，或本回合移动曾经过）。 */
export function reachable(player: Cell, core: Cell, crossed: readonly Cell[]): boolean {
  if (sameCell(player, core)) return true;
  if (crossed.some((cell) => sameCell(cell, core))) return true;
  return Math.abs(player.x - core.x) + Math.abs(player.y - core.y) === 1;
}
