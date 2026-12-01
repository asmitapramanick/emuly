"use client"

import React from "react"

import { useMediaStore } from "@/components/limeplay/hooks/use-media"
import { usePlayerStore } from "@/components/limeplay/hooks/use-player"

export interface UseControlsVisibilityOptions {
  controlsHideDelay?: number
  hideCursorOnIdle?: boolean
}

type RootInteractionProps = Pick<
  React.ComponentPropsWithoutRef<"div">,
  | "onBlur"
  | "onFocus"
  | "onPointerLeave"
  | "onPointerMove"
  | "onPointerUp"
>

export function useControlsVisibility({
  controlsHideDelay = 2000,
  hideCursorOnIdle = true,
}: UseControlsVisibilityOptions = {}) {
  const debug = useMediaStore((state) => state.debug)
  const forceIdle = useMediaStore((state) => state.forceIdle)
  const idle = useMediaStore((state) => state.idle)
  const setIdle = useMediaStore((state) => state.setIdle)
  const container = usePlayerStore((state) => state.containerRef)
  const hideTimerRef = React.useRef<null | number>(null)
  const autoHide = controlsHideDelay > 0
  const controlsHidden = !debug && !forceIdle && idle

  const clearHideTimer = React.useCallback(() => {
    if (hideTimerRef.current === null) return

    window.clearTimeout(hideTimerRef.current)
    hideTimerRef.current = null
  }, [])

  const hideControls = React.useCallback(() => {
    if (forceIdle) return

    clearHideTimer()

    if (autoHide) {
      hideTimerRef.current = window.setTimeout(() => {
        setIdle(true)
        hideTimerRef.current = null
      }, controlsHideDelay)
      return
    }

    setIdle(true)
  }, [autoHide, clearHideTimer, controlsHideDelay, forceIdle, setIdle])

  const showControls = React.useCallback(
    (options?: { autoHide?: boolean }) => {
      if (forceIdle) return

      clearHideTimer()
      setIdle(false)

      if (options?.autoHide) {
        hideControls()
      }
    },
    [clearHideTimer, forceIdle, hideControls, setIdle]
  )

  React.useEffect(() => clearHideTimer, [clearHideTimer])

  React.useEffect(() => {
    const dialog = container?.closest("dialog")
    if (!container || !dialog) return

    const moveOutsidePlayer = (event: PointerEvent) => {
      if (event.target instanceof Node && !container.contains(event.target)) {
        showControls({ autoHide })
      }
    }

    dialog.addEventListener("pointermove", moveOutsidePlayer)
    return () => dialog.removeEventListener("pointermove", moveOutsidePlayer)
  }, [autoHide, container, showControls])

  React.useEffect(() => {
    if (forceIdle) {
      clearHideTimer()
    }
  }, [clearHideTimer, forceIdle])

  const rootProps = React.useMemo<RootInteractionProps>(
    () => ({
      onBlur: (event) => {
        const relatedTarget = event.relatedTarget
        if (
          relatedTarget instanceof Node &&
          event.currentTarget.contains(relatedTarget)
        ) {
          return
        }

        hideControls()
      },
      onFocus: (event) => {
        if (event.target.matches(":focus-visible")) showControls()
      },
      onPointerLeave: () => {
        hideControls()
      },
      onPointerMove: (event) => {
        showControls({ autoHide: autoHide && event.buttons === 0 })
      },
      onPointerUp: () => {
        showControls({ autoHide })
      },
    }),
    [autoHide, hideControls, showControls]
  )

  return {
    className: hideCursorOnIdle && controlsHidden ? "cursor-none" : undefined,
    rootProps,
  }
}
