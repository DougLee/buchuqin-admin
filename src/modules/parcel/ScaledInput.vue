<script setup lang="ts">
import { ref, watch } from "vue";
import { fenToYuan, yuanToFen } from "../../utils/money";

const props = defineProps<{
  modelValue?: number | null;
  label: string;
  percent?: boolean;
  required?: boolean;
}>();
const emit = defineEmits<{
  (e: "update:modelValue", value: number | undefined): void;
}>();
const text = ref("");
const asUnits = (value: string) =>
  value.trim() ? yuanToFen(value) : undefined;
watch(
  () => props.modelValue,
  (next) => {
    if (next == null) text.value = "";
    else if (!text.value || asUnits(text.value) !== next)
      text.value = fenToYuan(next);
  },
  { immediate: true },
);
function input(event: Event) {
  text.value = (event.target as HTMLInputElement).value;
  emit("update:modelValue", asUnits(text.value));
}
</script>
<template>
  <input
    type="number"
    min="0"
    :max="percent ? 100 : undefined"
    step="0.01"
    :aria-label="label"
    :required="required"
    :value="text"
    @input="input"
  />
</template>
