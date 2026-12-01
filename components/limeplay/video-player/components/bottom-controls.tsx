"use client"

import { useRef } from "react"

import { CaptionsStateControl } from "@/components/limeplay/video-player/components/captions-state-control"
import { FullscreenControl } from "@/components/limeplay/video-player/components/fullscreen-control"
import { PictureInPictureControl } from "@/components/limeplay/video-player/components/pip-control"
import { PlaybackStateControl } from "@/components/limeplay/video-player/components/playback-state-control"
import { PlaybackSpeedControl } from "@/components/limeplay/video-player/components/playback-speed-control"
import { Playlist } from "@/components/limeplay/video-player/components/playlist"
import { PlaylistNextControl } from "@/components/limeplay/video-player/components/playlist-navigation-controls"
import { TimelineSliderControl } from "@/components/limeplay/video-player/components/timeline-slider-control"
import { VolumeGroupControl } from "@/components/limeplay/video-player/components/volume-group-control"
import { useControlContrast } from "@/components/limeplay/video-player/lib/use-control-contrast"
import * as Layout from "@/components/limeplay/ui/player-layout"

export interface BottomControlsProps {
  className?: string
}

export function BottomControls({ className }: BottomControlsProps) {
  const groups = useRef<HTMLDivElement>(null)
  useControlContrast(groups)

  return (
    <Layout.ControlsBottomContainer className={className}>
      <div
        ref={groups}
        className="
          grid grid-cols-[1fr_auto] items-center gap-1
          @3xl/root:grid-cols-[1fr_3fr_1fr] @3xl/root:gap-2
        "
      >
        <div
          className="
            col-start-1 row-start-2 flex flex-row items-center gap-2 justify-self-start
            @3xl/root:col-start-1 @3xl/root:row-start-1
          "
        >
          <PlaybackStateControl />
          <PlaylistNextControl />
          <VolumeGroupControl />
        </div>

        <div
          className="
            col-span-2 col-start-1 row-start-1 w-full
            @3xl/root:col-span-1 @3xl/root:col-start-2 @3xl/root:row-start-1
          "
        >
          <TimelineSliderControl />
        </div>

        <div
          className="
            col-start-2 row-start-2 flex flex-row items-center gap-2 justify-self-end
            @3xl/root:col-start-3 @3xl/root:row-start-1
          "
        >
          <PlaybackSpeedControl />
          <CaptionsStateControl />
          <PictureInPictureControl />
          <Playlist />
          <FullscreenControl />
        </div>
      </div>
    </Layout.ControlsBottomContainer>
  )
}
