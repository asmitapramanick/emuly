"use client"

import { RotateCwIcon } from "lucide-react"
import React from "react"

import type { VideoPlayerAsset } from "@/components/limeplay/video-player/player"
import type {
  PlayerSource,
  UseAssetOptions,
} from "@/components/limeplay/hooks/use-asset"

import { Button } from "@/components/limeplay/video-player/components/button"
import { useAsset } from "@/components/limeplay/hooks/use-asset"
import { usePlaybackStore } from "@/components/limeplay/hooks/use-playback"
import { ErrorScreen } from "@/components/limeplay/ui/error-screen"

export interface PlayerErrorScreenProps {
  initialIndex?: number
  loading?: UseAssetOptions<VideoPlayerAsset>
  onPlaybackError?: () => void
  source?: PlayerSource<VideoPlayerAsset>
  sourceKey?: string
}

export function PlayerErrorScreen({
  initialIndex,
  loading,
  onPlaybackError,
  source,
  sourceKey,
}: PlayerErrorScreenProps) {
  const error = usePlaybackStore((s) => s.error)
  const status = usePlaybackStore((s) => s.status)
  const { currentItem, loadAsset, loadSource } = useAsset<VideoPlayerAsset>()

  React.useEffect(() => {
    if (status === "error") onPlaybackError?.()
  }, [onPlaybackError, status])

  const retryStream = React.useCallback(() => {
    if (currentItem) {
      void loadAsset(currentItem.properties)
      return
    }

    if (source === undefined) return

    loadSource(source, {
      initialIndex,
      loading,
      sourceKey,
    })
  }, [
    currentItem,
    initialIndex,
    loadAsset,
    loading,
    loadSource,
    source,
    sourceKey,
  ])

  if (status !== "error") return null

  return (
    <ErrorScreen className="rounded-lg" error={error}>
      {(currentItem || source !== undefined) && (
        <Button onClick={retryStream} size="sm">
          <RotateCwIcon />
          Retry
        </Button>
      )}
    </ErrorScreen>
  )
}
