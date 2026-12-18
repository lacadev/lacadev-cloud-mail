<template>
  <div class="contacts-page">
    <div class="header-actions contacts-toolbar">
      <el-input
        v-model="query.q"
        class="contacts-search"
        clearable
        :placeholder="$t('searchContactsPlaceholder')"
        @input="onSearchInput"
        @keyup.enter="search"
        @clear="search"
      />
      <div class="contacts-toolbar-actions">
        <el-button size="small" type="primary" @click="openAdd">
          <Icon icon="material-symbols:add-rounded" width="16" height="16" style="margin-right: 4px" />
          <span>{{ $t('addContact') }}</span>
        </el-button>
        <el-button v-if="selectedIds.length > 0" size="small" type="danger" plain @click="deleteSelected">
          {{ $t('delete') }} ({{ selectedIds.length }})
        </el-button>
        <el-dropdown trigger="click" @command="handleImportExport">
          <el-button size="small">
            <span>{{ $t('importExport') }}</span>
            <Icon icon="mdi:chevron-down" width="16" height="16" style="margin-left: 2px" />
          </el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="import-csv">{{ $t('importCsv') }}</el-dropdown-item>
              <el-dropdown-item command="export-csv">{{ $t('exportCsv') }}</el-dropdown-item>
              <el-dropdown-item command="export-vcf">{{ $t('exportVcard') }}</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <el-tooltip :content="$t('refresh')" placement="bottom" :show-after="300">
          <button type="button" class="icon-btn" :aria-label="$t('refresh')" @click="loadContacts">
            <Icon icon="ion:reload" width="17" height="17" />
          </button>
        </el-tooltip>
      </div>
    </div>

    <el-scrollbar class="contacts-scroll">
      <div class="contacts-body">
        <!-- Desktop/Tablet Table -->
        <div class="contacts-table-wrap">
          <el-table
            ref="tableRef"
            :data="contacts"
            v-loading="loading"
            style="width: 100%"
            @selection-change="onSelectionChange"
          >
            <template #empty>
              <EmptyState
                icon="mdi:account-box-outline"
                :title="query.q ? $t('noSearchResults') : $t('noContactsYet')"
                :description="query.q ? $t('emptySearchSub') : $t('emptyContactsDesc')"
              >
                <el-button v-if="!query.q" size="small" type="primary" @click="openAdd">{{ $t('addContact') }}</el-button>
              </EmptyState>
            </template>
            <el-table-column type="selection" width="42" />
            <el-table-column :label="$t('contactName')" min-width="160" prop="name" show-overflow-tooltip>
              <template #default="{ row }">
                <span class="contact-name-text">{{ row.name || '—' }}</span>
              </template>
            </el-table-column>
            <el-table-column :label="$t('emailAccount')" min-width="220" prop="email" show-overflow-tooltip />
            <el-table-column :label="$t('contactNote')" min-width="180" prop="note" show-overflow-tooltip>
              <template #default="{ row }">
                <span class="contact-note-text">{{ row.note || '—' }}</span>
              </template>
            </el-table-column>
            <el-table-column :label="$t('tabSetting')" width="96" align="center">
              <template #default="{ row }">
                <el-dropdown trigger="click">
                  <button type="button" class="icon-btn" :aria-label="$t('moreActions')" :title="$t('moreActions')">
                    <Icon icon="mdi:dots-horizontal" width="18" height="18" />
                  </button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item @click="composeTo(row)">{{ $t('compose') }}</el-dropdown-item>
                      <el-dropdown-item @click="openEdit(row)">{{ $t('edit') }}</el-dropdown-item>
                      <el-dropdown-item divided @click="deleteOne(row)">{{ $t('delete') }}</el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </template>
            </el-table-column>
          </el-table>
        </div>

        <!-- Mobile Card List (<= 767px) -->
        <div class="contacts-cards-wrap">
          <EmptyState
            v-if="!loading && contacts.length === 0"
            icon="mdi:account-box-outline"
            :title="query.q ? $t('noSearchResults') : $t('noContactsYet')"
            :description="query.q ? $t('emptySearchSub') : $t('emptyContactsDesc')"
          >
            <el-button v-if="!query.q" size="small" type="primary" @click="openAdd">{{ $t('addContact') }}</el-button>
          </EmptyState>
          <div v-for="row in contacts" :key="row.contactId" class="contact-card">
            <div class="contact-card-head">
              <div class="contact-card-title-wrap">
                <el-checkbox
                  :model-value="selectedIds.includes(row.contactId)"
                  @change="val => toggleCardSelect(row.contactId, val)"
                />
                <div class="contact-card-info">
                  <div class="contact-card-name">{{ row.name || row.email }}</div>
                  <div class="contact-card-email">{{ row.email }}</div>
                </div>
              </div>
              <el-dropdown trigger="click">
                <button type="button" class="icon-btn" :aria-label="$t('moreActions')" :title="$t('moreActions')">
                  <Icon icon="mdi:dots-horizontal" width="18" height="18" />
                </button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item @click="composeTo(row)">{{ $t('compose') }}</el-dropdown-item>
                    <el-dropdown-item @click="openEdit(row)">{{ $t('edit') }}</el-dropdown-item>
                    <el-dropdown-item divided @click="deleteOne(row)">{{ $t('delete') }}</el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>
            <div v-if="row.note" class="contact-card-note">{{ row.note }}</div>
          </div>
        </div>

        <div v-if="total > query.size" class="contacts-pagination">
          <el-pagination
            :current-page="query.num"
            :page-size="query.size"
            :total="total"
            background
            layout="prev, pager, next, total"
            @current-change="onPageChange"
          />
        </div>
      </div>
    </el-scrollbar>

    <!-- Add / Edit Contact Dialog -->
    <el-dialog
      v-model="dialogShow"
      :title="dialogMode === 'add' ? $t('addContact') : $t('editContact')"
      width="420px"
      append-to-body
    >
      <div class="contact-form">
        <label class="cf-label">{{ $t('contactName') }}</label>
        <el-input v-model="form.name" :maxlength="120" :placeholder="$t('contactNamePlaceholder')" />
        <label class="cf-label">{{ $t('emailAccount') }}</label>
        <el-input v-model="form.email" type="email" :placeholder="$t('emailAccount')" />
        <label class="cf-label">{{ $t('contactNote') }}</label>
        <el-input v-model="form.note" type="textarea" :rows="3" :maxlength="500" :placeholder="$t('contactNotePlaceholder')" />
        <div class="cf-footer">
          <el-button @click="dialogShow = false">{{ $t('cancel') }}</el-button>
          <el-button type="primary" :loading="saving" @click="submitForm">{{ $t('save') }}</el-button>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import { defineOptions, onMounted, reactive, ref } from 'vue';
