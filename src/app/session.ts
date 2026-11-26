import { addCell, cellKey, cellLabel, directionLabels, directions, sameCell, type Cell } from "@/shared/grid";
import type { Command, Footstep, GuardPerception, RunEvent } from "@/shared/world";
import { archive, isWalkable, terrainAt } from "@/features/map";
import { createActor, resolveCommand, stances, type Actor } from "@/features/player";
import { advanceGuards, createGuards, respondToClues, type Guard } from "@/features/patrol";
import { measure } from "@/features/alert";
import { describeTurn, initialEvent, markObjective, type Objective } from "@/features/mission";
import { planSlide, reachable, type CoreState } from "@/features/core";

export interface Session {
  readonly turn: number;
  readonly actor: Actor;
  readonly guards: readonly Guard[];
  readonly readings: readonly GuardPerception[];
  readonly objective: Objective;
  readonly core: CoreState;
  readonly log: readonly RunEvent[];
}

export function startSession(): Session {
  return {
    turn: 0,
    actor: createActor(archive.start),
    guards: createGuards(archive),
    readings: [],
    objective: { phase: "retrieve", securedAt: null },
    core: { status: "pending" },
    log: [initialEvent]
  };
}

export function applyCommand(session: Session, command: Command): Session {
  if (session.objective.phase === "escaped" || session.objective.phase === "caught") return session;
  const turn = session.turn + 1;
  const guardPosts = new Map(session.guards.map((guard) => [cellKey(guard.cell), guard.route.id]));
  const events: RunEvent[] = [];

  let actor = session.actor;
  let crossed: Cell[] = [];
  let footsteps: Footstep[] = [];
  let core = session.core;
  let dropped = false;

  if (command.type === "drop") {
    if (core.status !== "carried") return session;
    const target = addCell(actor.cell, directions[command.direction]);
    if (!isWalkable(archive, target) || guardPosts.has(cellKey(target))) return session;
    core = terrainAt(archive, target) === "metal"
      ? { status: "sliding", cell: target, direction: command.direction }
      : { status: "resting", cell: target };
    dropped = true;
    events.push({ turn, tone: "neutral", text: `已卸下档案核心 · 向${directionLabels[command.direction]}` });
  } else {
    // 滑块本回合的轨迹先按当前局面预演；玩家与它同格同子步（实际重叠）才被挡。
    const preview = core.status === "sliding" ? planSlide(archive, core.cell, core.direction, { guards: guardPosts }) : null;
    const sliderAt = preview ? (step: number) => preview.steps[step - 1] ?? null : undefined;
    const movement = resolveCommand(archive, actor, command, session.guards.map((guard) => guard.cell), sliderAt);
    if (!movement) return session;
    actor = movement.actor;
    crossed = [...movement.crossed];
    footsteps = [...movement.footsteps];
  }

  // 世界推进：核心滑行。疾跑与滑块按子步错开，玩家静止不动才会把滑块挡停。
  let sightings: Cell[] = [];
  if (core.status === "sliding") {
    const playerAt = (step: number) => (crossed.length ? crossed[Math.min(step, crossed.length) - 1] : actor.cell);
    const slide = planSlide(archive, core.cell, core.direction, { guards: guardPosts, playerAt });
    sightings = [...slide.steps];
    footsteps = [...footsteps, ...slide.noise];
    core = slide.halted
      ? { status: "resting", cell: slide.rest }
      : { status: "sliding", cell: slide.rest, direction: slide.direction };
    if (slide.deflectedBy) {
      events.push({ turn, tone: "alert", text: `守卫 ${slide.deflectedBy} 从侧面改变了核心滑行方向` });
    }
    if (slide.halted) events.push({ turn, tone: "neutral", text: `核心滑行至 ${cellLabel(slide.rest)} 停稳` });
  }

  const contactBefore = session.guards.some((guard) => sameCell(guard.cell, actor.cell));
  const coreCells = core.status === "sliding" || core.status === "resting" ? [core.cell] : [];
  const moved = contactBefore ? session.guards : advanceGuards(archive, session.guards, coreCells);
  const sensors = moved.map((guard) => ({ id: guard.route.id, cell: guard.cell, facing: guard.facing }));
  const trace = crossed.length ? crossed : [actor.cell];
  const readings = measure(archive, sensors, trace, footsteps, session.readings, stances[actor.stance].sightGain, sightings);
  const guards = respondToClues(moved, readings);
  const caught = contactBefore || moved.some((guard) => sameCell(guard.cell, actor.cell))
    || readings.some((reading) => reading.points >= 100);
  const objective = markObjective(archive, session.objective, trace, caught, turn, core.status === "carried");
  if (session.objective.securedAt === null && objective.securedAt !== null) core = { status: "carried" };
  // 只有停稳且可触及的核心才能取回；仍在滑行的核心不因落点相邻而入包。
  if (!dropped && core.status === "resting" && reachable(actor.cell, core.cell, crossed)) {
    core = { status: "carried" };
    events.push({ turn, tone: "objective", text: "已取回档案核心" });
  }
  if (objective.phase === "extract" && core.status !== "carried" && trace.some((cell) => sameCell(cell, archive.exit))) {
    events.push({ turn, tone: "alert", text: "撤离点需随身携带档案核心" });
  }
  const identified = guards.filter((guard, index) => guard.mode === "investigate" && moved[index].mode !== guard.mode)
    .map((guard) => guard.route.id);
  const log = describeTurn({ turn, before: session.objective, after: objective, observations: readings, identified });
  return { turn, actor, guards, readings, objective, core, log: [...session.log, ...events, ...log].slice(-24) };
}
