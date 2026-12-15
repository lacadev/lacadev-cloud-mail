import DOMPurify from 'dompurify'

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
