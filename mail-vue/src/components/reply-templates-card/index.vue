<template>
  <div class="settings-card">
    <div class="card-title">{{ $t('replyTemplatesTitle') }}</div>
    <div class="card-content">
      <div class="tpl-manager">
        <div class="tpl-list-col">
          <div v-if="templates.length > 0" class="tpl-list">
            <div
              v-for="(tpl, idx) in templates"
              :key="tpl.templateId"
              class="tpl-list-item"
              :class="{ 'is-active': selectedId === tpl.templateId }"
              @click="selectTemplate(tpl)"
            >
              <span class="tpl-item-name" :title="tpl.name">{{ tpl.name }}</span>
              <div class="tpl-item-actions" @click.stop>
                <button
                  type="button"
                  class="icon-btn tpl-action-btn"
                  :disabled="idx === 0"
                  :title="$t('moveUp')"
                  :aria-label="$t('moveUp')"
                  @click="moveTemplate(idx, -1)"
                >
                  <Icon icon="mdi:chevron-up" width="15" height="15" />
                </button>
                <button
                  type="button"
                  class="icon-btn tpl-action-btn"
                  :disabled="idx === templates.length - 1"
                  :title="$t('moveDown')"
                  :aria-label="$t('moveDown')"
                  @click="moveTemplate(idx, 1)"
                >
                  <Icon icon="mdi:chevron-down" width="15" height="15" />
                </button>
                <button
                  type="button"
                  class="icon-btn tpl-action-btn"
                  :title="$t('rename')"
                  :aria-label="$t('rename')"
                  @click="openRename(tpl)"
                >
                  <Icon icon="lsicon:edit-outline" width="14" height="14" />
                </button>
                <button
                  type="button"
                  class="icon-btn tpl-action-btn"
                  :title="$t('delete')"
                  :aria-label="$t('delete')"
                  @click="confirmDelete(tpl)"
                >
                  <Icon icon="uiw:delete" width="13" height="13" />
                </button>
              </div>
            </div>
          </div>
          <div v-else class="tpl-empty-hint">{{ $t('noReplyTemplatesYet') }}</div>
          <el-button size="small" class="tpl-create-btn" @click="openCreate">
            <Icon icon="material-symbols:add-rounded" width="16" height="16" style="margin-right: 4px" />
            <span>{{ $t('createReplyTemplate') }}</span>
          </el-button>
        </div>

        <div class="tpl-editor-col">
          <template v-if="activeTemplate">
            <div class="tpl-editor-box">
              <tinyEditor
                ref="editorRef"
                editor-id="setting-reply-template-editor"
                :def-value="editorDefValue"
                :compact="true"
                :inline-base64-image="true"
                height="200px"
                @change="onEditorChange"
              />
            </div>
            <div class="tpl-editor-footer">
              <span class="tpl-byte-counter" :class="{ 'is-over': contentBytes > MAX_BYTES }">
                {{ (contentBytes / 1024).toFixed(1) }} KB / 100 KB
              </span>
              <el-button size="small" type="primary" :loading="saving" @click="saveActive">
                {{ $t('save') }}
              </el-button>
            </div>
          </template>
          <div v-else class="tpl-editor-placeholder">
            {{ $t('selectOrCreateReplyTemplate') }}
          </div>
        </div>
      </div>
    </div>

    <el-dialog
      v-model="nameDialogShow"
      :title="nameDialogMode === 'create' ? $t('createReplyTemplate') : $t('renameReplyTemplate')"
      width="380px"
      append-to-body
    >
      <div class="tpl-name-form">
        <el-input
          v-model="nameInput"
          :maxlength="60"
          show-word-limit
          :placeholder="$t('replyTemplateNamePlaceholder')"
          @keyup.enter="submitName"
        />
        <div class="tpl-name-footer">
          <el-button @click="nameDialogShow = false">{{ $t('cancel') }}</el-button>
          <el-button type="primary" :loading="nameSaving" @click="submitName">{{ $t('save') }}</el-button>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, ref } from 'vue';
import { Icon } from '@iconify/vue';
import { useI18n } from 'vue-i18n';
import tinyEditor from '@/components/tiny-editor/index.vue';
import {
  replyTemplateList,
  replyTemplateAdd,
  replyTemplateSet,
  replyTemplateReorder,
  replyTemplateDelete
} from '@/request/reply-template.js';

const { t } = useI18n();
const MAX_COUNT = 50;
const MAX_BYTES = 100 * 1024;
const textEncoder = new TextEncoder();

const templates = ref([]);
const selectedId = ref(null);
const editorRef = ref(null);
const editorDefValue = ref('');
const editingContent = ref('');
const saving = ref(false);

const nameDialogShow = ref(false);
const nameDialogMode = ref('create');
const nameTargetId = ref(null);
const nameInput = ref('');
const nameSaving = ref(false);

const activeTemplate = computed(() =>
  templates.value.find(item => item.templateId === selectedId.value) || null
);

const contentBytes = computed(() =>
  textEncoder.encode(String(editingContent.value || '')).byteLength
);

