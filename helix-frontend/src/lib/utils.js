import { useState, useEffect } from 'react'
import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

/**
 * Merge Tailwind classes safely, resolving conflicts intelligently.
 * Required by shadcn/ui components.
 */
export function cn(...inputs) {
  return twMerge(clsx(inputs))
}

/**
 * Derive a single uppercase initial for an avatar fallback:
 *   1. First character of full_name / name (if non-empty after trim)
 *   2. First character of email (if name is unavailable)
 *   3. defaultChar ('U')
 */
export function getAvatarInitial(userOrName, emailFallback = '', defaultChar = 'U') {
  const rawName =
    typeof userOrName === 'object' && userOrName !== null
      ? userOrName.full_name ?? userOrName.name ?? ''
      : userOrName ?? ''
  const rawEmail =
    typeof userOrName === 'object' && userOrName !== null
      ? userOrName.email ?? emailFallback ?? ''
      : emailFallback ?? ''

  const cleanName = String(rawName).trim()
  if (cleanName.length > 0) {
    return cleanName.charAt(0).toUpperCase()
  }

  const cleanEmail = String(rawEmail).trim()
  if (cleanEmail.length > 0) {
    return cleanEmail.charAt(0).toUpperCase()
  }

  return defaultChar
}

/**
 * Normalize and validate an avatar image URL across localhost and production environments.
 * - Rejects null, empty, whitespace-only, or stringified 'null'/'undefined' values.
 * - Rewrites legacy localhost:8000/static/... URLs to the active production API base URL
 *   when the frontend is running on a deployed non-localhost domain.
 */
export function resolveAvatarUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return ''
  const trimmed = rawUrl.trim()
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return ''

  const apiBase = (
    import.meta.env.VITE_API_URL ||
    import.meta.env.VITE_API_BASE_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '')

  if (trimmed.startsWith('/static/')) {
    return apiBase ? `${apiBase}${trimmed}` : `http://localhost:8000${trimmed}`
  }

  const localhostStaticMatch = trimmed.match(
    /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(\/static\/.+)$/i
  )
  if (localhostStaticMatch && typeof window !== 'undefined') {
    const isLocalClient =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1'
    if (!isLocalClient) {
      if (apiBase && !/^https?:\/\/(?:localhost|127\.0\.0\.1)/i.test(apiBase)) {
        return `${apiBase.replace(/^http:\/\//i, 'https://')}${localhostStaticMatch[1]}`
      }
      return ''
    }
  }

  // Prevent mixed-content blocking on HTTPS production sites if a non-local URL was stored with http://
  if (
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:' &&
    /^http:\/\/(?!localhost|127\.0\.0\.1)/i.test(trimmed)
  ) {
    return trimmed.replace(/^http:\/\//i, 'https://')
  }

  return trimmed
}

/**
 * Reusable hook that manages avatar image URL resolution and automatic fallback
 * when an image URL is missing, invalid, or fails to load at runtime (onError),
 * and resets cleanly whenever the user uploads or changes their profile photo.
 */
export function useAvatarSource(rawUrl) {
  const resolvedUrl = resolveAvatarUrl(rawUrl)
  const [failedUrl, setFailedUrl] = useState(null)

  useEffect(() => {
    setFailedUrl(null)
  }, [rawUrl, resolvedUrl])

  const hasValidImage = Boolean(resolvedUrl) && failedUrl !== resolvedUrl
  const handleImageError = () => {
    if (resolvedUrl) {
      setFailedUrl(resolvedUrl)
    }
  }

  return {
    avatarSrc: hasValidImage ? resolvedUrl : '',
    hasValidImage,
    handleImageError,
  }
}

/**
 * Calculate accurate age in years from a date string (YYYY-MM-DD or ISO).
 * Returns empty string if input is missing or invalid, or numeric age >= 0.
 */
export function calculateAge(dobString, { asNumber = false } = {}) {
  if (!dobString) return asNumber ? null : ''
  const birthDate = new Date(dobString)
  if (isNaN(birthDate.getTime())) return asNumber ? null : ''
  const today = new Date()
  let age = today.getFullYear() - birthDate.getFullYear()
  const m = today.getMonth() - birthDate.getMonth()
  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
    age--
  }
  return asNumber ? age : age.toString()
}

/**
 * Format raw byte count into human-readable units (Bytes, KB, MB, GB).
 */
export function formatBytes(bytes) {
  if (bytes === undefined || bytes === null || bytes === 0) return '0 Bytes'
  const k = 1024
  const sizes = ['Bytes', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

const ACCENT_PALETTES = {
  royal: { blue: '#3D6BC5', dark: '#2E56A8', light: '#5582D4' },
  cyan: { blue: '#0284C7', dark: '#0369A1', light: '#38BDF8' },
  indigo: { blue: '#4F46E5', dark: '#4338CA', light: '#818CF8' },
  teal: { blue: '#0D9488', dark: '#0F766E', light: '#2DD4BF' },
}

/**
 * Apply persisted theme mode, accent palette, font scale, and reduced-motion preference to DOM root.
 */
export function applyStoredAppearance() {
  const root = document.documentElement

  const theme = localStorage.getItem('theme') || 'light'
  if (theme === 'dark') {
    root.classList.add('dark')
  } else {
    root.classList.remove('dark')
  }

  const accentKey = localStorage.getItem('helix_accent') || 'royal'
  const palette = ACCENT_PALETTES[accentKey] || ACCENT_PALETTES.royal
  root.style.setProperty('--color-blue', palette.blue)
  root.style.setProperty('--color-blue-dark', palette.dark)
  root.style.setProperty('--color-blue-light', palette.light)

  const fontScale = localStorage.getItem('helix_font_scale') || '15px'
  if (['14px', '15px', '16px'].includes(fontScale)) {
    root.style.fontSize = fontScale
  }

  const reducedMotion = localStorage.getItem('helix_reduced_motion') === 'true'
  if (reducedMotion) {
    root.classList.add('reduce-motion')
  } else {
    root.classList.remove('reduce-motion')
  }
}
