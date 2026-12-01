"use client"

import { usePlaybackRateStore } from "@/components/limeplay/hooks/use-playback-rate"
import { Button } from "@/components/limeplay/video-player/components/button"

export function PlaybackSpeedControl() {
  const fast = usePlaybackRateStore((state) => state.value === 2)
  const setPlaybackRate = usePlaybackRateStore((state) => state.setPlaybackRate)

  return (
    <Button
      aria-label="2× playback speed"
      aria-pressed={fast}
      className="aria-pressed:bg-foreground/25"
      onClick={() => setPlaybackRate(fast ? 1 : 2)}
      size="icon"
      type="button"
      variant="glass"
    >
      2×
    </Button>
  )
}