import { Icon } from '@iconify/vue';
import { useI18n } from 'vue-i18n';
import EmptyState from '@/components/empty-state/index.vue';
import {
  contactList,
  contactAdd,
  contactSet,
  contactDelete,
  contactImportCsv,
  contactExportCsv,
  contactExportVcf
} from '@/request/contact.js';
import { isEmail } from '@/utils/verify-utils.js';
import { useUiStore } from '@/store/ui.js';

defineOptions({ name: 'contacts' });

const { t } = useI18n();
const uiStore = useUiStore();

const query = reactive({ q: '', num: 1, size: 25 });
const contacts = ref([]);
const total = ref(0);
const loading = ref(false);
const selectedIds = ref([]);
const tableRef = ref(null);
let searchTimer = null;

const dialogShow = ref(false);
const dialogMode = ref('add');
const saving = ref(false);
const form = reactive({ contactId: 0, name: '', email: '', note: '' });

async function loadContacts() {
  loading.value = true;
  try {
    const res = await contactList({ ...query });
    contacts.value = Array.isArray(res?.list) ? res.list : [];
    total.value = Number(res?.total || 0);
    selectedIds.value = [];
  } finally {
    loading.value = false;
  }
}

function search() {
  query.num = 1;
  loadContacts();
}

function onSearchInput() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => search(), 250);
}

function onPageChange(p) {
  query.num = p;
  loadContacts();
}

function onSelectionChange(rows) {
  selectedIds.value = rows.map(r => r.contactId);
}

function toggleCardSelect(id, checked) {
  if (checked) {
    if (!selectedIds.value.includes(id)) selectedIds.value.push(id);
  } else {
    selectedIds.value = selectedIds.value.filter(x => x !== id);
  }
}

