/**
 * Gmail / Outlook compatible HTML email signature template generator.
 * - Uses only nested <table> elements, inline styles, and HTML width attributes.
 * - No classes, no <style> blocks, no flex/grid, no inline <svg>.
 * - Social network icons are rendered to 24x24 base64 PNG via <canvas> using SVG paths
 *   from Simple Icons (https://simpleicons.org), released under CC0 1.0 Universal.
 */

export const SOCIAL_NETWORKS = [
  { key: 'facebook', label: 'Facebook', placeholder: 'https://facebook.com/username' },
  { key: 'instagram', label: 'Instagram', placeholder: 'https://instagram.com/username' },
  { key: 'youtube', label: 'YouTube', placeholder: 'https://youtube.com/@channel' },
  { key: 'linkedin', label: 'LinkedIn', placeholder: 'https://linkedin.com/in/username' },
  { key: 'x', label: 'X', placeholder: 'https://x.com/username' },
  { key: 'tiktok', label: 'TikTok', placeholder: 'https://tiktok.com/@username' },
  { key: 'github', label: 'GitHub', placeholder: 'https://github.com/username' }
]

export const ACCENT_COLOR_PRESETS = [
  '#18181b',
  '#2563eb',
  '#0f766e',
  '#15803d',
  '#b45309',
  '#be123c',
  '#6d28d9'
]

/**
 * SVG path data (24x24 viewBox) from Simple Icons (https://simpleicons.org) — License: CC0 1.0 Universal.
 */
const SIMPLE_ICON_PATHS = {
  facebook:
    'M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z',
  instagram:
    'M12 0C8.74 0 8.333.015 7.053.072 5.775.132 4.905.333 4.14.63c-.789.306-1.459.717-2.126 1.384S.935 3.35.63 4.14C.333 4.905.131 5.775.072 7.053.012 8.333 0 8.74 0 12s.015 3.667.072 4.947c.06 1.277.261 2.148.558 2.913.306.788.717 1.459 1.384 2.126.667.666 1.336 1.079 2.126 1.384.766.296 1.636.499 2.913.558C8.333 23.988 8.74 24 12 24s3.667-.015 4.947-.072c1.277-.06 2.148-.262 2.913-.558.788-.306 1.459-.718 2.126-1.384.666-.667 1.079-1.335 1.384-2.126.296-.765.499-1.636.558-2.913.06-1.28.072-1.687.072-4.947s-.015-3.667-.072-4.947c-.06-1.277-.262-2.149-.558-2.913-.306-.789-.718-1.459-1.384-2.126C21.319 1.347 20.651.935 19.86.63c-.765-.297-1.636-.499-2.913-.558C15.667.012 15.26 0 12 0zm0 2.16c3.203 0 3.585.016 4.85.071 1.17.055 1.805.249 2.227.415.562.217.96.477 1.382.896.419.42.679.819.896 1.381.164.422.36 1.057.413 2.227.057 1.266.07 1.646.07 4.85s-.015 3.585-.074 4.85c-.061 1.17-.256 1.805-.421 2.227-.224.562-.479.96-.899 1.382-.419.419-.824.679-1.38.896-.42.164-1.065.36-2.235.413-1.274.057-1.649.07-4.859.07-3.211 0-3.586-.015-4.859-.074-1.171-.061-1.816-.256-2.236-.421-.569-.224-.96-.479-1.379-.899-.421-.419-.69-.824-.9-1.38-.165-.42-.359-1.065-.42-2.235-.045-1.26-.061-1.649-.061-4.844 0-3.196.016-3.586.061-4.861.061-1.17.255-1.814.42-2.234.21-.57.479-.96.9-1.381.419-.419.81-.689 1.379-.898.42-.166 1.051-.361 2.221-.421 1.275-.045 1.65-.06 4.859-.06l.045.03zm0 3.678c-3.405 0-6.162 2.76-6.162 6.162 0 3.405 2.76 6.162 6.162 6.162 3.405 0 6.162-2.76 6.162-6.162 0-3.405-2.76-6.162-6.162-6.162zM12 16c-2.21 0-4-1.79-4-4s1.79-4 4-4 4 1.79 4 4-1.79 4-4 4zm7.846-10.405c0 .795-.646 1.44-1.44 1.44-.795 0-1.44-.646-1.44-1.44 0-.794.646-1.439 1.44-1.439.793-.001 1.44.645 1.44 1.439z',
  youtube:
    'M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z',
  linkedin:
    'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z',
  x:
    'M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z',
  tiktok:
    'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z',
  github:
    'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12'
}

