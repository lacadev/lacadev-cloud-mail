import DOMPurify from 'dompurify'
import {fixCssWideKeywords} from '@/utils/css-fix.js'

// Email bodies are untrusted: everything rendered from them goes through here
const FORBID_TAGS = ['form', 'input', 'button', 'textarea', 'select', 'option', 'base', 'meta', 'link']

DOMPurify.addHook('afterSanitizeAttributes', node => {
  if (node.tagName === 'A' && node.hasAttribute('href')) {
    node.setAttribute('target', '_blank')
    node.setAttribute('rel', 'noopener noreferrer')
  }
})

/**
 * Sanitize an email's HTML and return live nodes, so the result is never
 * serialized and re-parsed (which is where mutation XSS comes from).
 * WHOLE_DOCUMENT keeps the <style> blocks that emails put in <head>.
 */
export function sanitizeEmail(html) {
  const root = DOMPurify.sanitize(String(html || ''), {
    WHOLE_DOCUMENT: true,
    RETURN_DOM: true,
    FORBID_TAGS
  })
  const head = root.querySelector('head')
  const body = root.querySelector('body')
  return {
    styles: head ? [...head.querySelectorAll('style')] : [],
    bodyStyle: body?.getAttribute('style') || '',
    bodyNodes: body ? [...body.childNodes] : []
  }
}

const SIG_FORBID_TAGS = [
  ...FORBID_TAGS,
  'script', 'iframe', 'object', 'embed', 'style', 'svg', 'math', 'audio', 'video', 'source', 'template'
]

const SAFE_DATA_IMG_RE = /^data:image\/(png|jpeg|jpg|gif|webp|bmp|avif);base64,[a-z0-9+/=\s]+$/i

/**
 * Sanitize rich signature HTML via DOMPurify for insertion into composer or preview.
 * Preserves safe formatting, links (http/https/mailto/tel), and raster base64 logo images.
 */
export function sanitizeSignatureHtml(html) {
  const fragment = DOMPurify.sanitize(String(html || ''), {
    RETURN_DOM_FRAGMENT: true,
    FORBID_TAGS: SIG_FORBID_TAGS
  })

  const container = document.createElement('div')
  container.appendChild(fragment)

  container.querySelectorAll('img').forEach(img => {
    const src = (img.getAttribute('src') || '').trim()
    const norm = src.replace(/[\u0000-\u0020]+/g, '').toLowerCase()
    if (!src) return
    if (norm.startsWith('data:')) {
      if (!SAFE_DATA_IMG_RE.test(src)) {
        img.removeAttribute('src')
      }
    } else if (
      !norm.startsWith('https://') &&
      !norm.startsWith('http://') &&
      !norm.startsWith('/attachments/') &&
      !norm.startsWith('attachments/')
    ) {
      img.removeAttribute('src')
    }
  })

  container.querySelectorAll('[style]').forEach(el => {
    el.setAttribute('style', fixCssWideKeywords(el.getAttribute('style')))
  })

  return container.innerHTML
}
