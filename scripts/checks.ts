import { archive, isWalkable } from "@/features/map";
import { forecastDrop, planDrops, planSlide } from "@/features/core";
import { measure } from "@/features/alert";
import { resolveCommand } from "@/features/player";
import type { Guard } from "@/features/patrol";
import { applyCommand, startSession, type Session } from "@/app/session";
import type { Cell, Direction } from "@/shared/grid";
import type { Command } from "@/shared/world";

let failures = 0;

function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    console.log(`✓ ${name}`);
  } else {
    failures++;
    console.error(`✗ ${name}\n  期望 ${JSON.stringify(expected)}\n  实际 ${JSON.stringify(actual)}`);
  }
}

function sessionWith(patch: Partial<Session>): Session {
  return { ...startSession(), guards: [], ...patch };
}

function guardAt(cell: Cell, facing: Direction = "north"): Guard {
  return { route: archive.routes[0], cell, facing, mode: "patrol", nextPoint: 0, target: null, searchLeft: 0 };
}

const noGuards = new Map<string, string>();

// —— 滑块物理：金属面保持滑行，地砖/软垫/墙令其停稳 ——
{
  const plan = planSlide(archive, { x: 5, y: 8 }, "west", { guards: noGuards }, 24);
  check("金属尽头遇地砖停稳", [plan.rest, plan.halted], [{ x: 3, y: 8 }, true]);
}
{
  const plan = planSlide(archive, { x: 8, y: 9 }, "south", { guards: noGuards }, 24);
  check("撞到软垫停稳", plan.rest, { x: 8, y: 10 });
}
{
  const plan = planSlide(archive, { x: 9, y: 2 }, "east", { guards: noGuards }, 24);
  check("金属带上连续越格", [plan.steps.length, plan.rest], [3, { x: 12, y: 2 }]);
}
{
  const plan = planSlide(archive, { x: 3, y: 5 }, "west", { guards: noGuards }, 24);
  check("撞到墙壁前停稳", [plan.rest, plan.steps.length], [{ x: 3, y: 5 }, 0]);
}

// —— 守卫从侧面改变滑行方向；正面则挡停 ——
{
  const guards = new Map([["10,2", "A"]]);
  const plan = planSlide(archive, { x: 11, y: 3 }, "west", { guards }, 24);
  check("守卫侧面推动改变方向", [plan.rest, plan.deflectedBy], [{ x: 10, y: 4 }, "A"]);
}
{
  const guards = new Map([["9,3", "A"]]);
  const plan = planSlide(archive, { x: 10, y: 3 }, "west", { guards }, 24);
  check("守卫正面挡停滑块", [plan.rest, plan.steps.length], [{ x: 10, y: 3 }, 0]);
}

// —— 疾跑与滑块：同格同子步才挡路，先后错开可通过 ——
{
  const actor = { cell: { x: 5, y: 3 }, facing: "east" as const, stance: "dash" as const };
  const blocked = resolveCommand(archive, actor, { type: "move", direction: "east" }, [],
    (step) => (step === 1 ? { x: 6, y: 3 } : null));
  check("实际重叠挡路", blocked, null);
}
{
  const actor = { cell: { x: 5, y: 3 }, facing: "east" as const, stance: "dash" as const };
  const staggered = resolveCommand(archive, actor, { type: "move", direction: "east" }, [],
    (step) => (step === 1 ? { x: 5, y: 3 } : { x: 6, y: 3 }));
  check("先后错开不挡路", staggered?.actor.cell, { x: 7, y: 3 });
}
{
  const plan = planSlide(archive, { x: 9, y: 2 }, "east",
    { guards: noGuards, playerAt: () => ({ x: 11, y: 2 }) });
  check("静止玩家挡停滑块", [plan.rest, plan.halted], [{ x: 10, y: 2 }, true]);
}

// —— 卸下与取回：停稳且可触及才可取回 ——
{
  let session = sessionWith({
    actor: { cell: { x: 12, y: 3 }, facing: "east", stance: "crouch" },
    core: { status: "carried" }
  });
  session = applyCommand(session, { type: "drop", direction: "east" });
  check("地砖上卸下即停稳", session.core, { status: "resting", cell: { x: 13, y: 3 } });
  session = applyCommand(session, { type: "wait" });
  check("停稳且相邻可取回", session.core, { status: "carried" });
}
{
  let session = sessionWith({
    actor: { cell: { x: 9, y: 2 }, facing: "south", stance: "crouch" },
    core: { status: "sliding", cell: { x: 11, y: 3 }, direction: "west" }
  });
  session = applyCommand(session, { type: "wait" });
  check("滑行中相邻也不入包", session.core, { status: "sliding", cell: { x: 9, y: 3 }, direction: "west" });
  session = applyCommand(session, { type: "wait" });
  check("滑出金属后停稳", session.core, { status: "resting", cell: { x: 8, y: 3 } });
  session = applyCommand(session, { type: "move", direction: "south" });
  check("停稳后走近取回", session.core, { status: "carried" });
  check("取回写入记录", session.log.some((event) => event.text === "已取回档案核心"), true);
}
{
  const carried = sessionWith({
    actor: { cell: { x: 12, y: 3 }, facing: "east", stance: "crouch" },
    core: { status: "carried" },
    guards: [guardAt({ x: 13, y: 3 })]
  });
  check("落点被守卫占据时无法卸下", applyCommand(carried, { type: "drop", direction: "east" }).turn, 0);
  const pending = sessionWith({ actor: { cell: { x: 12, y: 3 }, facing: "east", stance: "crouch" } });
  check("未携带时无法卸下", applyCommand(pending, { type: "drop", direction: "east" }).turn, 0);
}

