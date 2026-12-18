<template>
  <div class="email-container" :class="{ 'has-selection': hasSelection }">
    <div class="header-actions" :class="{ 'is-selecting': hasSelection }">
      <el-checkbox
          v-model="checkAll"
          :indeterminate="isIndeterminate"
          :disabled="!emailList.length || loading"
          @change="handleCheckAllChange"
      >
      </el-checkbox>
      <div class="header-left" :style="'padding-left:' + actionLeft">
        <template v-if="hasSelection">
          <span class="selected-count">{{ $t('selectedCount', { count: checkedEmailCount }) }}</span>
          <el-tooltip :content="$t('deselectAll')" placement="bottom" :show-after="300">
            <button type="button" class="icon-btn" :aria-label="$t('deselectAll')" @click="clearSelection">
              <Icon icon="mdi:close" width="17" height="17" />
            </button>
          </el-tooltip>

          <LabelPicker
              ref="batchLabelPickerRef"
              v-if="canShowLabelPicker"
              :email-ids="getSelectedMailsIds()"
              :selected-emails="getSelectedMails()"
              :expand-thread="Boolean(props.threadMode)"
              @updated="handleLabelsUpdated"
          />

          <slot name="selection-actions" :selected-ids="getSelectedMailsIds()" :clear-selection="clearSelection">
            <template v-if="effectiveAllowBatch">
              <el-tooltip v-if="canArchive" :content="$t('archive')" placement="bottom" :show-after="300">
                <button type="button" class="icon-btn" :aria-label="$t('archive')" @click="handleArchiveRows(getSelectedMailsIds())">
                  <Icon icon="mdi:archive-arrow-down-outline" width="18" height="18" />
                </button>
              </el-tooltip>
              <el-tooltip v-if="props.showUnarchive" :content="$t('moveToInbox')" placement="bottom" :show-after="300">
                <button type="button" class="icon-btn" :aria-label="$t('moveToInbox')" @click="handleUnarchiveRows(getSelectedMailsIds())">
                  <Icon icon="mdi:inbox-arrow-down-outline" width="18" height="18" />
                </button>
              </el-tooltip>
              <el-tooltip v-if="canSnooze" :content="$t('snooze')" placement="bottom" :show-after="300">
                <button type="button" class="icon-btn" :aria-label="$t('snooze')" @click="openSnoozePicker(getSelectedMailsIds())">
                  <Icon icon="mdi:clock-alert-outline" width="18" height="18" />
                </button>
              </el-tooltip>
              <el-tooltip v-if="props.showUnsnooze" :content="$t('unsnooze')" placement="bottom" :show-after="300">
                <button type="button" class="icon-btn" :aria-label="$t('unsnooze')" @click="handleUnsnoozeRows(getSelectedMailsIds())">
                  <Icon icon="mdi:clock-remove-outline" width="18" height="18" />
                </button>
              </el-tooltip>
              <el-tooltip v-if="showUnread" :content="$t('markAsRead')" placement="bottom" :show-after="300">
                <button type="button" class="icon-btn" :aria-label="$t('markAsRead')" @click="handleBatchAction('read')">
                  <Icon icon="fluent:mail-read-20-regular" width="20" height="20" />
                </button>
              </el-tooltip>
              <el-tooltip v-if="showUnread" :content="$t('markAsUnread')" placement="bottom" :show-after="300">
                <button type="button" class="icon-btn" :aria-label="$t('markAsUnread')" @click="handleBatchAction('unread')">
                  <Icon icon="fluent:mail-unread-20-regular" width="20" height="20" />
                </button>
              </el-tooltip>
              <el-tooltip v-if="showStar && allowStar" :content="$t('star')" placement="bottom" :show-after="300">
                <button type="button" class="icon-btn" :aria-label="$t('star')" @click="handleBatchAction('star')">
                  <Icon icon="solar:star-line-duotone" width="18" height="18" />
                </button>
              </el-tooltip>
              <el-tooltip v-if="showStar" :content="$t('unstar')" placement="bottom" :show-after="300">
                <button type="button" class="icon-btn" :aria-label="$t('unstar')" @click="handleBatchAction('unstar')">
                  <Icon icon="mdi:star-off-outline" width="18" height="18" />
                </button>
              </el-tooltip>
              <el-tooltip v-if="allowSpam" :content="$t('reportSpam')" placement="bottom" :show-after="300">
                <button type="button" class="icon-btn" :aria-label="$t('reportSpam')" @click="emitMarkSpam(getSelectedMailsIds())">
                  <Icon icon="mdi:alert-octagon-outline" width="18" height="18" />
                </button>
              </el-tooltip>
              <el-tooltip v-if="!hideDefaultDelete && hasPerm('email:delete')" :content="$t('delete')" placement="bottom" :show-after="300">
                <button type="button" class="icon-btn delete" :aria-label="$t('delete')" @click="handleDelete">
                  <Icon icon="uiw:delete" width="16" height="16" />
                </button>
              </el-tooltip>
            </template>
            <template v-else>
              <el-tooltip
                  v-if="!hideDefaultDelete && canDeleteRow"
                  :content="$t('delete')"
                  placement="bottom"
                  :show-after="300"
              >
                <button type="button" class="icon-btn delete" :aria-label="$t('delete')" @click="handleDelete">
                  <Icon icon="uiw:delete" width="16" height="16" />
                </button>
              </el-tooltip>
              <el-tooltip
                  v-if="showUnread && hasPerm('email:delete')"
                  :content="$t('markAsRead')"
                  placement="bottom"
                  :show-after="300"
              >
                <button type="button" class="icon-btn delete" :aria-label="$t('markAsRead')" @click="handleRead">
                  <Icon icon="fluent:mail-read-20-regular" width="20" height="20" />
                </button>
              </el-tooltip>
            </template>
          </slot>
        </template>

        <template v-else>
          <slot name="first"></slot>
          <el-tooltip :content="$t('refresh')" placement="bottom" :show-after="300">
            <button type="button" class="icon-btn reload" :aria-label="$t('refresh')" @click="refresh">
              <Icon icon="ion:reload" width="17" height="17" />
            </button>
          </el-tooltip>
          <div v-if="effectiveSearchable" class="search-wrap">
            <el-input
                ref="searchInputRef"
                v-model="searchInput"
                class="search-input"
                size="small"
                clearable
                :placeholder="$t('searchPlaceholder')"
                @clear="clearSearch"
                @keydown.esc="clearSearch"
            >
              <template #prefix>
                <Icon icon="iconoir:search" width="15" height="15" />
              </template>
            </el-input>
          </div>
        </template>
      </div>

      <div class="header-right">
        <span class="email-count" v-if="total">{{ $t('emailCount', {total: total}) }}</span>
        <el-tooltip v-if="showAccountIcon" :content="$t('toggleAccounts')" placement="bottom" :show-after="300">
          <button type="button" class="icon-btn more-icon" :aria-label="$t('toggleAccounts')" @click="changeAccountShow">
            <Icon width="16" height="16" icon="akar-icons:dot-grid-fill" />
          </button>
        </el-tooltip>
      </div>
    </div>

    <slot name="banner"></slot>

    <!-- Pull-to-refresh indicator (touch devices) -->
    <div v-if="pullDistance > 0" class="pull-refresh-bar" :style="{ height: Math.min(pullDistance, 52) + 'px' }">
      <span>{{ pullDistance >= 48 ? $t('releaseToRefresh') : $t('pullToRefresh') }}</span>
    </div>

    <!-- Snooze Reminders Group ("Nhắc lại") on page 1 of Inbox -->
    <div v-if="props.type === 'email' && !activeSearchQuery && reminders.length > 0" class="reminders-group">
      <div class="reminders-header">
        <Icon icon="mdi:bell-ring-outline" width="15" height="15" />
        <span>{{ $t('remindersGroupTitle') }} ({{ reminders.length }})</span>
      </div>
      <div
        v-for="rem in reminders"
        :key="'rem-' + rem.emailId"
        class="reminder-row"
        :class="{ 'is-unread': isUnread(rem) }"
        @click="jumpDetails(rem)"
      >
        <span class="unread-indicator" v-if="isUnread(rem)" aria-hidden="true" />
        <div class="reminder-main">
          <span class="reminder-sender">{{ rem.name || rem.sendEmail }}</span>
          <span class="reminder-subject">{{ rem.subject || '(' + $t('noSubject') + ')' }}</span>
        </div>
        <div class="reminder-actions" @click.stop>
          <el-tooltip :content="$t('archive')" placement="top" :show-after="300">
            <button type="button" class="icon-btn" :aria-label="$t('archive')" @click="handleArchiveRows([rem.emailId])">
              <Icon icon="mdi:archive-arrow-down-outline" width="16" height="16" />
            </button>
          </el-tooltip>
          <el-tooltip :content="$t('snooze')" placement="top" :show-after="300">
            <button type="button" class="icon-btn" :aria-label="$t('snooze')" @click="openSnoozePicker([rem.emailId])">
              <Icon icon="mdi:clock-alert-outline" width="16" height="16" />
            </button>
          </el-tooltip>
        </div>
      </div>
    </div>

    <div
      ref="scroll"
      class="scroll"
      @touchstart.passive="onPullTouchStart"
      @touchmove.passive="onPullTouchMove"
      @touchend="onPullTouchEnd"
    >
      <UseVirtualList ref="scrollbarRef"
                        @scroll="onScroll"
                        :list="list"
                        :options="{ itemHeight: itemHeight, overscan: 15 }"
                        class="virtual"
                        style="height: 100%"
                        v-if="!loading && !(firstLoad && showFirstLoading) && emailList.length > 0"
                        :key="keyCount"
        >
          <template #default="{ data: item, index: rowIdx }" >
            <div :class="['email-row', props.type, { 'is-unread': isUnread(item), 'is-read': props.showUnread && !isUnread(item), 'is-kbd-focused': focusedIndex === rowIdx }]"
                 :data-checked="item.checked"
                 @click="jumpDetails(item)"
                 @touchstart.passive="onRowTouchStart(item)"
                 @touchend="onRowTouchEnd"
                 @touchmove="onRowTouchEnd"
                 @touchcancel="onRowTouchEnd"
                 v-if="!item.expand"
                 :key="item.emailId"
                 @contextmenu="handleContextmenu($event, item)"
                 :style="item.rightChecked ? 'background: var(--el-fill-color-light)' : ''"
            >
              <span class="unread-indicator" v-if="isUnread(item)" aria-hidden="true" />
              <div class="row-checkbox-wrap" @click.stop>
                <el-checkbox :class="props.type === 'all-email' ? 'all-email-checkbox' : 'checkbox'"
                             v-model="item.checked"></el-checkbox>
              </div>
              <div class="pc-star" v-if="showStar" @click.stop>
                <el-tooltip :content="item.isStar ? $t('unstar') : $t('star')" placement="top" :show-after="300">
                  <button
                      type="button"
                      class="icon-btn star-btn"
                      :aria-label="item.isStar ? $t('unstar') : $t('star')"
                      @click="starChange(item)"
                  >
                    <Icon v-if="item.isStar" icon="fluent-color:star-16" width="18" height="18"/>
                    <Icon v-else icon="solar:star-line-duotone" width="17" height="17"/>
                  </button>
                </el-tooltip>
              </div>
              <div v-if="!showStar"></div>
              <div class="title" :class="accountShow ? 'title-column' : 'title-column'">

                <div class="email-sender" :style="showStatus ? 'gap: 10px;' : ''">
                  <div class="email-status" v-if="showStatus">
                    <el-tooltip effect="dark" :content="item.statusIcon.content">
                      <Icon :icon="item.statusIcon.icon" :style="`color: ${item.statusIcon.color}`" width="20" height="20"/>
                    </el-tooltip>
                    <div class="del-status" v-if="item.isDel">
                      <el-tooltip effect="dark" :content="item.isDelContent">
                        <Icon class="icon" icon="mdi:email-remove" width="20" height="20"/>
                      </el-tooltip>
                    </div>
                  </div>
                  <div v-else></div>
                  <span class="name">
                    <span class="name-inner">
                      <span class="name-text">
                        <slot name="name" :email="item">
                          <template v-if="activeSearchQuery">
                            <template v-for="(seg, idx) in highlightSegments(item.name, activeSearchQuery)" :key="idx">
                              <mark v-if="seg.match" class="search-mark">{{ seg.text }}</mark>
                              <template v-else>{{ seg.text }}</template>
                            </template>
                          </template>
                          <template v-else>{{ item.name }}</template>
                        </slot>
                      </span>
                      <span v-if="item.threadCount > 1" class="thread-count-badge">{{ item.threadCount }}</span>
                    </span>
                    <span>
                      <Icon v-if="item.isStar" icon="fluent-color:star-16" width="16" height="16"/>
                    </span>
                  </span>
                  <span class="phone-time">{{ item.formatCreateTime }}</span>
                </div>
                <div>
                  <div class="email-text">
                    <span class="email-subject">
                      <span v-if="item.code" class="code-tag" @click.stop="copyCode(item.code)">[{{ t('codeLabel') }}{{ item.code }}]</span>
                      <span v-if="item.labels && item.labels.length > 0" class="row-label-chips">
                        <span
                            v-for="lbl in item.labels.slice(0, 3)"
                            :key="lbl.labelId"
                            class="row-label-chip"
                            :style="getLabelColorStyle(lbl.color)"
                            :title="lbl.name"
                        >{{ lbl.name }}</span>
                        <span v-if="item.labels.length > 3" class="row-label-more row-label-more-desktop">+{{ item.labels.length - 3 }}</span>
                        <span v-if="item.labels.length > 1" class="row-label-more row-label-more-mobile">+{{ item.labels.length - 1 }}</span>
                      </span>
                      <span class="subject-text">
                        <slot name="subject" :email="item" >
                          <template v-if="activeSearchQuery">
                            <template v-for="(seg, idx) in highlightSegments(item.subject || '', activeSearchQuery)" :key="idx">
                              <mark v-if="seg.match" class="search-mark">{{ seg.text }}</mark>
                              <template v-else>{{ seg.text }}</template>
                            </template>
                          </template>
                          <template v-else>{{ item.subject || '\u200B' }}</template>
                        </slot>
                      </span>
                    </span>
                    <span class="email-content">
                      <template v-if="activeSearchQuery">
                        <template v-for="(seg, idx) in highlightSegments(item.formatText || '', activeSearchQuery)" :key="idx">
                          <mark v-if="seg.match" class="search-mark">{{ seg.text }}</mark>
                          <template v-else>{{ seg.text }}</template>
                        </template>
                      </template>
                      <template v-else>{{ item.formatText || '\u200B' }}</template>
                    </span>
                  </div>
                  <div class="user-info" v-if="showUserInfo">
                    <div class="user">
                      <span>
                        <Icon icon="mynaui:user" width="20" height="20"/>
                      </span>
                      <span>{{ item.userEmail }}</span>
                    </div>
                    <div class="account">
                      <span>
                        <Icon icon="mdi-light:email" width="20" height="20"/>
                      </span>
                      <span>{{ item.type === 0 ? item.toEmail : item.sendEmail }}</span>
                    </div>
                  </div>
                </div>
              </div>
              <div class="email-right" :style="showUserInfo ? 'align-self: start;':''">
                <span class="email-time">{{ item.formatCreateTime }}</span>
                <div class="row-quick-actions" @click.stop>
                  <template v-if="props.type === 'trash'">
                    <el-tooltip :content="$t('restore')" placement="top" :show-after="300">
                      <button
                          type="button"
                          class="icon-btn"
                          :aria-label="$t('restore')"
                          @click="emit('restore-row', [item.emailId])"
                      >
                        <Icon icon="mdi:restore" width="18" height="18"/>
                      </button>
                    </el-tooltip>
                    <el-tooltip v-if="hasPerm('email:delete')" :content="$t('permanentDelete')" placement="top" :show-after="300">
                      <button
                          type="button"
                          class="icon-btn"
                          :aria-label="$t('permanentDelete')"
                          @click="emit('permanent-delete-row', [item.emailId])"
                      >
                        <Icon icon="uiw:delete" width="15" height="15"/>
                      </button>
                    </el-tooltip>
                  </template>
                  <template v-else-if="props.type === 'spam'">
                    <el-tooltip :content="$t('notSpam')" placement="top" :show-after="300">
                      <button
                          type="button"
                          class="icon-btn"
                          :aria-label="$t('notSpam')"
                          @click="emit('not-spam-row', [item.emailId])"
                      >
                        <Icon icon="mdi:shield-check-outline" width="18" height="18"/>
                      </button>
                    </el-tooltip>
                    <el-tooltip v-if="canDeleteRow" :content="$t('delete')" placement="top" :show-after="300">
                      <button
                          type="button"
                          class="icon-btn"
                          :aria-label="$t('delete')"
                          @click="quickDelete(item)"
                      >
                        <Icon icon="uiw:delete" width="15" height="15"/>
                      </button>
                    </el-tooltip>
                  </template>
                  <template v-else-if="props.type === 'scheduled'">
                    <el-tooltip :content="$t('cancelSchedule')" placement="top" :show-after="300">
                      <button
                          type="button"
                          class="icon-btn"
                          :aria-label="$t('cancelSchedule')"
                          @click="emit('cancel-scheduled-row', [item.emailId])"
                      >
                        <Icon icon="mdi:clock-remove-outline" width="18" height="18"/>
                      </button>
                    </el-tooltip>
                  </template>
                  <template v-else-if="props.type === 'archive'">
                    <el-tooltip :content="$t('moveToInbox')" placement="top" :show-after="300">
                      <button type="button" class="icon-btn" :aria-label="$t('moveToInbox')" @click="handleUnarchiveRows([item.emailId])">
                        <Icon icon="mdi:inbox-arrow-down-outline" width="18" height="18"/>
                      </button>
                    </el-tooltip>
                    <el-tooltip v-if="canDeleteRow" :content="$t('delete')" placement="top" :show-after="300">
                      <button type="button" class="icon-btn" :aria-label="$t('delete')" @click="quickDelete(item)">
                        <Icon icon="uiw:delete" width="15" height="15"/>
                      </button>
                    </el-tooltip>
                  </template>
                  <template v-else-if="props.type === 'snoozed'">
                    <el-tooltip :content="$t('unsnooze')" placement="top" :show-after="300">
                      <button type="button" class="icon-btn" :aria-label="$t('unsnooze')" @click="handleUnsnoozeRows([item.emailId])">
                        <Icon icon="mdi:clock-remove-outline" width="18" height="18"/>
                      </button>
                    </el-tooltip>
                  </template>
                  <template v-else>
                    <el-tooltip v-if="canArchive" :content="$t('archive')" placement="top" :show-after="300">
                      <button type="button" class="icon-btn" :aria-label="$t('archive')" @click="handleArchiveRows([item.emailId])">
                        <Icon icon="mdi:archive-arrow-down-outline" width="17" height="17"/>
                      </button>
                    </el-tooltip>
                    <el-tooltip v-if="canSnooze" :content="$t('snooze')" placement="top" :show-after="300">
                      <button type="button" class="icon-btn" :aria-label="$t('snooze')" @click="openSnoozePicker([item.emailId])">
                        <Icon icon="mdi:clock-alert-outline" width="17" height="17"/>
                      </button>
                    </el-tooltip>
                    <el-tooltip
                        v-if="showStar && (allowStar || item.isStar)"
                        :content="item.isStar ? $t('unstar') : $t('star')"
                        placement="top"
                        :show-after="300"
                    >
                      <button
                          type="button"
                          class="icon-btn"
                          :aria-label="item.isStar ? $t('unstar') : $t('star')"
                          @click="starChange(item)"
                      >
                        <Icon v-if="item.isStar" icon="fluent-color:star-16" width="18" height="18"/>
                        <Icon v-else icon="solar:star-line-duotone" width="17" height="17"/>
                      </button>
                    </el-tooltip>
                    <el-tooltip
                        v-if="showUnread && (item.unread === EmailUnreadEnum.UNREAD || props.emailUnread || props.allowBatch)"
                        :content="item.unread === EmailUnreadEnum.UNREAD ? $t('markAsRead') : $t('markAsUnread')"
                        placement="top"
                        :show-after="300"
                    >
                      <button
                          type="button"
                          class="icon-btn"
                          :aria-label="item.unread === EmailUnreadEnum.UNREAD ? $t('markAsRead') : $t('markAsUnread')"
                          @click="toggleRowRead(item)"
                      >
                        <Icon v-if="item.unread === EmailUnreadEnum.UNREAD" icon="fluent:mail-read-20-regular" width="19" height="19"/>
                        <Icon v-else icon="fluent:mail-unread-20-regular" width="19" height="19"/>
                      </button>
                    </el-tooltip>
                    <el-tooltip
                        v-if="canDeleteRow"
                        :content="$t('delete')"
                        placement="top"
                        :show-after="300"
                    >
                      <button
                          type="button"
                          class="icon-btn"
                          :aria-label="$t('delete')"
                          @click="quickDelete(item)"
                      >
                        <Icon icon="uiw:delete" width="15" height="15"/>
                      </button>
                    </el-tooltip>
                  </template>
                </div>
              </div>
            </div>
            <skeletonBlock v-else-if="item.expand === 'loading'"
                           :rows="1"
                           :showStar="showStar"
                           :accountShow="accountShow"
                           :showStatus="showStatus"
                           :showUserInfo="showUserInfo"
                           :type="type"/>
            <div class="noLoading" v-else-if="item.expand === 'noMoreData'">
              <div>{{ $t('noMoreData') }}</div>
            </div>
          </template>
        </UseVirtualList>
      <skeletonBlock v-if="(firstLoad && showFirstLoading) || loading"
                       :rows="6"
                       :showStar="showStar"
                       :accountShow="accountShow"
                       :showStatus="showStatus"
                       :showUserInfo="showUserInfo"
                       :type="type"/>
      <div class="empty" v-if="noLoading && emailList.length === 0 && !loading && !(firstLoad && showFirstLoading)">
        <EmptyState
            :icon="activeSearchQuery ? 'iconoir:search' : emptyIcon"
            :title="activeSearchQuery ? $t('noSearchResults') : emptyTitleText"
            :description="activeSearchQuery ? $t('noSearchResultsDesc') : emptyDescText"
        />
      </div>
    </div>
    <el-dropdown
        ref="dropdownRef"
        @visible-change="visibleChange"
        :virtual-ref="triggerRef"
        :show-arrow="false"
        :popper-options="{
      modifiers: [{ name: 'offset', options: { offset: [0, 0] } }],
    }"
        virtual-triggering
        trigger="contextmenu"
        placement="bottom-start"
    >
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item v-if="rightClickEmail.code" @click="copyCode(rightClickEmail.code)" >
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="fluent-color:clipboard-24" width="20" height="20" />
                <span>{{t('copyCode')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="['email'].includes(props.type) && rightClickEmail.unread === EmailUnreadEnum.UNREAD" @click="emailRead(rightClickEmail.emailId)" >
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="fluent:mail-read-20-regular" width="20" height="20" />
                <span>{{t('markAsRead')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="['email'].includes(props.type) && rightClickEmail.unread !== EmailUnreadEnum.UNREAD && (props.emailUnread || props.allowBatch)" @click="toggleRowRead(rightClickEmail)" >
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="fluent:mail-unread-20-regular" width="20" height="20" />
                <span>{{t('markAsUnread')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="['email','star'].includes(props.type)" @click="openReply(rightClickEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="la:reply" width="20" height="20"  />
                <span>{{t('reply')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="['email','send', 'star'].includes(props.type)" @click="openForward(rightClickEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="iconoir:arrow-up-right" width="19" height="19"  />
                <span>{{t('forward')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="['email','send', 'star'].includes(props.type)" @click="starChange(rightClickEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="solar:star-line-duotone" width="19" height="19"/>
                <span>{{ rightClickEmail.isStar ? t('unstar') : t('star') }}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="allowSpam && props.type === 'email'" @click="emitMarkSpam([rightClickEmail.emailId])">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="mdi:alert-octagon-outline" width="19" height="19"/>
                <span>{{t('reportSpam')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="props.type === 'spam'" @click="emit('not-spam-row', [rightClickEmail.emailId])">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="mdi:shield-check-outline" width="19" height="19"/>
                <span>{{t('notSpam')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="props.type === 'trash'" @click="emit('restore-row', [rightClickEmail.emailId])">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="mdi:restore" width="19" height="19"/>
                <span>{{t('restore')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="props.type === 'trash' && hasPerm('email:delete')" @click="emit('permanent-delete-row', [rightClickEmail.emailId])">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="uiw:delete" width="16" height="20" style="margin-left: 1px;margin-right: 3px" />
                <span>{{t('permanentDelete')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="props.type === 'all-email'" @click="handleSearch('user', rightClickEmail.userEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="iconoir:search" width="20" height="20" />
                <span>{{t('searchUser')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="props.type === 'all-email' " @click="handleSearch('account', rightClickEmail.toEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="iconoir:search" width="20" height="20" />
                <span>{{t('searchEmail')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="props.type === 'all-email' " @click="handleSearch('name', rightClickEmail.name)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="iconoir:search" width="20" height="20" />
                <span>{{t('searchSender')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="props.type === 'scheduled'" @click="emit('cancel-scheduled-row', [rightClickEmail.emailId])">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="mdi:clock-remove-outline" width="19" height="19"/>
                <span>{{t('cancelSchedule')}}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="props.type !== 'trash' && props.type !== 'scheduled' && canDeleteRow" @click="rightDelete(rightClickEmail.emailId)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="uiw:delete" width="16" height="20" style="margin-left: 1px;margin-right: 3px" />
                <span>{{t('delete')}}</span>
              </div>
            </template>
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
    <SnoozeDialog ref="snoozeDialogRef" @confirm="onSnoozeConfirm" />
  </div>
</template>

<script setup>
import {Icon} from "@iconify/vue";
import skeletonBlock from "@/components/email-scroll/skeleton/index.vue"
import EmptyState from "@/components/empty-state/index.vue"
import LabelPicker from "@/components/label-picker/index.vue"
import SnoozeDialog from "@/components/snooze-dialog/index.vue"
import { getLabelColorStyle, useLabelStore } from "@/store/label.js"
import {computed, onActivated, reactive, ref, watch, nextTick, onMounted, onUnmounted } from "vue";
import {useEmailStore} from "@/store/email.js";
import {useUiStore} from "@/store/ui.js";
import {useSettingStore} from "@/store/setting.js";
import {hasPerm} from "@/perm/perm.js";
import {sleep} from "@/utils/time-utils.js"
import {fromNow, formatDetailDate} from "@/utils/day.js";
import {useI18n} from "vue-i18n";
import {EmailUnreadEnum} from "@/enums/email-enum.js";
import {emailBatch, emailArchive, emailUnarchive, emailSnooze, emailUnsnooze, emailSearch} from "@/request/email.js";
import { UseVirtualList } from '@vueuse/components'
import { useScroll } from '@vueuse/core'

const props = defineProps({
  getEmailList: Function,
  emailDelete: Function,
  emailRead: Function,
  emailUnread: Function,
  starAdd: Function,
  starCancel: Function,
  cancelSuccess: Function,
  starSuccess: Function,
  actionLeft: {
    type: String,
    default: '0'
  },
  timeSort: {
    type: Number,
    default: 0,
  },
  showStatus: {
    type: Boolean,
    default: false
  },
  showAccountIcon: {
    type: Boolean,
    default: true,
  },
  showUserInfo: {
    type: Boolean,
    default: false
  },
  showStar: {
    type: Boolean,
    default: true
  },
  allowStar: {
    type: Boolean,
    default: true
  },
  type: {
    type: String,
    default: 'email'
  },
  showFirstLoading: {
    type: Boolean,
    default: true
  },
  showUnread: {
    type: Boolean,
    default: false
  },
  emptyIcon: {
    type: String,
    default: 'mdi:email-outline'
  },
  emptyTitle: {
    type: String,
    default: ''
  },
  emptyDescription: {
    type: String,
    default: ''
  },
  allowBatch: {
    type: Boolean,
    default: false
  },
  allowSpam: {
    type: Boolean,
    default: false
  },
  searchable: {
    type: Boolean,
    default: false
  },
  searchFn: Function,
  hideDefaultDelete: {
    type: Boolean,
    default: false
  },
  threadMode: {
    type: Boolean,
    default: false
  },
  enableBatch: {
    type: Boolean,
    default: false
  },
  enableSearch: {
    type: Boolean,
    default: false
  },
  searchFolder: {
    type: String,
    default: ''
  },
  showArchive: {
    type: Boolean,
    default: null
  },
  showUnarchive: {
    type: Boolean,
    default: false
  },
  showSnooze: {
    type: Boolean,
    default: null
  },
  showUnsnooze: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['jump', 'refresh-before', 'delete-draft', 'right-search', 'mark-spam', 'restore-row', 'permanent-delete-row', 'not-spam-row', 'cancel-scheduled-row'])
const {t} = useI18n()
const settingStore = useSettingStore()
const uiStore = useUiStore();
const emailStore = useEmailStore();
const loading = ref(false);
const followLoading = ref(false);
const noLoading = ref(false);
const emailList = reactive([])
const expandList = reactive([])
const total = ref(0);
const checkAll = ref(false);
const isIndeterminate = ref(false);
const scroll = ref(null)
const firstLoad = ref(true)
let scrollTop = 0
const latestEmail = ref(null)
const scrollbarRef = ref(null)
let reqLock = false
let isMobile = ref(innerWidth < 992)
let skeletonRows = 6
let longPressTimer = null
let longPressTriggered = false
const timePaddingRight = ref('');
const keyCount = ref(0);
const dropdownRef = ref(null);
const dropdownCloseLock = ref(false);
const dropdownShow = ref(false);
const rightClickEmail = ref({});
const checkedEmailCount = ref(0);
const hasSelection = computed(() => checkedEmailCount.value > 0);
const searchInput = ref('');
const activeSearchQuery = ref('');
const searchNextCursor = ref(0);
let searchDebounceTimer = null;
const effectiveThreadMode = computed(() => props.threadMode && !activeSearchQuery.value);
const effectiveAllowBatch = computed(() => props.allowBatch || props.enableBatch);
const effectiveSearchable = computed(() => props.searchable || props.enableSearch);
const canArchive = computed(() => props.showArchive !== null ? props.showArchive : props.type === 'email');
const canSnooze = computed(() => props.showSnooze !== null ? props.showSnooze : props.type === 'email');
const reminders = ref([]);
const snoozeDialogRef = ref(null);
const searchInputRef = ref(null);
const batchLabelPickerRef = ref(null);
const focusedIndex = ref(-1);
const pullDistance = ref(0);
let pullStartY = 0;
let pullTracking = false;
const canDeleteRow = computed(() => props.type === 'draft' || hasPerm('email:delete') || (props.type === 'all-email' && hasPerm('all-email:delete')));
const emptyTitleText = computed(() => props.emptyTitle || t('noMessagesFound'));
const emptyDescText = computed(() => {
  if (props.emptyDescription) return props.emptyDescription;
  if (props.type === 'email') return t('emptyInboxSub');
  return '';
});
let timer = null
const position = ref(
    DOMRect.fromRect({
      x: 0,
      y: 0,
    })
)

const triggerRef = ref({
  getBoundingClientRect() {
    return position.value;
  }
})

const queryParam = reactive({
  size: 50
});

defineExpose({
  refreshList,
  deleteEmail,
  addItem,
  handleList,
  clearSelection,
  clearSearch,
  emailList,
  firstLoad,
  latestEmail,
  noLoading,
  total
})

onActivated(() => {
  requestAnimationFrame(() => {
    const index = scrollTop / itemHeight.value
    scrollbarRef.value?.scrollTo(index);
  })
})

function handleResize() {
  isMobile.value = innerWidth < 992
}

function handleWheel() {
  if (dropdownShow.value) {
    dropdownRef.value?.handleClose();
  }
}

onMounted(() => {
  window.addEventListener('resize', handleResize);
  window.addEventListener('wheel', handleWheel);
  window.addEventListener('cloudmail:shortcut', onShortcutEvent);
  timer = setInterval(() => {
    emailList.forEach(email => {
      email.formatCreateTime = props.type === 'scheduled' && email.sendAt
        ? formatDetailDate(email.sendAt)
        : fromNow(email.createTime);
    })
  }, 1000 * 60);
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize);
  window.removeEventListener('wheel', handleWheel);
  window.removeEventListener('cloudmail:shortcut', onShortcutEvent);
  clearTimeout(longPressTimer);
  clearTimeout(searchDebounceTimer);
  clearInterval(timer)
})

function syncAppBadge(unreadCount) {
  const n = Math.max(0, Number(unreadCount || 0));
  emailStore.inboxUnreadCount = n;
  try {
    if (n > 0 && typeof navigator?.setAppBadge === 'function') {
      navigator.setAppBadge(n).catch(() => {});
    } else if (n === 0 && typeof navigator?.clearAppBadge === 'function') {
      navigator.clearAppBadge().catch(() => {});
    }
  } catch (_) {}
}

async function handleArchiveRows(ids) {
  if (!ids || ids.length === 0) return;
  await emailArchive(ids, effectiveThreadMode.value);
  ElMessage({ message: t('archivedMsg'), type: 'success', plain: true });
  clearSelection();
  reminders.value = reminders.value.filter(r => !ids.includes(r.emailId));
  deleteEmail(ids);
  emailStore.archiveScroll?.refreshList?.();
}

async function handleUnarchiveRows(ids) {
  if (!ids || ids.length === 0) return;
  await emailUnarchive(ids, effectiveThreadMode.value);
  ElMessage({ message: t('movedToInboxMsg'), type: 'success', plain: true });
  clearSelection();
  deleteEmail(ids);
  emailStore.emailScroll?.refreshList?.();
}

function openSnoozePicker(ids) {
  if (!ids || ids.length === 0) return;
  snoozeDialogRef.value?.open?.(ids);
}

async function onSnoozeConfirm({ snoozeUntil, payload }) {
  const ids = Array.isArray(payload) ? payload : [];
  if (ids.length === 0) return;
  await emailSnooze(ids, snoozeUntil, effectiveThreadMode.value);
  ElMessage({ message: t('snoozedMsg'), type: 'success', plain: true });
  clearSelection();
  reminders.value = reminders.value.filter(r => !ids.includes(r.emailId));
  deleteEmail(ids);
  emailStore.snoozedScroll?.refreshList?.();
}

async function handleUnsnoozeRows(ids) {
  if (!ids || ids.length === 0) return;
  await emailUnsnooze(ids, effectiveThreadMode.value);
  ElMessage({ message: t('unsnoozedMsg'), type: 'success', plain: true });
  clearSelection();
  deleteEmail(ids);
  emailStore.emailScroll?.refreshList?.();
}

// Pull-to-refresh on touch devices
function onPullTouchStart(e) {
  const el = scroll.value?.querySelector?.('.virtual') || scroll.value;
  if (!el || el.scrollTop > 2) {
    pullTracking = false;
    return;
  }
  pullTracking = true;
  pullStartY = e.touches?.[0]?.clientY || 0;
  pullDistance.value = 0;
}

function onPullTouchMove(e) {
  if (!pullTracking) return;
  const currentY = e.touches?.[0]?.clientY || 0;
  const dy = currentY - pullStartY;
  if (dy > 8) {
    pullDistance.value = Math.min(72, Math.round((dy - 8) * 0.55));
  } else {
    pullDistance.value = 0;
  }
}

function onPullTouchEnd() {
  if (pullTracking && pullDistance.value >= 48) {
    refresh();
  }
  pullTracking = false;
  pullDistance.value = 0;
}

// Keyboard shortcuts handler when this list is active/visible
function onShortcutEvent(ev) {
  if (!scroll.value || scroll.value.offsetParent === null) return;
  const action = ev?.detail?.action;
  if (!action) return;

  if (action === 'focus-search') {
    searchInputRef.value?.focus?.();
    return;
  }
  if (emailList.length === 0) return;

  if (action === 'next') {
    focusedIndex.value = Math.min(emailList.length - 1, focusedIndex.value + 1);
    return;
  }
  if (action === 'prev') {
    focusedIndex.value = Math.max(0, focusedIndex.value <= 0 ? 0 : focusedIndex.value - 1);
    return;
  }

  const targetIds = getSelectedMailsIds();
  const focusedItem = focusedIndex.value >= 0 ? emailList[focusedIndex.value] : emailList[0];
  const ids = targetIds.length > 0 ? targetIds : (focusedItem ? [focusedItem.emailId] : []);

  if (action === 'open' && focusedItem) {
    jumpDetails(focusedItem);
  } else if (action === 'select' && focusedItem) {
    focusedItem.checked = !focusedItem.checked;
  } else if (action === 'star' && focusedItem && props.showStar) {
    starChange(focusedItem);
  } else if (action === 'archive' && canArchive.value && ids.length > 0) {
    handleArchiveRows(ids);
  } else if (action === 'snooze' && canSnooze.value && ids.length > 0) {
    openSnoozePicker(ids);
  } else if (action === 'spam' && props.allowSpam && ids.length > 0) {
    emitMarkSpam(ids);
  } else if (action === 'delete' && canDeleteRow.value && ids.length > 0) {
    if (targetIds.length > 0) handleDelete();
    else if (focusedItem) quickDelete(focusedItem);
  } else if (action === 'mark-read' && props.showUnread && ids.length > 0) {
    if (effectiveAllowBatch.value) {
      emailBatch(ids, 'read', effectiveThreadMode.value).then(() => {
        localRead(ids);
        clearSelection();
      });
    } else if (props.emailRead) {
      props.emailRead(ids, effectiveThreadMode.value);
      localRead(ids);
    }
  } else if (action === 'mark-unread' && props.showUnread && ids.length > 0 && effectiveAllowBatch.value) {
    emailBatch(ids, 'unread', effectiveThreadMode.value).then(() => {
      ids.forEach(id => {
        const idx = emailList.findIndex(m => m.emailId === id);
        if (idx > -1) emailList[idx].unread = EmailUnreadEnum.UNREAD;
      });
      clearSelection();
    });
  } else if (action === 'label' && focusedItem && targetIds.length === 0) {
    focusedItem.checked = true;
    nextTick(() => {
      const btn = batchLabelPickerRef.value?.$el?.querySelector?.('button');
      btn?.click?.();
    });
  }
}

watch(searchInput, (val) => {
  clearTimeout(searchDebounceTimer);
  const trimmed = String(val || '').trim();
  if (!trimmed && !activeSearchQuery.value) {
    return;
  }
  searchDebounceTimer = setTimeout(() => {
    if (trimmed !== activeSearchQuery.value) {
      activeSearchQuery.value = trimmed;
      searchNextCursor.value = 0;
      refreshList();
    }
  }, 300);
});

function clearSearch() {
  clearTimeout(searchDebounceTimer);
  searchInput.value = '';
  if (activeSearchQuery.value) {
    activeSearchQuery.value = '';
    searchNextCursor.value = 0;
    refreshList();
  }
}

function clearSelection() {
  emailList.forEach(item => {
    item.checked = false;
  });
  checkAll.value = false;
  isIndeterminate.value = false;
  checkedEmailCount.value = 0;
}

function emitMarkSpam(ids) {
  if (!ids || ids.length === 0) return;
  emit('mark-spam', ids, effectiveThreadMode.value);
}

function highlightSegments(text, query) {
  const str = String(text || '');
  if (!str || !query) {
    return [{ text: str, match: false }];
  }
  const tokens = query
    .trim()
    .split(/\s+/)
    .map(tok => tok.replace(/"/g, '').trim())
    .filter(Boolean)
    .map(tok => tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (tokens.length === 0) {
    return [{ text: str, match: false }];
  }
  const regex = new RegExp(`(${tokens.join('|')})`, 'gi');
  const parts = str.split(regex);
  return parts
    .filter(part => part.length > 0)
    .map(part => {
      regex.lastIndex = 0;
      return {
        text: part,
        match: regex.test(part)
      };
    });
}

async function handleBatchAction(action) {
  const ids = getSelectedMailsIds();
  if (ids.length === 0) return;
  const expand = effectiveThreadMode.value && !['star', 'unstar'].includes(action);
  try {
    await emailBatch(ids, action, expand);
    if (action === 'read') {
      ids.forEach(id => {
        const row = emailList.find(e => e.emailId === id);
        if (row) row.unread = EmailUnreadEnum.READ;
      });
    } else if (action === 'unread') {
      ids.forEach(id => {
        const row = emailList.find(e => e.emailId === id);
        if (row) row.unread = EmailUnreadEnum.UNREAD;
      });
    } else if (action === 'star') {
      ids.forEach(id => {
        const row = emailList.find(e => e.emailId === id);
        if (row) {
          row.isStar = 1;
          props.starSuccess?.(row);
        }
      });
    } else if (action === 'unstar') {
      ids.forEach(id => {
        const row = emailList.find(e => e.emailId === id);
        if (row) {
          row.isStar = 0;
          props.cancelSuccess?.(row);
        }
      });
    }
    clearSelection();
  } catch (e) {
    console.error(e);
  }
}

getEmailList()

function onScroll(e) {
  scrollTop = e.target.scrollTop;
}

const { arrivedState } = useScroll(scrollbarRef, {
  offset: { bottom: 1200 }
})


const list = computed(() => {
  return [...emailList, ...expandList]
})

const itemHeight = computed(() => {
    if (props.type === 'all-email') {
      return isMobile.value ? 132 : 65;
    } else  {
      return isMobile.value ? 83 : 48;
    }
})

watch(emailList, () => {
  updateHasScrollbar();
})

watch(scrollbarRef, () => {
  updateHasScrollbar();
})

// 强制刷新 (itemHeight 更改后虚拟滚动列表不会自己更新)
watch(itemHeight, () => {
  keyCount.value ++
})

watch(followLoading, (isFollowLoading) => {
  if (isFollowLoading) {
    expandList.push({
      emailId: 0,
      expand: 'loading'
    })
  } else {
    const index = expandList.findIndex(item => item.expand === 'loading')
    expandList.splice(index, 1);
  }
});

watch(noLoading, (isNoLoading) => {
  if (isNoLoading) {
    expandList.push({
      emailId: 0,
      expand: 'noMoreData'
    })
  } else {
    const index = expandList.findIndex(item => item.expand === 'noMoreData')
    expandList.splice(index, 1);
  }
})


// 监听是否到达底部
watch(() => arrivedState.bottom, (isBottom) => {
  if (isBottom && !loading.value) {
    loadData();
  }
});

watch(
    () => emailList.map(item => item.checked),
    () => {
      if (emailList.length > 0) {
        updateCheckStatus();
      } else {
        checkedEmailCount.value = 0;
        checkAll.value = false;
        isIndeterminate.value = false;
      }
    },
    {deep: true}
);


watch(() => emailStore.deleteIds, () => {
  if (emailStore.deleteIds) {
    deleteEmail(emailStore.deleteIds)
  }
})

watch(() => emailStore.cancelStarEmailId, () => {
  emailList.forEach(email => {
    if (email.emailId === emailStore.cancelStarEmailId) {
      email.isStar = 0
    }
  })
})

watch(() => emailStore.addStarEmailId, () => {
  emailList.forEach(email => {
    if (email.emailId === emailStore.addStarEmailId) {
      email.isStar = 1
    }
  })
})

function isUnread(item) {
  return props.showUnread && item.unread === EmailUnreadEnum.UNREAD;
}

function onRowTouchStart(item) {
  if (!isMobile.value) return;
  longPressTriggered = false;
  clearTimeout(longPressTimer);
  longPressTimer = setTimeout(() => {
    longPressTriggered = true;
    item.checked = !item.checked;
  }, 450);
}

function onRowTouchEnd() {
  clearTimeout(longPressTimer);
}

function toggleRowRead(item) {
  if (item.unread === EmailUnreadEnum.UNREAD) {
    emailRead(item.emailId);
  } else if (props.emailUnread) {
    props.emailUnread([item.emailId], effectiveThreadMode.value);
    item.unread = EmailUnreadEnum.UNREAD;
  } else if (props.allowBatch) {
    emailBatch([item.emailId], 'unread', effectiveThreadMode.value).then(() => {
      item.unread = EmailUnreadEnum.UNREAD;
    }).catch(console.error);
  }
}

function quickDelete(item) {
  if (props.type === 'draft') {
    emit('delete-draft', [item.draftId]);
    return;
  }
  rightDelete(item.emailId);
}

function openReply(email) {
  uiStore.writerRef.openReply(email)
}

function openForward(email) {
  uiStore.writerRef.openForward(email)
}

function visibleChange(e) {
  dropdownShow.value = e;
  dropdownCloseLock.value = true;
  setTimeout(() => {
    dropdownCloseLock.value = false;
  },1500)

  if (!e && rightClickEmail.value.rightChecked) {
    rightClickEmail.value.rightChecked = false
  }
}

const handleContextmenu = (event, email) => {

  if (props.type === 'draft') {
    return
  }

  if (rightClickEmail.value.rightChecked) {
    rightClickEmail.value.rightChecked = false
  }

  const { clientX, clientY } = event
  position.value = DOMRect.fromRect({
    x: clientX,
    y: clientY,
  })
  event.preventDefault();
  dropdownRef.value?.handleOpen();

  rightClickEmail.value = email;
  rightClickEmail.value.rightChecked = true
}

function updateHasScrollbar() {
  nextTick(() => {
    const doc = document.querySelector('.virtual');
    if (doc) {
      if (doc.scrollHeight > doc.clientHeight) {
        timePaddingRight.value = '5px';
      } else {
        timePaddingRight.value = '15px'
      }
    }
  })
}

function getSkeletonRows() {
  if (emailList.length > 20) return skeletonRows = 20
  if (emailList.length === 0) return skeletonRows = 1
  skeletonRows = emailList.length
}

const accountShow = computed(() => {
  return uiStore.accountShow && settingStore.settings.manyEmail === 0
})

function htmlToText(email) {
  if (email.content) {

    // Parse in an inert document: untrusted email HTML must not load resources or run handlers
    const doc = new DOMParser().parseFromString(String(email.content), 'text/html');

    const scriptsAndStyles = doc.querySelectorAll('script, style, title');
    scriptsAndStyles.forEach(el => el.remove());
    let text = doc.body?.textContent || '';
    text = text.replace(/\s+/g, ' ').trim();
    return cleanSpace(text)
  }

  if (email.text) {
    return cleanSpace(email.text)
  } else {
    return ''
  }

}

function cleanSpace(text) {
  return text
      .replace(/[\u200B-\u200F\uFEFF\u034F\u200B-\u200F\u00A0\u3000\u00AD]/g, '')// 移除零宽空格
      .replace(/\s+/g, ' ')                   // 多空白合并成一个空格
      .trim();
}

function starChange(email) {

  if (!email.isStar) {

    if (!props.allowStar) return;

    email.isStar = 1;
    props.starAdd(email.emailId).then(() => {
      email.isStar = 1;
      props.starSuccess(email)
    }).catch(e => {
      console.error(e)
      email.isStar = 0
    })
  } else {

    email.isStar = 0;
    props.starCancel(email.emailId).then(() => {
      email.isStar = 0;
      props.cancelSuccess?.(email)
    }).catch(e => {
      console.error(e)
      email.isStar = 1;
    })
  }
}

function changeAccountShow() {
  uiStore.accountShow = !uiStore.accountShow;
}

const handleRead = () => {
  const emailIds = getSelectedMailsIds();
  props.emailRead(emailIds, effectiveThreadMode.value);
  localRead(emailIds);
}

function emailRead(emailId) {
  props.emailRead([emailId], effectiveThreadMode.value)
  localRead([emailId]);
}

function localRead(emailIds) {
  emailIds.forEach(emailId => {
    const index = emailList.findIndex(email => email.emailId === emailId);
    if (index > -1) {
      emailList[index].unread = EmailUnreadEnum.READ;
      emailList[index].checked = false;
    }
  })
}

function rightDelete(emailId) {

  if (props.type === 'all-email') {
    ElMessageBox.confirm(t('delOneEmailConfirm'), {
      confirmButtonText: t('confirm'),
      cancelButtonText: t('cancel'),
      type: 'warning'
    }).then(() => {
      props.emailDelete([emailId]).then(() => {
        ElMessage({
          message: t('delSuccessMsg'),
          type: 'success',
          plain: true
        })
        emailStore.deleteIds = [emailId];
      })
    })
    return;
  }
  props.emailDelete([emailId], effectiveThreadMode.value).then(() => {
    ElMessage({
      message: t('delSuccessMsg'),
      type: 'success',
      plain: true
    })
    emailStore.deleteIds = [emailId];
    emailStore.trashScroll?.refreshList?.();
  })
}

function handleSearch(type, value) {
  emit('right-search', type, value);
}

async function copyCode(code) {
  try {
    await navigator.clipboard.writeText(code);
    ElMessage({
      message: t('copySuccessMsg'),
      type: 'success',
      plain: true
    })
  } catch (err) {
    console.error(`${t('copyFailMsg')}:`, err);
    ElMessage({
      message: t('copyFailMsg'),
      type: 'error',
      plain: true
    })
  }
}

function handleDelete() {
  ElMessageBox.confirm(t('delEmailsConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {

    if (props.type === 'draft') {
      const draftIds = getSelectedDraftsIds();
      emit('delete-draft', draftIds);
      return;
    }

    const emailIds = getSelectedMailsIds();
    const delPromise = props.allowBatch
      ? emailBatch(emailIds, 'delete', effectiveThreadMode.value)
      : props.emailDelete(emailIds, effectiveThreadMode.value);
    delPromise.then(() => {
      ElMessage({
        message: t('delSuccessMsg'),
        type: 'success',
        plain: true
      })
      clearSelection();
      emailStore.deleteIds = emailIds;
      emailStore.trashScroll?.refreshList?.();
    })
  })
}

function deleteEmail(emailIds) {
  emailIds.forEach(emailId => {
    emailList.forEach((item, index) => {
      if (emailId === item.emailId) {
        emailList.splice(index, 1);
      }
    })
  })
  if (emailList.length < queryParam.size && !noLoading.value) {
    getEmailList()
  }
}

function addItem(email) {

  const existIndex = emailList.findIndex(item => item.emailId === email.emailId)

  if (existIndex > -1) {
    return false;
  }

  email.formatText = htmlToText(email);
  email.formatCreateTime = props.type === 'scheduled' && email.sendAt
    ? formatDetailDate(email.sendAt)
    : fromNow(email.createTime);

  if (props.timeSort) {
    if (noLoading.value) {
      handleList([email]);
      emailList.push(email);
    }

    if (email.emailId > latestEmail.value?.emailId) {
      latestEmail.value = email
    }

    total.value++
    return true;
  }


  const index = emailList.findIndex(item => item.emailId < email.emailId)

  if (index !== -1) {
    handleList([email]);
    emailList.splice(index, 0, email);
  } else {
    if (noLoading.value) {
      handleList([email]);
      emailList.push(email);
    }
  }

  if (email.emailId > latestEmail.value?.emailId) {
    latestEmail.value = email
  }

  total.value++
  return true;
}

function handleCheckAllChange(val) {
  emailList.forEach(item => item.checked = val);
  isIndeterminate.value = false;
}

// 获取选中的邮件列表id
function getSelectedMailsIds() {
  return emailList.filter(item => item.checked).map(item => item.emailId);
}

function getSelectedMails() {
  return emailList.filter(item => item.checked);
}

const canShowLabelPicker = computed(() =>
  !['all-email', 'draft', 'scheduled'].includes(props.type)
);

function handleLabelsUpdated() {
  clearSelection();
  refreshList();
}

function getSelectedDraftsIds() {
  return emailList.filter(item => item.checked).map(item => item.draftId);
}

function updateCheckStatus() {
  const checkedCount = emailList.filter(item => item.checked).length;
  checkedEmailCount.value = checkedCount;
  checkAll.value = checkedCount === emailList.length;
  isIndeterminate.value = checkedCount > 0 && checkedCount < emailList.length;
}

function jumpDetails(email) {

  if (longPressTriggered) {
    longPressTriggered = false;
    return;
  }

  if (dropdownShow.value) {
    dropdownRef.value.handleClose();
    return;
  }

  if (!dropdownCloseLock.value) {
    const sel = window.getSelection();
    if (sel.toString().trim()) {
      return
    }
  }
  emit('jump', email)
}


function getEmailList(refresh = false) {

  if (reqLock) return;

  let emailId = emailList.length > 0 ? emailList.at(-1).emailId : 0;

  reqLock = true

  if (!refresh) {

    if (loading.value || noLoading.value) {
      reqLock = false
      return
    }

  } else {
    getSkeletonRows()
    emailId = 0
    loading.value = true
    scrollTop = 0
  }

  if (emailList.length === 0) {
    loading.value = true
  } else {
    followLoading.value = !refresh;
  }
  let start = Date.now();

  const isSearching = Boolean(activeSearchQuery.value && (props.searchFn || props.searchFolder));
  if (refresh) {
    searchNextCursor.value = 0;
  }

  const fetchPromise = isSearching
    ? (props.searchFn
        ? props.searchFn(activeSearchQuery.value, refresh ? 0 : searchNextCursor.value, queryParam.size)
        : emailSearch(activeSearchQuery.value, 0, 1, refresh ? 0 : searchNextCursor.value, queryParam.size, 0, props.searchFolder))
    : props.getEmailList(emailId, queryParam.size);

  fetchPromise.then(async data => {
    let end = Date.now();
    let duration = end - start;
    if (duration < 300 && !emailId) {
        await sleep(300 - duration)
    }
    firstLoad.value = false

    let list = (data.list || []).map(item => ({
      ...item,
      checked: false
    }));


    if (refresh || !emailId) {
      if (refresh) emailList.length = 0;
      if (Array.isArray(data.reminders)) {
        const remCopy = data.reminders.map(item => ({ ...item, checked: false }));
        handleList(remCopy);
        reminders.value = remCopy;
      } else if (refresh) {
        reminders.value = [];
      }
      if (props.type === 'email' && !isSearching && data.unreadCount !== undefined) {
        syncAppBadge(data.unreadCount);
      }
    }

    if (!isSearching) {
      latestEmail.value = data.latestEmail
    } else {
      searchNextCursor.value = data.nextCursor || 0;
    }

    handleList(list);
    emailList.push(...list);
    if (refresh) scrollbarRef.value?.setScrollTop(0);

    if (isSearching) {
      noLoading.value = !data.nextCursor;
      followLoading.value = Boolean(data.nextCursor);
    } else {
      noLoading.value = (data.list || []).length < queryParam.size;
      followLoading.value = (data.list || []).length >= queryParam.size;
    }

    total.value = data.total;
  }).finally(() => {
    loading.value = false
    reqLock = false
  })
}

function handleList(list) {
  list.forEach(email => {
    email.formatText = htmlToText(email)
    email.formatCreateTime = props.type === 'scheduled' && email.sendAt
      ? formatDetailDate(email.sendAt)
      : fromNow(email.createTime);
    email.test = t('received')
    const statusIconMap = {
      0: { icon: 'ic:round-mark-email-read', color: 'var(--el-color-success)', content: t('received') },
      1: { icon: 'bi:send-arrow-up-fill',  color: 'var(--el-color-success)', content: t('sent') },
      2: { icon: 'bi:send-check-fill',     color: 'var(--el-color-success)', content: t('delivered') },
      3: { icon: 'bi:send-x-fill',         color: 'var(--el-color-danger)', content: t('bounced') },
      8: { icon: 'bi:send-x-fill',         color: 'var(--el-color-danger)', content: t('bounced') },
      4: { icon: 'bi:send-exclamation-fill', color: 'var(--el-color-warning)', content: t('complained') },
      5: { icon: 'bi:send-arrow-up-fill',  color: 'var(--el-color-warning)', content: t('delayed') },
      7: { icon: 'ic:round-mark-email-read', color: 'var(--el-color-warning)', content: t('noRecipient') },
      9: { icon: 'mdi:clock-outline', color: 'var(--el-color-primary)', content: t('scheduled') },
    };

    if (email.isDel) {
      email.isDelContent = t('selectDeleted');
    }
    email.statusIcon = statusIconMap[email.status];
  })
}

function refresh() {
  emit('refresh-before')
  if (props.skeleton) {
    scrollbarRef.value.setScrollTop(0)
  }
  refreshList()
}

function refreshList() {
  checkAll.value = false;
  isIndeterminate.value = false;
  getEmailList(true);
}

function loadData() {
  getEmailList()
}

</script>
<style lang="scss" scoped>

.email-container {
  display: flex;
  flex-direction: column;
  padding: 0;
  font-size: 14px;
  color: var(--el-text-color-primary);
  overflow: hidden;
  height: 100%;
}

.scroll {
  margin: 0;
  flex: 1;
  min-height: 0;
  overflow: hidden;

  .virtual {
    will-change: scroll-position;
  }

  .empty {
    display: flex;
    justify-content: center;
    align-items: center;
    height: 100%;
    width: 100%;
  }

  .noLoading {
    display: flex;
    justify-content: center;
    align-items: center;
    padding: 15px 0 0 0;
    color: var(--secondary-text-color);
  }

  .follow-loading {
    height: 60px;
    display: flex;
    justify-content: center;
    align-items: center;
  }

  .loading {
    display: flex;
    justify-content: center;
    align-items: center;
    background: var(--loadding-background);
    height: 100%;
    width: 100%;
    position: absolute;
    z-index: 1;
    top: 0;
    left: 0;
  }

  .loading-show {
    transition: all 200ms ease 200ms;
    opacity: 1;
  }

  .loading-hide {
    pointer-events: none;
    transition: var(--loading-hide-transition);
    opacity: 0;
  }
}

:deep(.email-row) {
  display: flex;
  padding: 8px 0;
  justify-content: space-between;
  box-shadow: var(--header-actions-border);
  cursor: pointer;
  align-items: center;
  position: relative;
  transition: background 0.15s ease-in-out, box-shadow 0.15s ease-in-out;
  height: 48px;
  @media (max-width: 991px) {
    height: 83px;
    padding-left: 20px;
  }

  @media (pointer: coarse) {
    /* 触屏 */
    user-select: none;
  }

  &.all-email {
    height: 65px;
    @media (max-width: 991px) {
      height: 132px;
    }
  }

  .unread-indicator {
    position: absolute;
    left: 7px;
    top: 50%;
    transform: translateY(-50%);
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--laca-accent);
    pointer-events: none;
  }

  .row-checkbox-wrap {
    display: flex;
    align-items: center;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.15s ease;

    @media (max-width: 991px) {
      width: 0;
      overflow: hidden;
      transition: width 0.15s ease, opacity 0.15s ease;
    }
  }

  &:hover .row-checkbox-wrap,
  &:focus-within .row-checkbox-wrap,
  &[data-checked="true"] .row-checkbox-wrap {
    opacity: 1;
    pointer-events: auto;
  }

  &.is-unread {
    .email-sender,
    .email-subject {
      font-weight: 600;
      color: var(--el-text-color-primary);
    }

    .email-time,
    .phone-time {
      font-weight: 600;
      color: var(--el-text-color-primary);
    }
  }

  &.is-read {
    .email-sender,
    .email-subject {
      font-weight: 400;
      color: var(--el-text-color-regular);
    }

    .email-time,
    .phone-time {
      font-weight: 400;
      color: var(--el-text-color-secondary);
    }
  }

  .user-info {
    display: flex;
    flex-wrap: wrap;
    column-gap: 10px;
    margin-top: 5px;
    margin-bottom: 2px;
    color: var(--email-scroll-content-color);
    @media (max-width: 991px) {
      flex-direction: column;
    }

    .user, .account {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      transition: all 300ms;
      line-height: 12px;
      max-width: 300px;
      min-width: 0;

      @media (max-width: 1223px) {
        max-width: 240px;
      }

      span:first-child {
        position: relative;
      }

      span:last-child {
        margin-left: 5px;
        position: relative;
        bottom: 5px;
      }
    }
  }

  .checkbox {
    display: flex;
    padding-left: 16px;
    padding-right: 10px;
    justify-content: center;
  }

  .all-email-checkbox {
    display: flex;
    padding-left: 16px;
    padding-right: 10px;
    justify-content: center;
    @media (min-width: 992px) {
      justify-content: start;
      height: 100%;
      align-self: start;
      padding-bottom: 30px;
    }
  }

  .title-column {
    @media (max-width: 991px) {
      grid-template-columns: 1fr !important;
      gap: 4px !important;
    }
  }

  .title {
    flex: 1;
    min-width: 0;
    display: grid;
    grid-template-columns: 200px 1fr;
    @media (max-width: 1200px) {
      grid-template-columns: 160px 1fr;
    }
    @media (max-width: 991px) {
      padding-right: 15px;
      grid-template-columns: 1fr;
      gap: 4px;
    }

    .email-sender {
      color: var(--el-text-color-regular);
      display: grid;
      grid-template-columns: auto 1fr auto;
      min-width: 0;

      .email-status {
        display: flex;
        flex-direction: column;
        align-content: center;
        @media (max-width: 991px) {
          flex-direction: row;
          gap: 5px;
        }
      }

      .name {
        display: grid;
        gap: 5px;
        grid-template-columns: auto 1fr;
        min-width: 0;

        > span:last-child {
          display: flex;
          align-items: center;
        }

        @media (min-width: 992px) {
          grid-template-columns: 1fr;
          > span:last-child {
            display: none;
          }
        }

        .name-inner {
          display: flex;
          align-items: center;
          gap: 6px;
          min-width: 0;
          overflow: hidden;
        }

        .name-text {
          overflow: hidden;
          white-space: nowrap;
          text-overflow: ellipsis;
          min-width: 0;
        }

        .thread-count-badge {
          flex-shrink: 0;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-width: 18px;
          height: 18px;
          padding: 0 5px;
          border-radius: 9px;
          font-size: 11px;
          font-weight: 600;
          line-height: 1;
          background: var(--el-fill-color-dark);
          color: var(--el-text-color-secondary);
        }

        .name-skeleton {
          width: 150px;
          height: 1rem;
          @media (max-width: 767px) {
            width: 130px;
          }
        }
      }

      .phone-time {
        font-weight: normal;
        font-size: 12px;
        color: var(--el-text-color-secondary);
        @media (min-width: 992px) {
          display: none;
        }
      }
    }

    .email-text-skeleton {
      .text-skeleton-one {
        width: 80%;
        height: 16px;
        @media (max-width: 991px) {
          width: 40%;
        }
        @media (max-width: 767px) {
          width: 70%;
        }
      }

      .text-skeleton-two {
        width: min(300px, 100%);
        height: 16px;
        @media (min-width: 992px) {
          display: none;
        }
        @media (max-width: 991px) {
          width: 100%;
        }
      }
    }

    .email-text {
      display: grid;
      grid-template-columns: auto 1fr;
      min-width: 0;
      @media (max-width: 991px) {
        grid-template-columns: 1fr;
      }

      .email-subject {
        display: flex;
        align-items: center;
        gap: 6px;
        overflow: hidden;
        white-space: nowrap;
        min-width: 0;
        @media (min-width: 992px) {
          padding-left: 5px;
        }
      }

      .code-tag {
        flex: 0 0 auto;
        max-width: 170px;
        height: 20px;
        line-height: 20px;
        font-size: 14px;
        color: var(--el-text-color-primary);
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        cursor: pointer;
      }

      .subject-text {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        min-width: 0;
      }

      .email-content {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        padding-left: 10px;
        color: var(--email-scroll-content-color);
        @media (max-width: 991px) {
          padding-left: 0;
          margin-top: 0;
        }
      }
    }
  }


  .email-right {
    text-align: right;
    font-size: 12px;
    white-space: nowrap;
    display: flex;
    padding-left: 12px;
    padding-right: 10px;
    align-items: center;
    justify-content: flex-end;
    min-width: 96px;
    @media (max-width: 991px) {
      display: none;
    }

    .row-quick-actions {
      display: none;
      align-items: center;
      gap: 2px;
    }
  }

  .email-right-skeleton {
    @media (max-width: 991px) {
      display: none;
    }
  }

  @media (hover: hover) and (min-width: 992px) {
    &:hover {
      background-color: var(--email-hover-background);
      z-index: 0;

      .email-right .email-time {
        display: none;
      }

      .email-right .row-quick-actions {
        display: flex;
      }
    }
  }
}

.email-container.has-selection :deep(.email-row) {
  @media (max-width: 991px) {
    padding-left: 0;
  }

  .row-checkbox-wrap {
    opacity: 1;
    pointer-events: auto;
    @media (max-width: 991px) {
      width: 42px;
    }
  }
}

.phone-star {
  display: none;
}

.pc-star {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  flex-shrink: 0;
}

@media (max-width: 991px) {
  .pc-star {
    display: none;
  }
  .phone-star {
    display: block;
    align-self: end;
    padding-right: 16px;
    padding-top: 8px;
  }
  .star-pd {
    padding-top: 6px !important;
  }
}

.email-time {
  padding-right: v-bind(timePaddingRight);
  color: var(--el-text-color-secondary);
}

:deep(.el-scrollbar__view) {
  height: 100%;
}

.header-actions {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 8px;
  padding: 5px 12px;
  min-height: 44px;
  box-shadow: var(--header-actions-border);

  &.is-selecting {
    background: var(--el-fill-color-light);
  }

  .selected-count {
    font-size: 13px;
    font-weight: 600;
    color: var(--el-text-color-primary);
    white-space: nowrap;
    margin-right: 2px;
  }

  .search-wrap {
    flex: 1;
    min-width: 0;
    max-width: 300px;
    margin-left: 4px;
    @media (max-width: 640px) {
      max-width: 100%;
    }
  }

  .search-input {
    width: 100%;
  }

  .header-left {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    position: relative;
    column-gap: 6px;
    row-gap: 6px;
    padding-left: 2px;
    min-width: 0;
    color: var(--el-text-color-primary);
  }

  .header-right {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--el-text-color-primary);

    .email-count {
      white-space: nowrap;
      font-size: 13px;
      color: var(--el-text-color-secondary);
    }
  }

  .icon {
    font-size: 18px;
    cursor: pointer;
  }
}

.del-status {
  color: var(--el-color-info);
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  bottom: 1px;
}



.right-dropdown-item {
  display: flex;
  gap: 10px;
}

:deep(.el-dropdown-menu__item:last-child) {
  padding-bottom: 10px;
}

:deep(.el-dropdown-menu__item:first-child) {
  padding-top: 10px;
}

:deep(.el-dropdown-menu__item) {
  padding-right: 14px;
  padding-left: 14px;
}

.search-mark {
  background: var(--el-color-warning-light-7);
  color: var(--el-text-color-primary);
  padding: 0 2px;
  border-radius: 2px;
}

.row-label-chips {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-right: 6px;
  vertical-align: middle;
  flex-shrink: 0;
}

.row-label-chip {
  display: inline-block;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 500;
  line-height: 16px;
  max-width: 96px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-label-more {
  display: inline-block;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;
  line-height: 16px;
  color: var(--laca-label-gray);
  background: var(--laca-label-gray-bg);
}

.row-label-more-mobile {
  display: none;
}

@media (max-width: 640px) {
  .row-label-chip {
    max-width: 72px;

    &:nth-child(n + 2) {
      display: none;
    }
  }

  .row-label-more-desktop {
    display: none;
  }

  .row-label-more-mobile {
    display: inline-block;
  }
}

.unread {
  height: 6px;
  width: 6px;
  background: var(--el-color-primary);
  margin-bottom: 2px;
  margin-right: 5px;
  border-radius: 50%;
  display: inline-block;
  justify-content: center;
}

ul {
  list-style: none;
  padding: 0;
  margin: 0;
}

.email-row.is-kbd-focused {
  outline: 2px solid var(--laca-accent);
  outline-offset: -2px;
  background: var(--el-fill-color-light);
}

.pull-refresh-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  background: var(--el-fill-color-lighter);
  overflow: hidden;
  transition: height 120ms ease;
}

.reminders-group {
  border-bottom: 1px solid var(--el-border-color);
  background: var(--el-fill-color-lighter);
}

.reminders-header {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-secondary);
}

.reminder-row {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 14px 8px 22px;
  border-top: 1px solid var(--el-border-color-lighter);
  background: var(--el-bg-color);
  cursor: pointer;

  &:hover {
    background: var(--el-fill-color-light);
  }

  &.is-unread .reminder-sender,
  &.is-unread .reminder-subject {
    font-weight: 600;
    color: var(--el-text-color-primary);
  }
}

.reminder-main {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}

.reminder-sender {
  font-size: 13px;
  color: var(--el-text-color-regular);
  white-space: nowrap;
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  flex-shrink: 0;
}

.reminder-subject {
  font-size: 13px;
  color: var(--el-text-color-regular);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
  flex: 1;
}

.reminder-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

</style>
