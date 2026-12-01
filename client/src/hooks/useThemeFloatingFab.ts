import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'

export type ThemeFabPosition = { right: number; bottom: number }

const STORAGE_POS = 'themeFabPosition'
const STORAGE_HIDDEN = 'themeFabHidden'
const DEFAULT_POS: ThemeFabPosition = { right: 14, bottom: 72 }
const TOUCH_MAX_WIDTH = 1024

function loadPosition(): ThemeFabPosition {
  try {
    const raw = localStorage.getItem(STORAGE_POS)
    if (!raw) return DEFAULT_POS
    const parsed = JSON.parse(raw) as ThemeFabPosition
    if (typeof parsed?.right === 'number' && typeof parsed?.bottom === 'number') return parsed
  } catch {}
  return DEFAULT_POS
}

function loadHidden(): boolean {
  try {
    return localStorage.getItem(STORAGE_HIDDEN) === '1'
  } catch {}
  return false
}

function clampPosition(pos: ThemeFabPosition): ThemeFabPosition {
  const margin = 8
  const fabSize = 120
  const maxRight = Math.max(margin, window.innerWidth - fabSize - margin)
  const maxBottom = Math.max(margin, window.innerHeight - fabSize - margin)
  return {
    right: Math.min(maxRight, Math.max(margin, pos.right)),
    bottom: Math.min(maxBottom, Math.max(margin, pos.bottom)),
  }
}

export function useThemeFloatingFab() {
  const [touchLayout, setTouchLayout] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(`(max-width: ${TOUCH_MAX_WIDTH}px)`).matches : false,
  )
  const [hidden, setHidden] = useState(loadHidden)
  const [position, setPosition] = useState<ThemeFabPosition>(loadPosition)
  const [dragging, setDragging] = useState(false)
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; origin: ThemeFabPosition } | null>(null)

  useEffect(() => {
    const media = window.matchMedia(`(max-width: ${TOUCH_MAX_WIDTH}px)`)
    const handler = () => setTouchLayout(media.matches)
    handler()
    try {
      media.addEventListener('change', handler)
      return () => media.removeEventListener('change', handler)
    } catch {
      media.addListener(handler)
      return () => media.removeListener(handler)
    }
  }, [])

  useEffect(() => {
    if (!touchLayout) return
    const onResize = () => setPosition((prev) => clampPosition(prev))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [touchLayout])

  const persistPosition = useCallback((pos: ThemeFabPosition) => {
    try {
      localStorage.setItem(STORAGE_POS, JSON.stringify(pos))
    } catch {}
  }, [])

  const resetPosition = useCallback(() => {
    setPosition(DEFAULT_POS)
    persistPosition(DEFAULT_POS)
  }, [persistPosition])

  const hideFab = useCallback(() => {
    setHidden(true)
    setDragging(false)
    dragRef.current = null
    try {
      localStorage.setItem(STORAGE_HIDDEN, '1')
    } catch {}
  }, [])

  const showFab = useCallback(() => {
    setHidden(false)
    try {
      localStorage.removeItem(STORAGE_HIDDEN)
    } catch {}
  }, [])

  const onDragHandlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (!touchLayout) return
      event.preventDefault()
      event.stopPropagation()
      const origin = position
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        origin,
      }
      setDragging(true)
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch {}
    },
    [position, touchLayout],
  )

  const onDragHandlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      const drag = dragRef.current
      if (!drag || drag.pointerId !== event.pointerId) return
      const dx = event.clientX - drag.startX
      const dy = event.clientY - drag.startY
      const next = clampPosition({
        right: drag.origin.right - dx,
        bottom: drag.origin.bottom - dy,
      })
      setPosition(next)
    },
    [],
  )

  const finishDrag = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      const drag = dragRef.current
      if (!drag || drag.pointerId !== event.pointerId) return
      dragRef.current = null
      setDragging(false)
      setPosition((prev) => {
        const clamped = clampPosition(prev)
        persistPosition(clamped)
        return clamped
      })
      try {
        event.currentTarget.releasePointerCapture(event.pointerId)
      } catch {}
    },
    [persistPosition],
  )

  const fabStyle: CSSProperties | undefined =
    touchLayout
      ? {
          right: position.right,
          bottom: position.bottom,
          left: 'auto',
        }
      : undefined

  return {
    touchLayout,
    hidden,
    dragging,
    fabStyle,
    hideFab,
    showFab,
    resetPosition,
    onDragHandlePointerDown,
    onDragHandlePointerMove,
    onDragHandlePointerUp: finishDrag,
    onDragHandlePointerCancel: finishDrag,
  }
}