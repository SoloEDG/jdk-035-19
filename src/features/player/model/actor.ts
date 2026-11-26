import { addCell, directions, sameCell, type Cell, type Direction } from "@/shared/grid";
import type { Command, Footstep, Level, Stance } from "@/shared/world";
import { isWalkable, terrainAt, terrainRules } from "@/features/map";
import { stances } from "./stances";

export interface Actor {
  readonly cell: Cell;
  readonly facing: Direction;
  readonly stance: Stance;
}

export interface Movement {
  readonly actor: Actor;
  readonly crossed: readonly Cell[];
  readonly footsteps: readonly Footstep[];
}

export function createActor(start: Cell): Actor {
  return { cell: start, facing: "east", stance: "crouch" };
}

/**
 * sliderAt(step) 给出滑块在该子步（1 起）所在的格：
 * 疾跑与滑块同回合经过一格可能先后错开，只有实际重叠才挡路。
 */
export function resolveCommand(level: Level, actor: Actor, command: Command, occupied: readonly Cell[],
  sliderAt?: (step: number) => Cell | null): Movement | null {
  if (command.type === "wait") return { actor, crossed: [], footsteps: [] };
  if (command.type !== "move") return null;
  const stance = stances[actor.stance];
  const crossed: Cell[] = [];
  const footsteps: Footstep[] = [];
  let cell = actor.cell;
  for (let step = 0; step < stance.stride; step++) {
    const next = addCell(cell, directions[command.direction]);
    if (!isWalkable(level, next)) break;
    const sliding = sliderAt?.(step + 1);
    if (sliding && sameCell(sliding, next)) break;
    cell = next;
    crossed.push(cell);
    const volume = Math.max(0, stance.volume + terrainRules[terrainAt(level, cell)].noise);
    if (volume > 0) footsteps.push({ cell, volume });
    if (occupied.some((position) => sameCell(position, cell))) break;
  }
  if (!crossed.length) return null;
  return { actor: { ...actor, cell, facing: command.direction }, crossed, footsteps };
}
