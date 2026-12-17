<template>
  <div class="content-box" ref="contentBox">
    <div ref="container" class="content-html"></div>
  </div>
</template>

<script setup>
import { ref, onMounted, watch } from 'vue'
import { sanitizeEmail } from '@/utils/sanitize-email.js'
import { useUiStore } from '@/store/ui.js'

const props = defineProps({
  html: {
    type: String,
    required: true
  }
})

const uiStore = useUiStore()
const container = ref(null)
const contentBox = ref(null)
let shadowRoot = null

function hasRichLightStyling(styles, bodyStyle, bodyNodes) {
  if (styles.length > 0 || /background|color\s*:/i.test(bodyStyle || '')) {
    return true
  }
  for (const node of bodyNodes) {
    if (node.nodeType !== 1) continue
    if (node.tagName === 'TABLE' || node.querySelector?.('table, [bgcolor], [style*="color"], [style*="background"]')) {
      return true
    }
    const inlineStyle = node.getAttribute?.('style') || ''
    if (/color\s*:|background/i.test(inlineStyle) || node.hasAttribute?.('bgcolor')) {
      return true
    }
  }
  return false
}

function updateContent() {
  if (!shadowRoot) return;

  const { styles, bodyStyle, bodyNodes } = sanitizeEmail(props.html)
  const useDarkPlain = uiStore.dark && !hasRichLightStyling(styles, bodyStyle, bodyNodes)
  const useDarkCard = uiStore.dark && !useDarkPlain

  const fgColor = useDarkPlain ? '#e4e4e7' : '#13181D'
  const linkColor = useDarkPlain ? '#60a5fa' : '#0E70DF'
  const contentBg = useDarkPlain ? 'transparent' : '#FFFFFF'
  const cardExtra = useDarkCard ? 'padding: 14px 16px; border-radius: 6px; box-sizing: border-box;' : ''

  shadowRoot.innerHTML = `
    <style>
      :host {
        all: initial;
        width: 100%;
        height: 100%;
        font-family: -apple-system, Inter, BlinkMacSystemFont,
                    'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
        font-size: 14px;
        line-height: 1.5;
        color: ${fgColor};
        word-break: break-word;
      }

      h1, h2, h3, h4 {
          font-size: 18px;
          font-weight: 700;
      }

      p {
        margin: 0;
      }

      a {
        text-decoration: none;
        color: ${linkColor};
      }

      .shadow-content {
        background: ${contentBg};
        color: ${fgColor};
        width: fit-content;
        height: fit-content;
        min-width: 100%;
        ${cardExtra}
      }

      img:not(table img) {
        max-width: 100%;
        height: auto !important;
      }

    </style>
    <div class="shadow-content"></div>
  `;

  // Insert the sanitized nodes directly; the email's <body> style is applied as
  // a property, never string-spliced into CSS where it could close the tag
  const content = shadowRoot.querySelector('.shadow-content')
  content.before(...styles)
  content.append(...bodyNodes)
  if (bodyStyle) content.style.cssText += ';' + bodyStyle
}

function autoScale() {
  if (!shadowRoot || !contentBox.value) return

  const parent = contentBox.value
  const shadowContent = shadowRoot.querySelector('.shadow-content')

  if (!shadowContent) return

  const parentWidth = parent.offsetWidth
  const childWidth = shadowContent.scrollWidth

  if (childWidth === 0) return

  const scale = parentWidth / childWidth

  const hostElement = shadowRoot.host
  hostElement.style.zoom = scale
}

onMounted(() => {
  shadowRoot = container.value.attachShadow({ mode: 'open' })
  updateContent()
  autoScale()
})

watch(() => [props.html, uiStore.dark], () => {
  updateContent()
  autoScale()
})
</script>

<style scoped>
.content-box {
  width: 100%;
  height: 100%;
  overflow: hidden;
  font-family: -apple-system, Inter, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji";
}

.content-html {
  width: 100%;
  height: 100%;
}
</style>
