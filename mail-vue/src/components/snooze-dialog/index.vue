<template>
  <el-dialog
    v-model="visible"
    :title="$t('snoozeUntilTitle')"
    width="380px"
    append-to-body
    class="snooze-dialog"
  >
    <div class="snooze-presets">
      <button
        v-for="p in presets"
        :key="p.key"
        type="button"
        class="snooze-preset-btn"
        @click="pickTimestamp(p.ms)"
      >
        <span class="snooze-preset-label">{{ p.label }}</span>
        <span class="snooze-preset-time">{{ p.timeText }}</span>
      </button>
    </div>

    <div class="snooze-custom">
      <div class="snooze-custom-label">{{ $t('snoozePickCustom') }}</div>
      <el-date-picker
        v-model="customTime"
        type="datetime"
        :placeholder="$t('pickScheduleTime')"
        :disabled-date="disablePastDate"
        style="width: 100%"
      />
      <div class="snooze-footer">
        <el-button @click="visible = false">{{ $t('cancel') }}</el-button>
        <el-button type="primary" :disabled="!customTime" @click="confirmCustom">{{ $t('confirm') }}</el-button>
      </div>
    </div>
  </el-dialog>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import dayjs from 'dayjs';

const emit = defineEmits(['confirm']);
const { t } = useI18n();

const visible = ref(false);
const customTime = ref(null);
const pendingPayload = ref(null);

function computePresetDate(kind) {
  const now = new Date();
  const d = new Date(now);

  if (kind === 'laterToday') {
    d.setHours(18, 0, 0, 0);
    if (d.getTime() <= now.getTime() + 5 * 60 * 1000) {
      d.setDate(d.getDate() + 1);
    }
    return d;
  }
  if (kind === 'tonight') {
    d.setHours(20, 0, 0, 0);
    if (d.getTime() <= now.getTime() + 5 * 60 * 1000) {
      d.setDate(d.getDate() + 1);
    }
    return d;
  }
  if (kind === 'tomorrow') {
    d.setDate(d.getDate() + 1);
    d.setHours(8, 0, 0, 0);
    return d;
  }
  if (kind === 'weekend') {
    const day = d.getDay(); // 0=Sun..6=Sat
    let add = (6 - day + 7) % 7;
    if (add === 0 && d.getHours() >= 8) add = 7;
    d.setDate(d.getDate() + add);
    d.setHours(8, 0, 0, 0);
    return d;
  }
  // nextWeek: Monday 08:00
  const day = d.getDay();
  let add = (1 - day + 7) % 7;
  if (add === 0) add = 7;
  d.setDate(d.getDate() + add);
  d.setHours(8, 0, 0, 0);
  return d;
}

const presets = computed(() => {
  if (!visible.value) return [];
  const items = [
    { key: 'laterToday', label: t('snoozeLaterToday'), date: computePresetDate('laterToday') },
    { key: 'tonight', label: t('snoozeTonight'), date: computePresetDate('tonight') },
    { key: 'tomorrow', label: t('snoozeTomorrow'), date: computePresetDate('tomorrow') },
    { key: 'weekend', label: t('snoozeWeekend'), date: computePresetDate('weekend') },
    { key: 'nextWeek', label: t('snoozeNextWeek'), date: computePresetDate('nextWeek') }
  ];
  return items.map(item => ({
    ...item,
    ms: item.date.getTime(),
    timeText: dayjs(item.date).format('ddd, HH:mm')
  }));
});

function disablePastDate(time) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return time.getTime() < start.getTime();
}

function open(payload = null) {
  pendingPayload.value = payload;
  customTime.value = computePresetDate('tomorrow');
  visible.value = true;
}

function pickTimestamp(ms) {
  if (ms <= Date.now()) {
    ElMessage({ message: t('invalidSnoozeTimeMsg'), type: 'error', plain: true });
    return;
  }
  visible.value = false;
  emit('confirm', { snoozeUntil: ms, payload: pendingPayload.value });
}

function confirmCustom() {
  if (!customTime.value) return;
  const ms = new Date(customTime.value).getTime();
  pickTimestamp(ms);
}

defineExpose({ open });
</script>

<style scoped lang="scss">
.snooze-presets {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.snooze-preset-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  background: var(--el-bg-color);
  color: var(--el-text-color-primary);
  font-size: 13px;
  cursor: pointer;

  &:hover {
    background: var(--el-fill-color-light);
  }
}

.snooze-preset-label {
  font-weight: 500;
}

.snooze-preset-time {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.snooze-custom {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--el-border-color-lighter);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.snooze-custom-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}

.snooze-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
