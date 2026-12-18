<template>
  <div v-if="needRefresh" class="pwa-banner pwa-update-banner" role="status" aria-live="polite">
    <div class="pwa-banner-body">
      <Icon icon="mdi:update" width="18" height="18" class="pwa-banner-icon" />
      <span class="pwa-banner-text">{{ $t('pwaUpdateAvailable') }}</span>
    </div>
    <div class="pwa-banner-actions">
      <el-button size="small" type="primary" @click="applySwUpdate">{{ $t('pwaReloadBtn') }}</el-button>
    </div>
  </div>

  <div v-else-if="canShowInstallBanner" class="pwa-banner pwa-install-banner" role="region" :aria-label="$t('pwaInstallTitle')">
    <div class="pwa-banner-body">
      <Icon icon="mdi:cellphone-arrow-down" width="18" height="18" class="pwa-banner-icon" />
      <div class="pwa-banner-copy">
        <div class="pwa-banner-title">{{ $t('pwaInstallTitle') }}</div>
        <div v-if="canPromptInstall" class="pwa-banner-desc">{{ $t('pwaInstallDesc') }}</div>
        <div v-else-if="isIos" class="pwa-banner-desc pwa-ios-inline">
          <span>{{ $t('pwaIosGuidePrefix') }}</span>
          <Icon icon="ion:share-outline" width="15" height="15" class="pwa-inline-icon" />
          <span>{{ $t('pwaIosGuideSuffix') }}</span>
        </div>
      </div>
    </div>
    <div class="pwa-banner-actions">
      <el-button v-if="canPromptInstall" size="small" type="primary" @click="handleInstall">
        {{ $t('pwaInstallBtn') }}
      </el-button>
      <button
          type="button"
          class="pwa-close-btn"
          :aria-label="$t('close')"
          @click="dismissInstallBanner"
      >
        <Icon icon="mdi:close" width="16" height="16" />
      </button>
    </div>
  </div>
</template>

<script setup>
import { Icon } from '@iconify/vue';
import {
  needRefresh,
  canShowInstallBanner,
  canPromptInstall,
  isIos,
  triggerInstall,
  dismissInstallBanner,
  applySwUpdate,
} from '@/utils/pwa.js';

async function handleInstall() {
  await triggerInstall();
}
</script>

<style scoped lang="scss">
.pwa-banner {
  position: fixed;
  left: 50%;
  transform: translateX(-50%);
  bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  z-index: 180;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  max-width: min(460px, calc(100vw - 32px));
  width: max-content;
  padding: 10px 14px;
  border-radius: 6px;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color);
  box-shadow: var(--el-box-shadow-light);
  color: var(--el-text-color-primary);
  @media (max-width: 1023px) {
    width: calc(100vw - 24px);
    bottom: calc(84px + env(safe-area-inset-bottom, 0px));
  }
}

.pwa-banner-body {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.pwa-banner-icon {
  flex-shrink: 0;
  color: var(--el-text-color-primary);
}

.pwa-banner-copy {
  min-width: 0;
}

.pwa-banner-title,
.pwa-banner-text {
  font-size: 13px;
  font-weight: 500;
  line-height: 1.35;
}

.pwa-banner-desc {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  line-height: 1.4;
  margin-top: 2px;
}

.pwa-ios-inline {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
}

.pwa-inline-icon {
  display: inline-block;
  vertical-align: middle;
  color: var(--el-text-color-primary);
}

.pwa-banner-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.pwa-close-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  &:hover {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-primary);
  }
}
</style>