const iconCache = new Map()

export function createDefaultTemplateData(prefill = {}) {
  return {
    layout: 'A',
    fullName: '',
    jobTitle: '',
    company: '',
    phone: '',
    website: '',
    email: prefill.email || '',
    address: '',
    avatar: '',
    accentColor: '#2563eb',
    fontSize: 'medium',
    socials: {
      facebook: '',
      instagram: '',
      youtube: '',
      linkedin: '',
      x: '',
      tiktok: '',
      github: ''
    },
    manualEdited: false
  }
}

export function parseTemplateJson(rawJson, fallbackEmail = '') {
  const base = createDefaultTemplateData({ email: fallbackEmail })
  if (!rawJson) return null
  try {
    const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return {
      layout: ['A', 'B', 'C'].includes(parsed.layout) ? parsed.layout : 'A',
      fullName: String(parsed.fullName || ''),
      jobTitle: String(parsed.jobTitle || ''),
      company: String(parsed.company || ''),
      phone: String(parsed.phone || ''),
      website: String(parsed.website || ''),
      email: String(parsed.email || ''),
      address: String(parsed.address || ''),
      avatar: String(parsed.avatar || ''),
      accentColor: /^#[0-9a-fA-F]{6}$/.test(String(parsed.accentColor || ''))
        ? String(parsed.accentColor).toLowerCase()
        : '#2563eb',
      fontSize: parsed.fontSize === 'small' ? 'small' : 'medium',
      socials: {
        facebook: String(parsed.socials?.facebook || ''),
        instagram: String(parsed.socials?.instagram || ''),
        youtube: String(parsed.socials?.youtube || ''),
        linkedin: String(parsed.socials?.linkedin || ''),
        x: String(parsed.socials?.x || ''),
        tiktok: String(parsed.socials?.tiktok || ''),
        github: String(parsed.socials?.github || '')
      },
      manualEdited: Boolean(parsed.manualEdited)
    }
  } catch (_) {
    return null
  }
}

export function serializeTemplateData(data, manualEdited = false) {
  const socials = {}
  for (const net of SOCIAL_NETWORKS) {
    const v = String(data.socials?.[net.key] || '').trim()
    if (v) socials[net.key] = v
  }
  return JSON.stringify({
    layout: ['A', 'B', 'C'].includes(data.layout) ? data.layout : 'A',
    fullName: String(data.fullName || '').trim(),
    jobTitle: String(data.jobTitle || '').trim(),
    company: String(data.company || '').trim(),
    phone: String(data.phone || '').trim(),
    website: String(data.website || '').trim(),
    email: String(data.email || '').trim(),
    address: String(data.address || '').trim(),
    avatar: String(data.avatar || '').trim(),
    accentColor: /^#[0-9a-fA-F]{6}$/.test(String(data.accentColor || '').trim())
      ? String(data.accentColor).trim().toLowerCase()
      : '#2563eb',
    fontSize: data.fontSize === 'small' ? 'small' : 'medium',
    socials,
    manualEdited: Boolean(manualEdited)
  })
}

