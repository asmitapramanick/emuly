"use client"

import React from "react"

import type { PlaybackSourceControllerProps } from "@/components/limeplay/hooks/use-playback-source"

import { cn } from "@/components/limeplay/lib/utils"
import { BottomControls } from "@/components/limeplay/video-player/components/bottom-controls"
import { VideoMediaSessionController } from "@/components/limeplay/video-player/components/media-session-controller"
import { PlayerErrorScreen } from "@/components/limeplay/video-player/components/player-error-screen"
import {
  PlayerRootContainer,
  type PlayerRootContainerLayout,
} from "@/components/limeplay/video-player/components/player-root-container"
import { TopOverlayContainer } from "@/components/limeplay/video-player/components/top-overlay-container"
import { MediaProvider } from "@/components/limeplay/video-player/lib/media-kit"
import { type TAsset, useAsset } from "@/components/limeplay/hooks/use-asset"
import { PlaybackSourceController } from "@/components/limeplay/hooks/use-playback-source"
import { CaptionsContainer } from "@/components/limeplay/ui/captions"
import { FallbackPoster } from "@/components/limeplay/ui/fallback-poster"
import { LimeplayLogo } from "@/components/limeplay/ui/limeplay-logo"
import { Media } from "@/components/limeplay/ui/media"
import * as Layout from "@/components/limeplay/ui/player-layout"

import "./styles.css"

export interface VideoPlayerAsset extends TAsset {
  description?: string
  poster?: string
  title?: string
  year?: string
}

export interface VideoPlayerProps extends PlaybackSourceControllerProps<VideoPlayerAsset> {
  children?: React.ReactNode
  className?: string
  debug?: boolean
  /**
   * Controls how the player frame gets its size.
   *
   * `aspect` keeps the default 16:9 box. `fill` lets a height-constrained
   * parent own the player size.
   *
   * @default "aspect"
   */
  layout?: PlayerRootContainerLayout
  /**
   * Props to pass to the underlying video element.
   */
  mediaProps?: Omit<React.VideoHTMLAttributes<HTMLVideoElement>, "as" | "src">
  onPlaybackError?: () => void
}

export const VideoPlayer = React.forwardRef<HTMLDivElement, VideoPlayerProps>(
  function VideoPlayer(
    {
      autoLoad,
      children,
      className,
      debug,
      initialIndex,
      layout = "aspect",
      loading,
      mediaProps,
      onPlaybackError,
      source,
      sourceKey,
    },
    ref
  ) {
    return (
      <MediaProvider debug={debug}>
        <PlayerRootContainer
          className={cn("limeplay-video", className)}
          layout={layout}
          ref={ref}
          tabIndex={-1}
        >
          <PlaybackSourceController
            autoLoad={autoLoad}
            initialIndex={initialIndex}
            loading={loading}
            source={source}
            sourceKey={sourceKey}
          />
          <VideoMediaSessionController />
          <PlayerErrorScreen
            initialIndex={initialIndex}
            loading={loading}
            onPlaybackError={onPlaybackError}
            source={source}
            sourceKey={sourceKey}
          />
          <Layout.PlayerContainer className="size-full min-h-0">
            <FallbackPoster>
              <LimeplayLogo />
            </FallbackPoster>
            <CurrentAssetMedia {...(mediaProps ?? {})} />
            {children}
            <Layout.ControlsContainer
              className={`
                mx-auto w-full
                @3xl/root:max-w-6xl
                @5xl/root:max-w-[1728px]
              `}
            >
              <TopOverlayContainer
                className="
                  px-[5%] pt-[clamp(0.75rem,7svh,4rem)] transition-opacity duration-200
                  group-data-[idle=true]/root:pointer-events-none group-data-[idle=true]/root:opacity-0
                  @3xl/root:px-[min(80px,10%)]
                "
              />
              <CaptionsContainer
                className="
                  px-[5%] pb-[clamp(0.5rem,4svh,1.5rem)]
                  @3xl/root:px-[min(80px,10%)]
                "
              />
              <BottomControls
                className="
                  px-[5%] pb-[clamp(0.75rem,7svh,4rem)] transition-opacity duration-200
                  group-data-[idle=true]/root:pointer-events-none group-data-[idle=true]/root:opacity-0
                  @3xl/root:px-[min(80px,10%)]
                "
              />
            </Layout.ControlsContainer>
          </Layout.PlayerContainer>
        </PlayerRootContainer>
      </MediaProvider>
    )
  }
)

VideoPlayer.displayName = "VideoPlayer"

// TODO: Fix this to FallbackPoster component with multisupport
function CurrentAssetMedia({
  className,
  poster,
  ...mediaProps
}: NonNullable<VideoPlayerProps["mediaProps"]>) {
  const { currentItem } = useAsset<VideoPlayerAsset>()
  const currentPoster = currentItem?.properties.poster

  return (
    <Media
      {...(mediaProps as React.ComponentPropsWithoutRef<typeof Media>)}
      as="video"
      className={cn("size-full bg-black object-contain", className)}
      poster={poster ?? currentPoster}
    />
  )
}
