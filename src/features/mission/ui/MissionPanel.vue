<script setup lang="ts">
import { computed } from "vue";
import { Check, Cpu, Flag, Lightbulb } from "lucide-vue-next";
import { cellLabel } from "@/shared/grid";
import { coreLabels, type CoreState } from "@/features/core";
import { phaseLabels, type Objective } from "../model/objective";

const props = defineProps<{ objective: Objective; core: CoreState; hint: string | null }>();
const coreText = computed(() => {
  const core = props.core;
  const base = coreLabels[core.status];
  return core.status === "resting" ? `${base} · ${cellLabel(core.cell)}` : base;
});
</script>

<template>
  <section class="status-section mission-section" aria-labelledby="mission-heading">
    <div class="section-heading">
      <h2 id="mission-heading">行动任务</h2>
      <span class="phase-text" :class="objective.phase" aria-live="polite" data-mission-phase>{{ phaseLabels[objective.phase] }}</span>
    </div>
    <ol class="objectives">
      <li :class="{ complete: objective.securedAt !== null, current: objective.phase === 'retrieve' }">
        <Check v-if="objective.securedAt !== null" :size="17" /><Cpu v-else :size="17" />取得档案核心
      </li>
      <li :class="{ complete: objective.phase === 'escaped', current: objective.phase === 'extract' }">
        <Check v-if="objective.phase === 'escaped'" :size="17" /><Flag v-else :size="17" />抵达撤离点
      </li>
    </ol>
    <div class="core-line" data-core-status><Cpu :size="14" /><span>核心：{{ coreText }}</span></div>
    <p v-if="hint" class="core-hint"><Lightbulb :size="13" /><span>{{ hint }}</span></p>
  </section>
</template>