function escapeHtml(val) {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function normalizeHttpUrl(raw) {
  const trimmed = String(raw || '').trim()
  if (!trimmed) return ''
  const compact = trimmed.replace(/[\u0000-\u0020]+/g, '')
  if (/^(javascript|vbscript|data):/i.test(compact)) return ''
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  return 'https://' + trimmed
}

function displayUrl(raw) {
  return String(raw || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '')
}

function normalizeTelHref(phone) {
  const cleaned = String(phone || '').replace(/[^\d+]/g, '')
  return cleaned ? `tel:${cleaned}` : ''
}

function sanitizeAccent(color) {
  const c = String(color || '').trim()
  return /^#[0-9a-fA-F]{6}$/.test(c) ? c.toLowerCase() : '#2563eb'
}

/**
 * Render a Simple Icons SVG path onto a 24x24 <canvas> as a crisp base64 PNG
 * (white glyph centered inside an accentColor circle so it works on both light and dark clients).
 */
export function renderSocialIconPng(networkKey, accentColor = '#2563eb') {
  const pathData = SIMPLE_ICON_PATHS[networkKey]
  if (!pathData) return ''
  const color = sanitizeAccent(accentColor)
  const cacheKey = `${networkKey}:${color}`
  if (iconCache.has(cacheKey)) {
    return iconCache.get(cacheKey)
  }

  if (typeof document === 'undefined' || typeof Path2D === 'undefined') {
    return ''
  }

  const size = 24
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  ctx.clearRect(0, 0, size, size)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(size / 2, size / 2, size / 2 - 0.5, 0, Math.PI * 2)
  ctx.fill()

  const glyphSize = 13
  const offset = (size - glyphSize) / 2
  ctx.save()
  ctx.translate(offset, offset)
  ctx.scale(glyphSize / 24, glyphSize / 24)
  ctx.fillStyle = '#ffffff'
  ctx.fill(new Path2D(pathData))
  ctx.restore()

  const dataUrl = canvas.toDataURL('image/png')
  iconCache.set(cacheKey, dataUrl)
  return dataUrl
}

/**
 * Resize an uploaded logo/avatar File in the browser to <= 160px on its longest side
 * and compress as PNG (preserving transparency when compact) or JPEG so template_json stays <= 20 KB.
 */
export function resizeAvatarFile(file, maxSide = 160, maxDataUriBytes = 15 * 1024) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Failed to read image file'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('Invalid image file'))
      img.onload = () => {
        const encoder = new TextEncoder()
        let side = maxSide
        let dataUrl = ''

        const renderToCanvas = (targetMax) => {
          let w = img.naturalWidth || img.width || targetMax
          let h = img.naturalHeight || img.height || targetMax
          if (w > targetMax || h > targetMax) {
            if (w >= h) {
              h = Math.max(1, Math.round((h * targetMax) / w))
              w = targetMax
            } else {
              w = Math.max(1, Math.round((w * targetMax) / h))
              h = targetMax
            }
          }
          const canvas = document.createElement('canvas')
          canvas.width = w
          canvas.height = h
          const ctx = canvas.getContext('2d')
          ctx.clearRect(0, 0, w, h)
          ctx.drawImage(img, 0, 0, w, h)
          return canvas
        }

        const isPngOrWebp = file.type === 'image/png' || file.type === 'image/webp' || file.type === 'image/gif'

        // First try PNG at target maxSide to preserve transparency for logos
        if (isPngOrWebp) {
          const canvas = renderToCanvas(side)
          const pngUrl = canvas.toDataURL('image/png')
          if (encoder.encode(pngUrl).byteLength <= maxDataUriBytes) {
            resolve(pngUrl)
            return
          }
        }

        // Otherwise compress as JPEG (white background) stepping down quality/size until under maxDataUriBytes
        const qualities = [0.86, 0.76, 0.66, 0.56]
        const sides = [side, 128, 96]
        for (const s of sides) {
          const canvas = renderToCanvas(s)
          const jpegCanvas = document.createElement('canvas')
          jpegCanvas.width = canvas.width
          jpegCanvas.height = canvas.height
          const jctx = jpegCanvas.getContext('2d')
          jctx.fillStyle = '#ffffff'
          jctx.fillRect(0, 0, jpegCanvas.width, jpegCanvas.height)
          jctx.drawImage(canvas, 0, 0)

          for (const q of qualities) {
            dataUrl = jpegCanvas.toDataURL('image/jpeg', q)
            if (encoder.encode(dataUrl).byteLength <= maxDataUriBytes) {
              resolve(dataUrl)
              return
            }
          }
        }

        resolve(dataUrl)
      }
      img.src = reader.result
    }
    reader.readAsDataURL(file)
  })
}

