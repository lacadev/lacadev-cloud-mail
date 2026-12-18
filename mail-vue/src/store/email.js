import { defineStore } from 'pinia'

export const useEmailStore = defineStore('email', {
    state: () => ({
        deleteIds: 0,
        starScroll: null,
        emailScroll: null,
        cancelStarEmailId: 0,
        addStarEmailId: 0,
        contentData: {
            email: null,
            delType: null,
            showStar: true,
            showReply: true,
            showUnread: false,
            showSpam: false,
            isTrash: false,
            isSpam: false,
            isArchive: false,
            isSnoozed: false,
            isScheduled: false,
            expandThread: false
        },
        sendScroll: null,
        trashScroll: null,
        spamScroll: null,
        archiveScroll: null,
        snoozedScroll: null,
        scheduledScroll: null,
        inboxUnreadCount: 0,
    }),
    persist: {
        pick: ['contentData'],
    },
})
