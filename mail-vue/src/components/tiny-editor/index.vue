<template>
  <div class="editor-box" :class="showLoading ? 'editor-box-loading' : ''">
    <loading class="loading" v-if="showLoading"/>
    <textarea v-else style="outline: none" :id="editorId" ref="editorRef"></textarea>
  </div>
</template>

<script setup>
import {ref, onMounted, onBeforeUnmount, watch, nextTick, shallowRef, defineEmits, computed} from 'vue';
import loading from "@/components/loading/index.vue";
import {useI18n} from 'vue-i18n'
import {useUiStore} from '@/store/ui.js'
import {useSettingStore} from '@/store/setting.js'
import {fixCssWideKeywords} from '@/utils/css-fix.js'

defineExpose({
  clearEditor,
  focus,
  getContent,
  setContent,
  insertContent
})

const props = defineProps({
  defValue: {
    type: String,
    default: ''
  },
  editorId: {
    type: String,
    default: () => `editor-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  },
  compact: {
    type: Boolean,
    default: false
  },
  inlineBase64Image: {
    type: Boolean,
    default: false
  },
  height: {
    type: String,
    default: '100%'
  }
});


const {locale} = useI18n()
const emit = defineEmits(['change','focus']);
const editor = shallowRef(null);
const isInitialized = ref(false);
let pendingContent = null;
const editorRef = ref(null);
const showLoading = ref(false);
const uiStore = useUiStore();
const settingStore = useSettingStore();

onMounted(() => {
  initTinyMCE();
});

onBeforeUnmount(() => {
  destroyEditor();
});

watch(() => props.defValue, (newValue) => {
  if (editor.value && isInitialized.value) {
    if (editor.value.getContent() !== newValue) {
      editor.value.setContent(newValue);
    }
  } else {
    pendingContent = newValue;
  }
});

watch(() => [uiStore.dark, settingStore.lang], () => {
  if (editor.value && isInitialized.value) {
    pendingContent = editor.value.getContent();
  }
  destroyEditor();
  initEditor();
});

const language = computed(() => {
  if (locale.value === 'zh') {
    return 'zh_CN'
  }
  if (locale.value === 'vi') {
    return 'vi'
  }

  return 'en'
})

function clearEditor() {
  if (editor.value && isInitialized.value) {
    pendingContent = null;
    editor.value.setContent('');
  } else {
    pendingContent = '';
  }
}

function initTinyMCE() {
  if (window.tinymce) {
    initEditor();
  } else {
    showLoading.value = true;
    const script = document.createElement('script');
    script.src = '/tinymce/tinymce.min.js';
    script.onload = () => initEditor();
    document.head.appendChild(script);
    showLoading.value = false;
  }
}

function initEditor() {
  window.tinymce.init({
    selector: `#${props.editorId}`,
    statusbar: false,
    height: props.height || "100%",
    auto_focus: !props.compact,
    //relative_urls: false,  //阻止 img标签域名和网站域名相同 自动把链接转换相对路径
    //remove_script_host: false, // 阻止删除 URL 中的域名
    forced_root_block: 'div',
    skin: `${uiStore.dark ? 'oxide-dark' : 'oxide'}`,
    content_css: `/tinymce/css/index.css,${uiStore.dark ? 'dark' : 'default'}`,
    content_style: `:root {
         --scrollbar-track-color: ${uiStore.dark ? '#141414' : '#FFFFFF'};
         --scrollbar-thumb-color: ${uiStore.dark ? '#8D9095' : '#A8ABB2'};
    }`,
    plugins: props.compact
      ? 'link image table code'
      : 'link image advlist lists  emoticons fullscreen  table preview code',
    toolbar: props.compact
      ? 'bold italic forecolor fontsize | alignleft aligncenter alignright | link image | table tableprops tablecellprops | htmlcode'
      : 'bold emoticons forecolor backcolor italic fontsize | alignleft aligncenter alignright alignjustify | outdent indent |  bullist numlist | link image  | table code preview fullscreen',
    toolbar_mode: props.compact ? 'wrap' : 'scrolling',
    ...(props.compact ? {
      table_resize_bars: false,
      table_advtab: true,
      table_cell_advtab: true,
      table_row_advtab: true,
      table_style_by_css: false,
      table_default_attributes: { border: '0', cellpadding: '0', cellspacing: '0' },
      table_default_styles: { 'border-collapse': 'collapse' },
      table_toolbar: 'tableprops tablecellprops tabledelete | tableinsertrowbefore tableinsertrowafter tabledeleterow | tableinsertcolbefore tableinsertcolafter tabledeletecol',
      extended_valid_elements: 'table[border|cellpadding|cellspacing|width|height|align|bgcolor|style|role],tr[align|valign|bgcolor|style],td[width|height|align|valign|bgcolor|colspan|rowspan|style],th[width|height|align|valign|bgcolor|colspan|rowspan|style],img[src|alt|width|height|border|style],a[href|target|rel|style]'
    } : {}),
    font_size_formats: '8px 10px 12px 14px 16px 18px 24px 36px',
    emoticons_search: false,
    language: language.value,
    language_load: true,
    menubar: false,
    license_key: 'gpl',
    noneditable_class: 'mceNonEditable',
    paste_data_images: true,
    // Keep inline styles on paste: signatures copied from Gmail are table layouts
    // whose borders, padding and alignment live in style attributes
    paste_webkit_styles: 'all',
    paste_remove_styles_if_webkit: false,
    setup: (ed) => {
      editor.value = ed;
      if (props.compact) {
        ed.ui.registry.addButton('htmlcode', {
          text: 'HTML',
          icon: 'sourcecode',
          tooltip: 'HTML',
          onAction: () => ed.execCommand('mceCodeEditor')
        });
      }
      // Repair declarations like "border-style: initial solid initial initial" that
      // Chrome produces when copying Gmail signatures (runs on paste and setContent)
      ed.on('PreInit', () => {
        ed.parser.addAttributeFilter('style', nodes => {
          nodes.forEach(node => node.attr('style', fixCssWideKeywords(node.attr('style'))));
        });
      });
      ed.on('init', () => {
        const initialHtml = pendingContent !== null ? pendingContent : props.defValue;
        pendingContent = null;
        ed.setContent(initialHtml || '');
        isInitialized.value = true;
        const content = ed.getContent();
        const text = ed.getContent({format: 'text'});
        emit('change', content, text, true);
      });
      ed.on('input change undo redo', () => {
        const content = ed.getContent();
        const text = ed.getContent({format: 'text'});
        emit('change', content, text, false);
      });
      ed.on('SetContent', (e) => {
        if (e.source_view && isInitialized.value) {
          const content = ed.getContent();
          const text = ed.getContent({format: 'text'});
          emit('change', content, text, false);
        }
      });
      ed.on('focus', () => {
        emit('focus', focus);
      })
    },
    autofocus: !props.compact,
    branding: false,
    file_picker_types: 'image',
    image_dimensions: false,
    image_description: false,
    link_title: false,
    dialog_type: 'none',
    file_picker_callback: (callback, value, meta) => {
      const input = document.createElement('input');
      input.setAttribute('type', 'file');
      input.setAttribute('accept', 'image/png,image/jpeg,image/gif,image/webp,image/bmp,image/avif');

      input.addEventListener('change', async (e) => {
        let file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          if (props.inlineBase64Image) {
            callback(reader.result, {title: file.name});
            return;
          }
          const id = 'blobid' + (new Date()).getTime();
          const blobCache = window.tinymce.activeEditor.editorUpload.blobCache;
          const base64 = reader.result.split(',')[1];
          const blobInfo = blobCache.create(id, file, base64);
          blobCache.add(blobInfo);

          callback(blobInfo.blobUri(), {title: file.name});
        }
        reader.readAsDataURL(file);
      });

      input.click();
    }
  });
}