function buildSocialIconsTable(socials, accentColor, iconResolver) {
  const items = []
  for (const net of SOCIAL_NETWORKS) {
    const href = normalizeHttpUrl(socials?.[net.key])
    if (!href) continue
    const src = iconResolver ? iconResolver(net.key, accentColor) : renderSocialIconPng(net.key, accentColor)
    if (!src) continue
    items.push({ label: net.label, href, src })
  }
  if (items.length === 0) return ''

  const cells = items
    .map(
      (item, idx) =>
        `<td width="28" style="width: 28px; padding: 0 ${idx === items.length - 1 ? '0' : '6px'} 0 0; vertical-align: middle;">` +
        `<a href="${escapeHtml(item.href)}" target="_blank" rel="noopener noreferrer" style="text-decoration: none; display: inline-block;">` +
        `<img src="${item.src}" alt="${escapeHtml(item.label)}" width="22" height="22" border="0" style="display: block; width: 22px; height: 22px; border: 0;" />` +
        `</a></td>`
    )
    .join('')

  return (
    `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse: collapse; margin-top: 8px;">` +
    `<tr>${cells}</tr>` +
    `</table>`
  )
}

function buildContactRows(data, metrics, accentColor) {
  const rows = []
  const linkStyle = `color: #3f3f46; text-decoration: none; font-size: ${metrics.body}px; line-height: ${metrics.lineHeight}px;`
  const textStyle = `color: #52525b; font-size: ${metrics.body}px; line-height: ${metrics.lineHeight}px;`

  const lineParts = []
  if (data.phone) {
    const telHref = normalizeTelHref(data.phone)
    const phoneHtml = telHref
      ? `<a href="${escapeHtml(telHref)}" style="${linkStyle}">${escapeHtml(data.phone)}</a>`
      : `<span style="${textStyle}">${escapeHtml(data.phone)}</span>`
    lineParts.push(phoneHtml)
  }
  if (data.email) {
    lineParts.push(
      `<a href="mailto:${escapeHtml(data.email)}" style="${linkStyle}">${escapeHtml(data.email)}</a>`
    )
  }
  if (lineParts.length > 0) {
    rows.push(
      `<tr><td style="padding: 2px 0 0 0; ${textStyle}">${lineParts.join(
        `<span style="color: ${accentColor}; padding: 0 6px;">|</span>`
      )}</td></tr>`
    )
  }

  if (data.website) {
    const href = normalizeHttpUrl(data.website)
    if (href) {
      rows.push(
        `<tr><td style="padding: 2px 0 0 0; font-size: ${metrics.body}px; line-height: ${metrics.lineHeight}px;">` +
          `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" style="color: ${accentColor}; text-decoration: none; font-size: ${metrics.body}px;">${escapeHtml(displayUrl(data.website))}</a>` +
          `</td></tr>`
      )
    }
  }

  if (data.address) {
    rows.push(
      `<tr><td style="padding: 2px 0 0 0; ${textStyle}">${escapeHtml(data.address)}</td></tr>`
    )
  }

  return rows.join('')
}

/**
 * Generate Gmail/Outlook-compatible table-based HTML for layouts A, B, or C.
 */
