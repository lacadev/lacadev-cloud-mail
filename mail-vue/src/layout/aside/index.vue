<template>
  <el-scrollbar class="scroll">
    <div>
      <div class="title" >
        <Icon icon="mdi:email-outline" width="24" height="24" />
        <div>{{settingStore.settings.title}}</div>
      </div>
      <div v-perm="'email:send'" class="compose-wrap">
        <el-button type="primary" class="compose-btn" @click="openSend">
          <Icon icon="material-symbols:edit-outline-sharp" width="18" height="18" class="compose-icon" />
          <span>{{ $t('compose') }}</span>
        </el-button>
      </div>
      <el-menu :collapse="false" text-color="rgba(255, 255, 255, 0.7)" active-text-color="#ffffff" style="margin-top: 8px">
        <el-menu-item @click="router.push({name: 'email'})" index="email"
                      :class="route.meta.name === 'email' ? 'choose-item' : ''">
          <Icon icon="hugeicons:mailbox-01" width="20" height="20" />
          <span class="menu-name" style="margin-left: 21px">{{$t('inbox')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'send'})" index="send" v-perm="'email:send'"
                      :class="route.meta.name === 'send' ? 'choose-item' : ''">
          <Icon icon="cil:send" width="20" height="20" />
          <span class="menu-name" style="margin-left: 21px">{{$t('sent')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'draft'})" index="draft" v-perm="'email:send'"
                      :class="route.meta.name === 'draft' ? 'choose-item' : ''">
          <Icon icon="ep:document" width="19" height="19" />
          <span class="menu-name" style="margin-left: 22px">{{$t('drafts')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'scheduled'})" index="scheduled" v-perm="'email:send'"
                      :class="route.meta.name === 'scheduled' ? 'choose-item' : ''">
          <Icon icon="mdi:clock-outline" width="20" height="20" />
          <span class="menu-name" style="margin-left: 21px">{{$t('scheduled')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'star'})" index="star"
                      :class="route.meta.name === 'star' ? 'choose-item' : ''">
          <Icon icon="solar:star-line-duotone" width="20" height="20" />
          <span class="menu-name" style="margin-left: 21px">{{$t('starred')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'spam'})" index="spam"
                      :class="route.meta.name === 'spam' ? 'choose-item' : ''">
          <Icon icon="mdi:alert-octagon-outline" width="20" height="20" />
          <span class="menu-name" style="margin-left: 21px">{{$t('spam')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'trash'})" index="trash"
                      :class="route.meta.name === 'trash' ? 'choose-item' : ''">
          <Icon icon="mdi:trash-can-outline" width="20" height="20" />
          <span class="menu-name" style="margin-left: 21px">{{$t('trash')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'setting'})" index="setting"
                      :class="route.meta.name === 'setting' ? 'choose-item' : ''">
          <Icon icon="fluent:settings-48-regular" width="20" height="20" />
          <span class="menu-name" style="margin-left: 21px">{{$t('settings')}}</span>
        </el-menu-item>
        <div class="manage-title" v-perm="['all-email:query','user:query','role:query','setting:query','analysis:query','reg-key:query']">
          <div>{{$t('manage')}}</div>
        </div>
        <el-menu-item @click="router.push({name: 'analysis'})" index="analysis" v-perm="'analysis:query'"
                      :class="route.meta.name === 'analysis' ? 'choose-item' : ''">
          <Icon icon="fluent:data-pie-20-regular" width="24" height="24" />
          <span class="menu-name" style="margin-left: 18px">{{$t('analytics')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'user'})" index="setting" v-perm="'user:query'"
                      :class="route.meta.name === 'user' ? 'choose-item' : ''">
          <Icon icon="si:user-alt-2-line" width="20" height="20" />
          <span class="menu-name" style="margin-left: 21px">{{$t('allUsers')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'all-email'})" index="all-email" v-perm="'all-email:query'"
                      :class="route.meta.name === 'all-email' ? 'choose-item' : ''">
          <Icon icon="fluent:mail-list-28-regular" width="22" height="22" />
          <span class="menu-name" style="margin-left: 20px">{{$t('allMail')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'role'})" index="setting" v-perm="'role:query'"
                      :class="route.meta.name === 'role' ? 'choose-item' : ''">
          <Icon icon="fluent:lock-closed-16-regular" width="22" height="22" />
          <span class="menu-name" style="margin-left: 20px">{{$t('permissions')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'reg-key'})" index="reg-key" v-perm="'reg-key:query'"
                      :class="route.meta.name === 'reg-key' ? 'choose-item' : ''">
          <Icon icon="fluent:fingerprint-20-filled" width="22" height="22" />
          <span class="menu-name" style="margin-left: 20px">{{$t('inviteCode')}}</span>
        </el-menu-item>
        <el-menu-item @click="router.push({name: 'sys-setting'})" index="sys-setting" v-perm="'setting:query'"
                      :class="route.meta.name === 'sys-setting' ? 'choose-item' : ''">
          <Icon icon="eos-icons:system-ok-outlined" width="18" height="18" style="margin-left: 2px" />
          <span class="menu-name" style="margin-left: 22px">{{$t('SystemSettings')}}</span>
        </el-menu-item>
      </el-menu>
    </div>
  </el-scrollbar>
