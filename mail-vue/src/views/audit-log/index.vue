<template>
  <div class="audit-page">
    <div class="header-actions audit-toolbar">
      <el-input
        v-model="filters.email"
        class="audit-filter-input"
        clearable
        :placeholder="$t('searchByEmail')"
        @keyup.enter="search"
        @clear="search"
      />
      <el-select
        v-model="filters.action"
        class="audit-filter-select"
        clearable
        :placeholder="$t('auditAllActions')"
        @change="search"
      >
        <el-option v-for="act in ACTION_OPTIONS" :key="act" :label="formatAction(act)" :value="act" />
      </el-select>
      <el-date-picker
        v-model="filters.startDate"
        type="date"
        value-format="YYYY-MM-DD"
        :placeholder="$t('startDate')"
        clearable
        class="audit-date-input"
        @change="search"
      />
      <el-date-picker
        v-model="filters.endDate"
        type="date"
        value-format="YYYY-MM-DD"
        :placeholder="$t('endDate')"
        clearable
        class="audit-date-input"
        @change="search"
      />
      <el-tooltip :content="$t('search')" placement="bottom" :show-after="300">
        <button type="button" class="icon-btn" :aria-label="$t('search')" @click="search">
          <Icon icon="iconoir:search" width="18" height="18" />
        </button>
      </el-tooltip>
      <el-tooltip :content="$t('refresh')" placement="bottom" :show-after="300">
        <button type="button" class="icon-btn" :aria-label="$t('refresh')" @click="loadList">
          <Icon icon="ion:reload" width="17" height="17" />
        </button>
      </el-tooltip>
    </div>

    <el-scrollbar class="audit-scroll">
      <div class="audit-body">
        <!-- Desktop/Tablet Table -->
        <div class="audit-table-wrap">
          <el-table :data="rows" v-loading="loading" style="width: 100%">
            <template #empty>
              <EmptyState icon="mdi:clipboard-text-clock-outline" :title="$t('noAuditLogs')" />
            </template>
            <el-table-column :label="$t('auditTime')" width="160">
              <template #default="{ row }">
                {{ formatTime(row.createTime) }}
              </template>
            </el-table-column>
            <el-table-column :label="$t('auditAction')" min-width="170">
              <template #default="{ row }">
                <el-tag size="small" effect="plain" :type="actionTagType(row.action)">
                  {{ formatAction(row.action) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column :label="$t('auditActor')" min-width="180" show-overflow-tooltip>
              <template #default="{ row }">
                {{ row.actorEmail || (row.actorId ? `#${row.actorId}` : '—') }}
              </template>
            </el-table-column>
            <el-table-column :label="$t('auditTarget')" min-width="180" show-overflow-tooltip>
              <template #default="{ row }">
                {{ row.target || row.userEmail || '—' }}
              </template>
            </el-table-column>
            <el-table-column :label="$t('auditIp')" width="135" show-overflow-tooltip prop="ip" />
            <el-table-column :label="$t('auditDevice')" min-width="150" show-overflow-tooltip>
              <template #default="{ row }">
                {{ formatUa(row.ua) }}
              </template>
            </el-table-column>
          </el-table>
        </div>

        <!-- Mobile Card List (<= 767px) -->
        <div class="audit-cards-wrap">
          <EmptyState
            v-if="!loading && rows.length === 0"
            icon="mdi:clipboard-text-clock-outline"
            :title="$t('noAuditLogs')"
          />
          <div v-for="row in rows" :key="row.logId" class="audit-card">
            <div class="audit-card-head">
              <el-tag size="small" effect="plain" :type="actionTagType(row.action)">
                {{ formatAction(row.action) }}
              </el-tag>
              <span class="audit-card-time">{{ formatTime(row.createTime) }}</span>
            </div>
            <div class="audit-card-row">
              <span class="audit-card-label">{{ $t('auditActor') }}:</span>
              <span class="audit-card-val">{{ row.actorEmail || (row.actorId ? `#${row.actorId}` : '—') }}</span>
            </div>
            <div v-if="row.target || row.userEmail" class="audit-card-row">
              <span class="audit-card-label">{{ $t('auditTarget') }}:</span>
              <span class="audit-card-val">{{ row.target || row.userEmail }}</span>
            </div>
            <div class="audit-card-meta">
              <span v-if="row.ip">{{ row.ip }}</span>
              <span v-if="row.ua">{{ formatUa(row.ua) }}</span>
            </div>
          </div>
        </div>

        <div v-if="total > filters.size" class="audit-pagination">
          <el-pagination
            :current-page="filters.num"
            :page-size="filters.size"
            :total="total"
            background
            layout="prev, pager, next, total"
            @current-change="onPageChange"
          />
        </div>
      </div>
    </el-scrollbar>
  </div>
</template>

<script setup>
import { defineOptions, onMounted, reactive, ref } from 'vue';
import { Icon } from '@iconify/vue';
import { useI18n } from 'vue-i18n';
import EmptyState from '@/components/empty-state/index.vue';
import { auditList } from '@/request/audit.js';
import { tzDayjs } from '@/utils/day.js';
import { parseUserAgent } from '@/utils/ua-parser.js';

defineOptions({ name: 'audit-log' });

const { t } = useI18n();

const ACTION_OPTIONS = [
  'login_success',
  'login_failed',
  '2fa_enable',
  '2fa_disable',
  '2fa_recovery_used',
  '2fa_recovery_regen',
  'password_change',
  'session_revoke',
  'session_revoke_others',
  'email_permanent_delete',
  'export_mbox',
  'admin_user_add',
  'admin_user_update_status',
  'admin_user_update_role',
  'admin_user_delete',
  'admin_user_restore',
  'admin_user_reset_pwd',
  'admin_user_disable_2fa',
  'admin_role_add',
  'admin_role_update',
  'admin_role_delete',
  'admin_role_set_default',
  'admin_setting_update'
];

const filters = reactive({
  email: '',
  action: '',
  startDate: '',
  endDate: '',
  num: 1,
  size: 20
});

const rows = ref([]);
const total = ref(0);
const loading = ref(false);

async function loadList() {
  loading.value = true;
  try {
    const res = await auditList({ ...filters });
    rows.value = Array.isArray(res?.list) ? res.list : [];
    total.value = Number(res?.total || 0);
  } finally {
    loading.value = false;
  }
}

function search() {
  filters.num = 1;
  loadList();
}

function onPageChange(p) {
  filters.num = p;
  loadList();
}

function formatTime(str) {
  return str ? tzDayjs(str).format('YYYY-MM-DD HH:mm') : '—';
}

function formatUa(ua) {
  const parsed = parseUserAgent(ua);
  return [parsed.browser, parsed.os].filter(Boolean).join(' · ') || '—';
}

function formatAction(action) {
  const key = 'auditAction_' + action;
  const translated = t(key);
  return translated === key ? action : translated;
}

function actionTagType(action) {
  if (action === 'login_failed' || action.includes('delete') || action.includes('disable')) return 'danger';
  if (action.includes('2fa_enable') || action === 'login_success') return 'success';
  if (action.includes('admin_') || action.includes('password')) return 'warning';
  return 'info';
}

onMounted(() => {
  loadList();
});
</script>

<style scoped lang="scss">
.audit-page {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  width: 100%;
}

.audit-toolbar {
  padding: 8px 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.audit-filter-input {
  width: 200px;
  max-width: 100%;
}

.audit-filter-select {
  width: 190px;
  max-width: 100%;
}

.audit-date-input {
  width: 145px !important;
  max-width: 100%;
}

.audit-scroll {
  flex: 1;
  min-height: 0;
}

.audit-body {
  padding: 0 0 24px;
}

.audit-table-wrap {
  width: 100%;
  overflow-x: auto;
}

.audit-cards-wrap {
  display: none;
  padding: 12px;
  flex-direction: column;
  gap: 10px;
}

.audit-card {
  padding: 12px;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  background: var(--el-bg-color);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.audit-card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.audit-card-time {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.audit-card-row {
  font-size: 13px;
  display: flex;
  gap: 6px;
  word-break: break-word;
}

.audit-card-label {
  color: var(--el-text-color-secondary);
  flex-shrink: 0;
}

.audit-card-val {
  color: var(--el-text-color-primary);
}

.audit-card-meta {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.audit-pagination {
  padding: 14px 12px;
  display: flex;
  justify-content: flex-end;
  overflow-x: auto;
}

@media (max-width: 767px) {
  .audit-table-wrap {
    display: none;
  }

  .audit-cards-wrap {
    display: flex;
  }

  .audit-filter-input,
  .audit-filter-select,
  .audit-date-input {
    width: 100% !important;
  }
}
</style>
