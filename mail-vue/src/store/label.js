import { defineStore } from 'pinia'
import { labelList } from '@/request/label.js'

export const LABEL_COLORS = ['gray', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple']

export function getLabelColorStyle(color) {
    const safe = LABEL_COLORS.includes(color) ? color : 'gray'
    return {
        color: `var(--laca-label-${safe})`,
        backgroundColor: `var(--laca-label-${safe}-bg)`
    }
}

export function getLabelDotColor(color) {
    const safe = LABEL_COLORS.includes(color) ? color : 'gray'
    return `var(--laca-label-${safe})`
}

export const useLabelStore = defineStore('label', {
    state: () => ({
        labels: [],
        loaded: false,
        filterPrefill: null
    }),
    actions: {
        async refreshLabels() {
            try {
                const list = await labelList()
                this.labels = Array.isArray(list) ? list : []
                this.loaded = true
            } catch (e) {
                console.error(e)
            }
        },
        findById(labelId) {
            const id = Number(labelId)
            return this.labels.find(l => Number(l.labelId) === id) || null
        }
    }
})