</template>

<script setup>
import router from "@/router/index.js";
import { useRoute } from "vue-router";
import {Icon} from "@iconify/vue";
import {useSettingStore} from "@/store/setting.js";
import {useUiStore} from "@/store/ui.js";

const settingStore = useSettingStore();
const uiStore = useUiStore();
const route = useRoute();

function openSend() {
  uiStore.writerRef?.open();
}

</script>

<style lang="scss" scoped>

.title {
  margin: 0;
  height: 56px;
  display: flex;
  position: relative;
  font-size: 15px;
  font-weight: 600;
  align-items: center;
  justify-content: flex-start;
  gap: 10px;
  color: var(--laca-chrome-fg-active);
  background: transparent;
  border-bottom: 1px solid var(--laca-chrome-divider);
  max-width: 260px;
  padding: 0 20px;
  > div {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    max-width: calc(260px - 40px - 34px);
  }

  :deep(.el-icon) {
    flex-shrink: 0;
    font-size: 20px;
  }

  .user-right-icon {
    align-self: center;
    position: absolute;
    font-size: 12px;
    right: 8px;
    color: var(--laca-chrome-fg-active);
  }

}

.compose-wrap {
  padding: 12px 10px 4px;
  @media (max-width: 991px) {
    display: none;
  }
}

.compose-btn {
  width: 100%;
  height: 38px;
  border-radius: 6px;
  font-weight: 600;
  --el-button-bg-color: var(--laca-chrome-fg-active);
  --el-button-border-color: var(--laca-chrome-fg-active);
  --el-button-text-color: var(--laca-chrome-bg);
  --el-button-hover-bg-color: var(--laca-chrome-fg-active);
  --el-button-hover-border-color: var(--laca-chrome-fg-active);
  --el-button-hover-text-color: var(--laca-chrome-bg);
  --el-button-active-bg-color: var(--laca-chrome-fg-active);
  --el-button-active-border-color: var(--laca-chrome-fg-active);
  --el-button-active-text-color: var(--laca-chrome-bg);

  &:hover {
    opacity: 0.9;
  }
}

.compose-icon {
  margin-right: 8px;
  flex-shrink: 0;
}


.manage-title {
  margin: 16px 0 4px;
  padding-left: 20px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--laca-chrome-label);
}

.el-menu-item {
  margin: 2px 10px !important;
  border-radius: 4px;
  height: 36px;
  padding: 10px !important;
  font-weight: 400;
  transition: background-color 0.15s ease, color 0.15s ease;
}

/* Mục đang chọn: nền đậm hơn nền rê + chữ trắng đậm vừa */
.choose-item {
  font-weight: 500;
  color: var(--laca-chrome-fg-active) !important;
  background: rgba(255, 255, 255, 0.1) !important;
}

@media (hover: hover) {
  .el-menu-item:not(.choose-item):hover {
    color: var(--laca-chrome-fg-active) !important;
    background: rgba(255, 255, 255, 0.05) !important;
  }
}

.menu-name {
  user-select: none;
}


:deep(.el-scrollbar__wrap--hidden-default ) {
  background: var(--aside-backgound) !important;
}

:deep(.el-menu-item) {
  background: var(--aside-backgound);
}

:deep(.el-menu) {
  background: var(--aside-backgound);
}

.el-menu {
  border-right: 0;
  width: 260px;
}

:deep(.el-divider__text) {
  background: var(--aside-backgound);
  color: var(--laca-chrome-fg-active);
}

.scroll {
  border-right: 1px solid var(--laca-chrome-divider);
}

</style>