export function renderSignatureTemplate(rawData, options = {}) {
  const data = {
    layout: ['A', 'B', 'C'].includes(rawData?.layout) ? rawData.layout : 'A',
    fullName: String(rawData?.fullName || '').trim(),
    jobTitle: String(rawData?.jobTitle || '').trim(),
    company: String(rawData?.company || '').trim(),
    phone: String(rawData?.phone || '').trim(),
    website: String(rawData?.website || '').trim(),
    email: String(rawData?.email || '').trim(),
    address: String(rawData?.address || '').trim(),
    avatar: String(rawData?.avatar || '').trim(),
    accentColor: sanitizeAccent(rawData?.accentColor),
    fontSize: rawData?.fontSize === 'small' ? 'small' : 'medium',
    socials: rawData?.socials || {}
  }

  const accent = data.accentColor
  const metrics =
    data.fontSize === 'small'
      ? { name: 14, role: 12, body: 11, lineHeight: 16, avatar: 76 }
      : { name: 16, role: 13, body: 12, lineHeight: 18, avatar: 88 }

  const fontStack = 'Arial, Helvetica, sans-serif'
  const roleCompany = [data.jobTitle, data.company].filter(Boolean).map(escapeHtml).join(' &middot; ')
  const socialsHtml = buildSocialIconsTable(data.socials, accent, options.iconResolver)

  // Layout A: Logo left + vertical accent divider (dedicated width="1" cell with border-left & bgcolor) + info right
  if (data.layout === 'A') {
    const avatarCell = data.avatar
      ? `<td width="${metrics.avatar}" valign="middle" style="width: ${metrics.avatar}px; padding: 0 14px 0 0; vertical-align: middle;">` +
        `<img src="${data.avatar}" alt="${escapeHtml(data.fullName || data.company || 'Logo')}" width="${metrics.avatar}" border="0" style="display: block; width: ${metrics.avatar}px; max-width: ${metrics.avatar}px; height: auto; border: 0; border-radius: 6px;" />` +
        `</td>`
      : ''

    const dividerCell =
      `<td width="1" bgcolor="${accent}" style="width: 1px; background-color: ${accent}; border-left: 2px solid ${accent}; font-size: 0; line-height: 0;">&nbsp;</td>`

    const infoRows = []
    if (data.fullName) {
      infoRows.push(
        `<tr><td style="padding: 0; font-size: ${metrics.name}px; line-height: ${metrics.name + 5}px; font-weight: bold; color: #18181b;">${escapeHtml(data.fullName)}</td></tr>`
      )
    }
    if (roleCompany) {
      infoRows.push(
        `<tr><td style="padding: 2px 0 6px 0; font-size: ${metrics.role}px; line-height: ${metrics.role + 4}px; color: ${accent}; font-weight: 500;">${roleCompany}</td></tr>`
      )
    }
    const contactRows = buildContactRows(data, metrics, accent)
    if (contactRows) infoRows.push(contactRows)
    if (socialsHtml) {
      infoRows.push(`<tr><td style="padding: 0;">${socialsHtml}</td></tr>`)
    }

    return (
      `<table cellpadding="0" cellspacing="0" border="0" role="presentation" width="480" style="border-collapse: collapse; font-family: ${fontStack}; max-width: 100%; color: #18181b;">` +
      `<tr>` +
      avatarCell +
      dividerCell +
      `<td valign="middle" style="padding: 0 0 0 14px; vertical-align: middle;">` +
      `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse: collapse; font-family: ${fontStack};">` +
      infoRows.join('') +
      `</table>` +
      `</td>` +
      `</tr>` +
      `</table>`
    )
  }

  // Layout B: Vertical stack — name + title, horizontal accent bar, contact info, social icons
  if (data.layout === 'B') {
    const headerCells = []
    if (data.avatar) {
      const thumb = data.fontSize === 'small' ? 44 : 52
      headerCells.push(
        `<td width="${thumb}" valign="middle" style="width: ${thumb}px; padding: 0 12px 0 0; vertical-align: middle;">` +
          `<img src="${data.avatar}" alt="${escapeHtml(data.fullName || data.company || 'Logo')}" width="${thumb}" border="0" style="display: block; width: ${thumb}px; max-width: ${thumb}px; height: auto; border: 0; border-radius: 6px;" />` +
          `</td>`
      )
    }
    const nameBlock =
      `<td valign="middle" style="vertical-align: middle;">` +
      `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse: collapse; font-family: ${fontStack};">` +
      (data.fullName
        ? `<tr><td style="padding: 0; font-size: ${metrics.name}px; line-height: ${metrics.name + 5}px; font-weight: bold; color: #18181b;">${escapeHtml(data.fullName)}</td></tr>`
        : '') +
      (roleCompany
        ? `<tr><td style="padding: 2px 0 0 0; font-size: ${metrics.role}px; line-height: ${metrics.role + 4}px; color: #52525b;">${roleCompany}</td></tr>`
        : '') +
      `</table></td>`

    const contactRows = buildContactRows(data, metrics, accent)

    return (
      `<table cellpadding="0" cellspacing="0" border="0" role="presentation" width="440" style="border-collapse: collapse; font-family: ${fontStack}; max-width: 100%; color: #18181b;">` +
      `<tr><td style="padding: 0 0 8px 0;">` +
      `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse: collapse;"><tr>${headerCells.join('')}${nameBlock}</tr></table>` +
      `</td></tr>` +
      `<tr><td height="2" bgcolor="${accent}" style="height: 2px; background-color: ${accent}; border-top: 2px solid ${accent}; font-size: 0; line-height: 0;">&nbsp;</td></tr>` +
      `<tr><td style="padding: 8px 0 0 0;">` +
      `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse: collapse; font-family: ${fontStack};">` +
      contactRows +
      (socialsHtml ? `<tr><td style="padding: 0;">${socialsHtml}</td></tr>` : '') +
      `</table>` +
      `</td></tr>` +
      `</table>`
    )
  }

  // Layout C: Compact 2-line block — Name | Job Title | Company on line 1, Phone | Email | Website on line 2
  const sep = `<span style="color: ${accent}; padding: 0 6px;">|</span>`
  const line1Parts = []
  if (data.fullName) {
    line1Parts.push(`<strong style="color: #18181b; font-size: ${metrics.name - 1}px;">${escapeHtml(data.fullName)}</strong>`)
  }
  if (data.jobTitle) {
    line1Parts.push(`<span style="color: #52525b; font-size: ${metrics.body}px;">${escapeHtml(data.jobTitle)}</span>`)
  }
  if (data.company) {
    line1Parts.push(`<span style="color: ${accent}; font-size: ${metrics.body}px; font-weight: 500;">${escapeHtml(data.company)}</span>`)
  }

  const line2Parts = []
  if (data.phone) {
    const telHref = normalizeTelHref(data.phone)
    line2Parts.push(
      telHref
        ? `<a href="${escapeHtml(telHref)}" style="color: #3f3f46; text-decoration: none; font-size: ${metrics.body}px;">${escapeHtml(data.phone)}</a>`
        : `<span style="color: #3f3f46; font-size: ${metrics.body}px;">${escapeHtml(data.phone)}</span>`
    )
  }
  if (data.email) {
    line2Parts.push(
      `<a href="mailto:${escapeHtml(data.email)}" style="color: #3f3f46; text-decoration: none; font-size: ${metrics.body}px;">${escapeHtml(data.email)}</a>`
    )
  }
  if (data.website) {
    const href = normalizeHttpUrl(data.website)
    if (href) {
      line2Parts.push(
        `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" style="color: ${accent}; text-decoration: none; font-size: ${metrics.body}px;">${escapeHtml(displayUrl(data.website))}</a>`
      )
    }
  }

  const compactRows = []
  if (line1Parts.length > 0) {
    compactRows.push(
      `<tr><td style="padding: 0; line-height: ${metrics.lineHeight + 2}px;">${line1Parts.join(sep)}</td></tr>`
    )
  }
  if (line2Parts.length > 0) {
    compactRows.push(
      `<tr><td style="padding: 3px 0 0 0; line-height: ${metrics.lineHeight}px;">${line2Parts.join(sep)}</td></tr>`
    )
  }
  if (data.address) {
    compactRows.push(
      `<tr><td style="padding: 2px 0 0 0; color: #71717a; font-size: ${metrics.body}px; line-height: ${metrics.lineHeight}px;">${escapeHtml(data.address)}</td></tr>`
    )
  }
  if (socialsHtml) {
    compactRows.push(`<tr><td style="padding: 0;">${socialsHtml}</td></tr>`)
  }

  const compactAvatarCell = data.avatar
    ? `<td width="44" valign="middle" style="width: 44px; padding: 0 10px 0 0; vertical-align: middle;">` +
      `<img src="${data.avatar}" alt="${escapeHtml(data.fullName || data.company || 'Logo')}" width="44" border="0" style="display: block; width: 44px; max-width: 44px; height: auto; border: 0; border-radius: 4px;" />` +
      `</td>`
    : ''

  return (
    `<table cellpadding="0" cellspacing="0" border="0" role="presentation" width="480" style="border-collapse: collapse; font-family: ${fontStack}; max-width: 100%; color: #18181b;">` +
    `<tr>` +
    compactAvatarCell +
    `<td width="1" bgcolor="${accent}" style="width: 1px; background-color: ${accent}; border-left: 2px solid ${accent}; font-size: 0; line-height: 0;">&nbsp;</td>` +
    `<td valign="middle" style="padding: 0 0 0 10px; vertical-align: middle;">` +
    `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse: collapse; font-family: ${fontStack};">` +
    compactRows.join('') +
    `</table>` +
    `</td>` +
    `</tr>` +
    `</table>`
  )
}