async function loadTemplates() {
  try {
    const list = await replyTemplateList();
    templates.value = Array.isArray(list) ? list : [];
    if (templates.value.length > 0) {
      const existing = templates.value.find(item => item.templateId === selectedId.value);
      selectTemplate(existing || templates.value[0]);
    } else {
      selectedId.value = null;
      editorDefValue.value = '';
      editingContent.value = '';
    }
  } catch (e) {
    console.error(e);
  }
}

function selectTemplate(tpl) {
  selectedId.value = tpl.templateId;
  const html = tpl.content || '';
  editingContent.value = html;
  editorDefValue.value = html;
  nextTick(() => {
    editorRef.value?.setContent?.(html);
  });
}

function onEditorChange(content) {
  editingContent.value = content || '';
}

function openCreate() {
  if (templates.value.length >= MAX_COUNT) {
    ElMessage({ message: t('replyTemplateLimitMsg'), type: 'error', plain: true });
    return;
  }
  nameDialogMode.value = 'create';
  nameTargetId.value = null;
  nameInput.value = '';
  nameDialogShow.value = true;
}

function openRename(tpl) {
  nameDialogMode.value = 'rename';
  nameTargetId.value = tpl.templateId;
  nameInput.value = tpl.name;
  nameDialogShow.value = true;
}

async function submitName() {
  const name = String(nameInput.value || '').trim();
  if (!name) {
    ElMessage({ message: t('emptyReplyTemplateNameMsg'), type: 'error', plain: true });
    return;
  }
  nameSaving.value = true;
  try {
    if (nameDialogMode.value === 'create') {
      const created = await replyTemplateAdd({ name, content: '' });
      templates.value.push(created);
      selectTemplate(created);
    } else {
      const target = templates.value.find(item => item.templateId === nameTargetId.value);
      if (target) {
        const content = target.templateId === selectedId.value
          ? (editorRef.value?.getContent?.() ?? editingContent.value)
          : target.content;
        const updated = await replyTemplateSet({ templateId: target.templateId, name, content });
        target.name = updated.name;
        target.content = updated.content;
      }
    }
    nameDialogShow.value = false;
    ElMessage({ message: t('saveSuccessMsg'), type: 'success', plain: true });
  } finally {
    nameSaving.value = false;
  }
}

async function saveActive() {
  if (!activeTemplate.value) return;
  const content = editorRef.value?.getContent?.() ?? editingContent.value;
  editingContent.value = content;
  if (textEncoder.encode(String(content || '')).byteLength > MAX_BYTES) {
    ElMessage({ message: t('replyTemplateTooLargeMsg'), type: 'error', plain: true });
    return;
  }
  saving.value = true;
  try {
    const updated = await replyTemplateSet({
      templateId: activeTemplate.value.templateId,
      name: activeTemplate.value.name,
      content
    });
    activeTemplate.value.content = updated.content;
    editingContent.value = updated.content;
    ElMessage({ message: t('saveSuccessMsg'), type: 'success', plain: true });
  } finally {
    saving.value = false;
  }
}

async function moveTemplate(index, delta) {
  const nextIndex = index + delta;
  if (nextIndex < 0 || nextIndex >= templates.value.length) return;
  const copy = templates.value.slice();
  const [moved] = copy.splice(index, 1);
  copy.splice(nextIndex, 0, moved);
  templates.value = copy;
  await replyTemplateReorder(copy.map(item => item.templateId));
}

function confirmDelete(tpl) {
  ElMessageBox.confirm(t('deleteReplyTemplateConfirm', { name: tpl.name }), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(async () => {
    await replyTemplateDelete(tpl.templateId);
    templates.value = templates.value.filter(item => item.templateId !== tpl.templateId);
    if (selectedId.value === tpl.templateId) {
      if (templates.value.length > 0) selectTemplate(templates.value[0]);
      else {
        selectedId.value = null;
        editorDefValue.value = '';
        editingContent.value = '';
      }
    }
    ElMessage({ message: t('delSuccessMsg'), type: 'success', plain: true });
  }).catch(() => {});
}

onMounted(() => {
  loadTemplates();
});
</script>

<style scoped lang="scss">
.tpl-manager {
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  gap: 14px;
}

.tpl-list-col {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tpl-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 260px;
  overflow-y: auto;
}

.tpl-list-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid var(--el-border-color-lighter);
  cursor: pointer;
  font-size: 13px;

  &.is-active {
    background: var(--el-fill-color-light);
    border-color: var(--laca-accent);
    font-weight: 500;
  }
}

.tpl-item-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tpl-item-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.tpl-action-btn {
  width: 24px !important;
  height: 24px !important;
  min-width: 24px !important;
  min-height: 24px !important;
}

.tpl-empty-hint,
.tpl-editor-placeholder {
  font-size: 13px;
  color: var(--el-text-color-secondary);
  padding: 12px;
  border: 1px dashed var(--el-border-color);
  border-radius: 6px;
  text-align: center;
}

.tpl-create-btn {
  width: 100%;
}

.tpl-editor-col {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tpl-editor-box {
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  overflow: hidden;
}

.tpl-editor-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.tpl-byte-counter {
  font-size: 12px;
  color: var(--el-text-color-secondary);

  &.is-over {
    color: var(--el-color-danger);
    font-weight: 600;
  }
}

.tpl-name-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.tpl-name-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

@media (max-width: 767px) {
  .tpl-manager {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
