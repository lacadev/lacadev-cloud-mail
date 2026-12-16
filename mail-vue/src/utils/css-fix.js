// CSS-wide keywords (initial, inherit, unset, revert) are only valid as a property's
// whole value. Chrome copies Gmail signatures with declarations such as
// "border-style: initial solid initial initial", which browsers reject entirely,
// so the divider of the signature disappears. Replace each keyword inside a
// multi-value declaration with the property's initial value to make it valid again.
const WIDE_KEYWORD = /^(initial|inherit|unset|revert|revert-layer)$/i

function initialValueFor(prop) {
  if (/^border(-(top|right|bottom|left))?-style$/.test(prop)) return 'none'
  if (/^border(-(top|right|bottom|left))?-color$/.test(prop)) return 'currentcolor'
  if (/^border(-(top|right|bottom|left))?-width$/.test(prop)) return 'medium'
  if (/^border-radius$/.test(prop)) return '0'
  if (/^(margin|padding)$/.test(prop)) return '0'
  return null
}

export function fixCssWideKeywords(style) {
  if (!style) return style
  return String(style).split(';').map(decl => {
    const i = decl.indexOf(':')
    if (i < 0) return decl
    const prop = decl.slice(0, i).trim().toLowerCase()
    const tokens = decl.slice(i + 1).trim().split(/\s+/)
    if (tokens.length < 2 || !tokens.some(t => WIDE_KEYWORD.test(t))) return decl
    const def = initialValueFor(prop)
    if (!def) return decl
    return `${decl.slice(0, i)}: ${tokens.map(t => (WIDE_KEYWORD.test(t) ? def : t)).join(' ')}`
  }).join(';')
}
