<template>
  <el-container class="layout">
    <el-aside
        class="aside"
        :class="[
          uiStore.asideShow ? 'aside-show' : 'el-aside-hide',
          { 'aside-tablet-rail': isTabletLandscape && !uiStore.asideShow }
        ]">
      <Aside :collapsed="isTabletLandscape && !uiStore.asideShow" />
    </el-aside>
    <div
        :class="(uiStore.asideShow && isDrawerMode)? 'overlay-show':'overlay-hide'"
        @click="uiStore.asideShow = false"
    ></div>
    <el-container class="main-container">
      <el-main>
        <el-header>
            <Header />
        </el-header>
        <Main />
      </el-main>
    </el-container>
  </el-container>
  <el-tooltip v-if="showComposeFab" :content="$t('compose')" placement="left" :show-after="300">
    <el-button
        type="primary"
        circle
        class="compose-fab"
        :aria-label="$t('compose')"
        @click="openSend"
    >
      <Icon icon="material-symbols:edit-outline-sharp" width="24" height="24" />
    </el-button>
  </el-tooltip>
  <writer ref="writerRef" />
  <KeyboardShortcuts />
  <PwaPrompt />
</template>

<script setup>
import Aside from '@/layout/aside/index.vue'
import Header from '@/layout/header/index.vue'
import Main from '@/layout/main/index.vue'
import { Icon } from '@iconify/vue'
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {useUiStore} from "@/store/ui.js";
import {hasPerm} from "@/perm/perm.js";
import writer from '@/layout/write/index.vue'
import KeyboardShortcuts from '@/components/keyboard-shortcuts/index.vue'
import PwaPrompt from '@/components/pwa-prompt/index.vue'

const uiStore = useUiStore();
const route = useRoute();
const router = useRouter();
const writerRef = ref({})
const isMobile = ref(window.innerWidth < 768)
const isTablet = ref(window.innerWidth >= 768 && window.innerWidth < 1024)
const isTabletLandscape = ref(window.innerWidth >= 768 && window.innerWidth < 1024 && window.innerWidth > window.innerHeight)
const isDrawerMode = ref(window.innerWidth < 1024)
const NON_FAB_ROUTES = new Set(['setting', 'contacts', 'sys-setting', 'user', 'role', 'reg-key', 'audit-log', 'analysis'])
const showComposeFab = computed(() => hasPerm('email:send') && !NON_FAB_ROUTES.has(String(route.name || '')))
const handleResize = () => {
  const w = window.innerWidth
  const h = window.innerHeight
  isMobile.value = w < 768
  isTablet.value = w >= 768 && w < 1024
  isTabletLandscape.value = w >= 768 && w < 1024 && w > h
  isDrawerMode.value = w < 1024
  uiStore.asideShow = w >= 1024
}

function openSend() {
  uiStore.writerRef?.open()
}

function checkComposeShortcutQuery() {
  if (route.query?.compose === '1' && hasPerm('email:send')) {
    const nextQuery = { ...route.query };
    delete nextQuery.compose;
    router.replace({ path: route.path, query: nextQuery });
    setTimeout(() => uiStore.writerRef?.open?.(), 150);
  }
}

watch(() => route.query?.compose, () => checkComposeShortcutQuery());

onMounted(() => {
  uiStore.writerRef = writerRef

  window.addEventListener('resize', handleResize)
  handleResize()
  checkComposeShortcutQuery()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
})
</script>

<style lang="scss" scoped>
.el-aside-hide {
  position: fixed;
  left: 0;
  height: 100%;
  z-index: 100;
  transform: translateX(-100%);
  transition: all 100ms ease;
}

.aside-show {
  -webkit-box-shadow: var(--aside-right-border);
  box-shadow: var(--aside-right-border);
  transform: translateX(0);
  transition: all 100ms ease;
  z-index: 101;
  @media (max-width: 1023px) {
    position: fixed;
    top: 0;
    left: 0;
    z-index: 101;
    height: 100dvh;
    background: var(--el-bg-color);
  }
}

.aside-tablet-rail {
  position: relative !important;
  transform: translateX(0) !important;
  width: 64px !important;
  z-index: 10;
}

.el-aside {
  width: auto;
  transition: all 100ms ease;
}

.layout {
  height: 100vh;
  height: 100dvh;
  position: fixed;
  width: 100%;
  top: 0;
  left: 0;
  overflow: hidden;
  padding-top: env(safe-area-inset-top, 0px);
  padding-bottom: env(safe-area-inset-bottom, 0px);
  padding-left: env(safe-area-inset-left, 0px);
  padding-right: env(safe-area-inset-right, 0px);
}

.main-container {
  min-height: 100%;
  min-width: 0;
  background: var(--el-bg-color);
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
}

.el-main {
  padding: 0;
}

.el-header {
  background: var(--el-bg-color);
  border-bottom: solid 1px var(--el-border-color);
  padding: 0 0 0 0;
}

.overlay-show {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background: rgba(0, 0, 0, 0.4);
  z-index: 99;
  transition: all 0.3s;
}

.overlay-hide {
  display: flex;
  pointer-events: none;
  opacity: 0;
}

.compose-fab {
  display: none;
  @media (max-width: 1023px) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    position: fixed;
    right: calc(20px + env(safe-area-inset-right, 0px));
    bottom: calc(20px + env(safe-area-inset-bottom, 0px));
    width: 56px;
    height: 56px;
    padding: 0;
    z-index: 90;
    box-shadow: var(--el-box-shadow-light);
  }
}
</style>
