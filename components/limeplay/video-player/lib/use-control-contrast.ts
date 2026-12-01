"use client"

import { useEffect, type RefObject } from "react"

import { useMediaStore } from "@/components/limeplay/hooks/use-media"

const sampleWidth = 80
const sampleHeight = 45
const colorToLinear = Array.from({ length: 256 }, (_, value) => {
  const srgb = value / 255
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
})

export function useControlContrast(groupsRef: RefObject<HTMLDivElement | null>) {
  const media = useMediaStore((state) => state.mediaElement)
  const visible = useMediaStore((state) => !state.idle || state.debug || state.forceIdle)

  useEffect(() => {
    if (!visible || !(media instanceof HTMLVideoElement) || !groupsRef.current) return

    const video = media
    const groups = Array.from(groupsRef.current.children).filter(
      (child): child is HTMLElement => child instanceof HTMLElement
    )
    const canvas = document.createElement("canvas")
    canvas.width = sampleWidth
    canvas.height = sampleHeight
    const context = canvas.getContext("2d", { willReadFrequently: true })
    if (!context) return

    let lastFrame = ""
    let canReadPixels = true

    function sampleFrame() {
      if (!context || !canReadPixels || video.seeking || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return

      const frame = video.getBoundingClientRect()
      if (!frame.width || !frame.height || !video.videoWidth || !video.videoHeight) return
      const frameKey = `${video.currentTime}:${frame.width}:${frame.height}`
      if (lastFrame === frameKey) return
      lastFrame = frameKey

      // Match object-fit: contain so controls on letterbox bars sample black.
      const scale = Math.min(frame.width / video.videoWidth, frame.height / video.videoHeight)
      const drawnWidth = video.videoWidth * scale * sampleWidth / frame.width
      const drawnHeight = video.videoHeight * scale * sampleHeight / frame.height
      context.fillStyle = "#000"
      context.fillRect(0, 0, sampleWidth, sampleHeight)

      try {
        context.drawImage(
          video, (sampleWidth - drawnWidth) / 2, (sampleHeight - drawnHeight) / 2,
          drawnWidth, drawnHeight
        )
        const { data } = context.getImageData(0, 0, sampleWidth, sampleHeight)
        for (const group of groups) {
          const luminance = averageLuminance(data, group.getBoundingClientRect(), frame)
          // Use two thresholds to keep the controls steady on mid-tone scenes.
          const dark = group.dataset.controlInk === "dark" ? luminance >= 0.17 : luminance >= 0.23
          group.dataset.controlInk = dark ? "dark" : "light"
        }
      } catch {
        // Some sources allow playback but block reading the video pixels.
        canReadPixels = false
        for (const group of groups) delete group.dataset.controlInk
      }
    }

    sampleFrame()
    video.addEventListener("seeked", sampleFrame)
    video.addEventListener("loadeddata", sampleFrame)
    const timer = window.setInterval(sampleFrame, 250)
    return () => {
      window.clearInterval(timer)
      video.removeEventListener("seeked", sampleFrame)
      video.removeEventListener("loadeddata", sampleFrame)
    }
  }, [groupsRef, media, visible])
}

function averageLuminance(pixels: Uint8ClampedArray, group: DOMRect, frame: DOMRect) {
  const left = Math.max(0, Math.floor((group.left - frame.left) * sampleWidth / frame.width))
  const right = Math.min(sampleWidth, Math.ceil((group.right - frame.left) * sampleWidth / frame.width))
  const top = Math.max(0, Math.floor((group.top - frame.top) * sampleHeight / frame.height))
  const bottom = Math.min(sampleHeight, Math.ceil((group.bottom - frame.top) * sampleHeight / frame.height))
  if (right <= left || bottom <= top) return 0

  let total = 0
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      const index = (y * sampleWidth + x) * 4
      total += 0.2126 * colorToLinear[pixels[index]]
        + 0.7152 * colorToLinear[pixels[index + 1]]
        + 0.0722 * colorToLinear[pixels[index + 2]]
    }
  }
  return total / ((right - left) * (bottom - top))
}