function openAdd() {
  dialogMode.value = 'add';
  form.contactId = 0;
  form.name = '';
  form.email = '';
  form.note = '';
  dialogShow.value = true;
}

function openEdit(row) {
  dialogMode.value = 'edit';
  form.contactId = row.contactId;
  form.name = row.name || '';
  form.email = row.email || '';
  form.note = row.note || '';
  dialogShow.value = true;
}

async function submitForm() {
  const emailVal = String(form.email || '').trim();
  if (!isEmail(emailVal)) {
    ElMessage({ message: t('notEmailMsg'), type: 'error', plain: true });
    return;
  }
  saving.value = true;
  try {
    if (dialogMode.value === 'add') {
      await contactAdd({ name: form.name, email: emailVal, note: form.note });
    } else {
      await contactSet({ contactId: form.contactId, name: form.name, email: emailVal, note: form.note });
    }
    dialogShow.value = false;
    ElMessage({ message: t('saveSuccessMsg'), type: 'success', plain: true });
    loadContacts();
  } finally {
    saving.value = false;
  }
}

function deleteOne(row) {
  ElMessageBox.confirm(t('deleteContactConfirm', { email: row.email }), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(async () => {
    await contactDelete([row.contactId]);
    ElMessage({ message: t('delSuccessMsg'), type: 'success', plain: true });
    loadContacts();
  }).catch(() => {});
}

function deleteSelected() {
  ElMessageBox.confirm(t('deleteContactsBatchConfirm', { count: selectedIds.value.length }), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(async () => {
    await contactDelete(selectedIds.value);
    ElMessage({ message: t('delSuccessMsg'), type: 'success', plain: true });
    loadContacts();
  }).catch(() => {});
}

function composeTo(row) {
  if (uiStore.writerRef?.open) {
    uiStore.writerRef.open({ to: [row.email] });
  }
}

async function handleImportExport(cmd) {
  if (cmd === 'export-csv') {
    await contactExportCsv();
    ElMessage({ message: t('exportSuccessMsg'), type: 'success', plain: true });
  } else if (cmd === 'export-vcf') {
    await contactExportVcf();
    ElMessage({ message: t('exportSuccessMsg'), type: 'success', plain: true });
  } else if (cmd === 'import-csv') {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,text/csv';
    input.onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const text = await file.text();
      const res = await contactImportCsv(text);
      ElMessage({
        message: t('importCsvResult', {
          imported: res?.imported || 0,
          updated: res?.updated || 0,
          skipped: res?.skipped || 0
        }),
        type: 'success',
        plain: true
      });
      loadContacts();
    };
    input.click();
  }
}

onMounted(() => {
  loadContacts();
});
</script>

<style scoped lang="scss">
.contacts-page {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  width: 100%;
}

.contacts-toolbar {
  padding: 8px 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.contacts-search {
  width: 240px;
  max-width: 100%;
}

.contacts-toolbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.contacts-scroll {
  flex: 1;
  min-height: 0;
}

.contacts-body {
  padding-bottom: 24px;
}

.contacts-table-wrap {
  width: 100%;
  overflow-x: auto;
}

.contacts-cards-wrap {
  display: none;
  padding: 12px;
  flex-direction: column;
  gap: 10px;
}

.contact-card {
  padding: 12px;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  background: var(--el-bg-color);
}

.contact-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.contact-card-title-wrap {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
  flex: 1;
}

.contact-card-info {
  min-width: 0;
  flex: 1;
}

.contact-card-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
  word-break: break-word;
}

.contact-card-email {
  font-size: 13px;
  color: var(--el-text-color-regular);
  word-break: break-all;
}

.contact-card-note {
  margin-top: 6px;
  padding-left: 24px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  word-break: break-word;
}

.contacts-pagination {
  padding: 14px 12px;
  display: flex;
  justify-content: flex-end;
  overflow-x: auto;
}

.contact-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.cf-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--el-text-color-primary);
}

.cf-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 6px;
}

@media (max-width: 767px) {
  .contacts-table-wrap {
    display: none;
  }

  .contacts-cards-wrap {
    display: flex;
  }

  .contacts-search {
    width: 100%;
  }
}
</style>