function focus() {
  nextTick(() => {
    editor.value?.focus?.()
  })
}

function getContent() {
  if (editor.value && isInitialized.value) {
    return editor.value.getContent();
  }
  return pendingContent !== null ? pendingContent : (props.defValue || '');
}

function setContent(html) {
  const next = html || '';
  if (editor.value && isInitialized.value) {
    pendingContent = null;
    editor.value.setContent(next);
    const content = editor.value.getContent();
    const text = editor.value.getContent({format: 'text'});
    emit('change', content, text, true);
  } else {
    pendingContent = next;
  }
}

function insertContent(html) {
  const snippet = html || '';
  if (!snippet) return;
  if (editor.value && isInitialized.value) {
    editor.value.focus();
    editor.value.insertContent(snippet);
    const content = editor.value.getContent();
    const text = editor.value.getContent({format: 'text'});
    emit('change', content, text, false);
  } else {
    pendingContent = (pendingContent !== null ? pendingContent : (props.defValue || '')) + snippet;
  }
}


function destroyEditor() {
  isInitialized.value = false;
  if (editor.value) {
    editor.value.destroy();
    editor.value = null;
  }
}
</script>

<style lang="scss" scoped>
.editor-box {
  height: 100%;
  width: 100%;
}

.loading {
  margin: auto;
}

.editor-box-loading {
  display: flex;
  align-items: center;
  justify-content: center;
}

:deep(.tox-tbtn.tox-tbtn--select.tox-tbtn--bespoke) {
  width: 80px !important;
}

:deep(.tox.tox-tinymce.tox-fullscreen) {
  padding-right: 15px;
  padding-left: 15px;
  padding-bottom: 15px;
  background: var(--el-bg-color);
  @media (max-width: 767px) {
    padding-right: 10px;
    padding-left: 10px;
    padding-bottom: 10px;
  }
}

:deep(.tox-tinymce) {
  border: none;
  border-radius: 0;
}

:deep(.tox-toolbar__group) {
  padding-left: 0 !important;
  margin: 0 !important;
}

:deep(.tox-tbtn) {
  margin: 0 !important;
}

:deep(.tox .tox-edit-area::before) {
  display: none;
}

</style>