// —— 撤离必须随身携带核心 ——
{
  let session = sessionWith({
    actor: { cell: { x: 15, y: 10 }, facing: "east", stance: "walk" },
    objective: { phase: "extract", securedAt: 1 },
    core: { status: "carried" }
  });
  session = applyCommand(session, { type: "move", direction: "east" });
  check("携带核心抵达撤离格", session.objective.phase, "escaped");
}
{
  let session = sessionWith({
    actor: { cell: { x: 15, y: 10 }, facing: "east", stance: "walk" },
    objective: { phase: "extract", securedAt: 1 },
    core: { status: "resting", cell: { x: 1, y: 1 } }
  });
  session = applyCommand(session, { type: "move", direction: "east" });
  check("未携带核心不能撤离", session.objective.phase, "extract");
  check("撤离提示写入记录", session.log.some((event) => event.text === "撤离点需随身携带档案核心"), true);
}

// —— 滑行惊动守卫：噪音与短暂可见 ——
{
  let session = sessionWith({
    actor: { cell: { x: 12, y: 3 }, facing: "west", stance: "crouch" },
    core: { status: "carried" },
    guards: [guardAt({ x: 9, y: 1 }, "south")]
  });
  session = applyCommand(session, { type: "drop", direction: "west" });
  check("金属滑行发出噪音", (session.readings[0]?.heard ?? 0) > 0, true);
  check("守卫闻声转入调查", session.guards[0]?.mode, "investigate");
}
{
  const readings = measure(archive, [{ id: "B", cell: { x: 9, y: 1 }, facing: "south" }],
    [{ x: 1, y: 1 }], [], [], 36, [{ x: 9, y: 3 }]);
  check("守卫瞥见滑行的核心", [readings[0].sawCore, readings[0].clue], [true, { cell: { x: 9, y: 3 }, source: "sight" }]);
}

// —— 地图预演：轨迹、短暂可见空隙、守卫推动后的新落点 ——
{
  const forecast = forecastDrop(archive, { x: 12, y: 3 }, "west", [], new Set());
  check("卸下至首次停稳的轨迹", forecast?.path, [{ x: 11, y: 3 }, { x: 10, y: 3 }, { x: 9, y: 3 }, { x: 8, y: 3 }]);
  check("名义停稳落点", forecast?.rest, { x: 8, y: 3 });
  const exposed = forecastDrop(archive, { x: 12, y: 3 }, "west", [], new Set(["10,3"]));
  check("短暂可见的格", exposed?.exposed, [{ x: 10, y: 3 }]);
  const pushed = forecastDrop(archive, { x: 12, y: 3 }, "west", [{ id: "A", cell: { x: 10, y: 2 } }], new Set());
  check("守卫推动后的新落点", pushed?.alternatives, [{ cell: { x: 10, y: 4 }, guard: "A" }]);
}

// —— 局部求解：两种卸放方向中找出可取回并撤离的操作 ——
{
  const corner = planDrops(archive, { x: 1, y: 1 }, [], archive.exit);
  check("墙角只有两种卸放方向", corner.length, 2);
  const lane = planDrops(archive, { x: 12, y: 3 }, [], archive.exit);
  const west = lane.find((plan) => plan.direction === "west");
  check("向西卸放可停稳在金属带尽头", west?.rest, { x: 8, y: 3 });
  check("存在取回并撤离的局部操作", west?.feasible, true);
  const blockedLane = planDrops(archive, { x: 12, y: 3 }, [{ id: "A", cell: { x: 10, y: 3 } }], archive.exit);
  check("守卫挡道时落点随之改变", blockedLane.find((plan) => plan.direction === "west")?.rest, { x: 11, y: 3 });
}

// —— 冒烟：连续随机指令下状态始终自洽 ——
{
  let session = startSession();
  const script: Command[] = [
    { type: "move", direction: "east" }, { type: "move", direction: "south" },
    { type: "move", direction: "west" }, { type: "move", direction: "north" },
    { type: "wait" }, { type: "drop", direction: "east" }, { type: "drop", direction: "west" },
    { type: "drop", direction: "north" }, { type: "drop", direction: "south" }
  ];
  let seed = 7;
  let coherent = true;
  for (let i = 0; i < 160; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    session = applyCommand(session, script[seed % script.length]);
    if ((session.core.status === "sliding" || session.core.status === "resting")
      && !isWalkable(archive, session.core.cell)) {
      coherent = false;
      console.error(`  核心落在不可行走格 ${JSON.stringify(session.core.cell)}`);
      break;
    }
  }
  check("连续随机指令后核心状态自洽",
    coherent && ["pending", "carried", "sliding", "resting"].includes(session.core.status), true);
}

export { failures };
