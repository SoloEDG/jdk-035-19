<script setup lang="ts">
import { computed } from "vue";
import { ChevronUp, CircleDot, CornerUpRight, Cpu, Flag, Radio, ScanLine } from "lucide-vue-next";
import { cellKey, sameCell, type Cell, type Direction } from "@/shared/grid";
import type { GuardMode, Level } from "@/shared/world";
import type { CoreState, DropForecast } from "@/features/core";

const props = defineProps<{
  level: Level;
  player: { cell: Cell; facing: Direction };
  guards: readonly { id: string; cell: Cell; facing: Direction; mode: GuardMode; target: Cell | null }[];
  visibility: Set<string>;
  secured: boolean;
  core: CoreState;
  forecasts: readonly DropForecast[];
  bestDirection: Direction | null;
}>();

const facingAngle: Record<Direction, number> = { north: 0, east: 90, south: 180, west: 270 };

const overlay = computed(() => {
  const path = new Map<string, { exposed: boolean; best: boolean }>();
  const rests = new Map<string, boolean>();
  const alts = new Map<string, boolean>();
  for (const forecast of props.forecasts) {
    const best = props.bestDirection === forecast.direction;
    const exposed = new Set(forecast.exposed.map(cellKey));
    for (const cell of forecast.path) {
      const key = cellKey(cell);
      const prev = path.get(key);
      path.set(key, { exposed: (prev?.exposed ?? false) || exposed.has(key), best: (prev?.best ?? false) || best });
    }
    rests.set(cellKey(forecast.rest), (rests.get(cellKey(forecast.rest)) ?? false) || best);
    for (const alt of forecast.alternatives) {
      alts.set(cellKey(alt.cell), (alts.get(cellKey(alt.cell)) ?? false) || best);
    }
  }
  return { path, rests, alts };
});

const cells = computed(() => props.level.tiles.map((tile, i) => {
  const cell = { x: i % props.level.columns, y: Math.floor(i / props.level.columns) };
  const key = cellKey(cell);
  const slide = overlay.value.path.get(key);
  const coreHere = (props.core.status === "sliding" || props.core.status === "resting") && sameCell(props.core.cell, cell);
  return {
    key, tile, guard: props.guards.find((guard) => sameCell(guard.cell, cell)),
    signal: props.guards.some((guard) => guard.target && sameCell(guard.target, cell)),
    visible: props.visibility.has(key),
    player: sameCell(props.player.cell, cell),
    objective: !props.secured && sameCell(props.level.objective, cell),
    exit: sameCell(props.level.exit, cell),
    slidePath: !!slide,
    slideExposed: slide?.exposed ?? false,
    slideGap: !!slide && !slide.exposed,
    slideBest: slide?.best ?? false,
    slideRest: overlay.value.rests.has(key),
    slideRestBest: overlay.value.rests.get(key) ?? false,
    slideAlt: overlay.value.alts.has(key),
    core: coreHere,
    coreSliding: coreHere && props.core.status === "sliding"
  };
}));
</script>

<template>
  <div class="map-frame">
    <div class="map-ruler map-ruler-x" aria-hidden="true">
      <span v-for="column in level.columns" :key="column">{{ String(column).padStart(2, '0') }}</span>
    </div>
    <div class="map-ruler map-ruler-y" aria-hidden="true">
      <span v-for="row in level.rows" :key="row">{{ String.fromCharCode(64 + row) }}</span>
    </div>
    <div class="map-grid" :style="{ '--columns': level.columns }" role="img" :aria-label="`行动地图，玩家位于 ${String.fromCharCode(65 + player.cell.y)}${player.cell.x + 1}`">
      <div v-for="cell in cells" :key="cell.key" class="tile" :data-cell="cell.key" :data-terrain="cell.tile"
        :class="[cell.tile, { 'in-sight': cell.visible, 'slide-path': cell.slidePath, 'slide-exposed': cell.slideExposed,
          'slide-gap': cell.slideGap, 'slide-best': cell.slideBest }]" :data-visible="cell.visible || undefined">
        <i v-if="cell.tile === 'shelf'" class="shelf-lines" aria-hidden="true" />
        <ScanLine v-if="cell.exit" class="tile-icon exit-marker" :class="{ ready: secured }" />
        <Flag v-if="cell.exit" class="tile-icon exit-flag" :class="{ ready: secured }" />
        <Cpu v-if="cell.objective" class="tile-icon objective-marker" />
        <Radio v-if="cell.signal" class="tile-icon clue-marker" />
        <CircleDot v-if="cell.slideRest" class="tile-icon rest-marker" :class="{ best: cell.slideRestBest }" />
        <CornerUpRight v-if="cell.slideAlt" class="tile-icon alt-marker" />
        <Cpu v-if="cell.core" class="tile-icon core-marker" :class="{ sliding: cell.coreSliding }" />
        <div v-if="cell.guard" class="unit guard" :class="cell.guard.mode" :data-guard="cell.guard.id"
          :style="{ '--facing': `${facingAngle[cell.guard.facing]}deg` }">
          <ChevronUp class="indicator" aria-hidden="true" /><span>{{ cell.guard.id }}</span>
        </div>
        <div v-if="cell.player" class="unit player" :class="{ carrying: core.status === 'carried' }"
          :style="{ '--facing': `${facingAngle[player.facing]}deg` }" data-player>
          <ChevronUp class="indicator" aria-hidden="true" /><span />
        </div>
      </div>
    </div>
  </div>
</template>
