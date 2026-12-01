"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useCallback, useRef, useState } from "react";
import s from "./changelog.module.css";

const VideoPlayer = dynamic(
  () => import("@/components/limeplay/video-player/player").then((module) => module.VideoPlayer),
  { ssr: false },
);

const reducedMotion = "(prefers-reduced-motion: reduce)";

export function ChangelogVideo({ src, poster, title }: { src: string; poster?: string; title: string }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const shouldPlay = useRef(true);
  const [phase, setPhase] = useState<"idle" | "loading" | "opening" | "open" | "closing">("idle");

  const playWhenReady = useCallback((video: HTMLVideoElement | null) => {
    if (!shouldPlay.current || !video || video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) return;
    shouldPlay.current = false;
    // Sound is on by default. The Play click allows that. If the browser still blocks it, play muted.
    video.muted = false;
    void video.play().catch(() => {
      video.muted = true;
      return video.play().catch(() => undefined);
    });
  }, []);

  const showPlayer = useCallback(() => {
    const modal = dialog.current;
    if (!modal || modal.open) return;
    modal.showModal();
    if (window.matchMedia(reducedMotion).matches) {
      setPhase("open");
      playWhenReady(modal.querySelector("video"));
    } else {
      setPhase("opening");
    }
  }, [playWhenReady]);

  const showPlaybackError = useCallback(() => {
    shouldPlay.current = true;
    showPlayer();
  }, [showPlayer]);

  function closePlayer() {
    const modal = dialog.current;
    if (!modal?.open) return;
    modal.querySelector("video")?.pause();
    if (window.matchMedia(reducedMotion).matches) modal.close();
    else setPhase("closing");
  }

  return <div className={s.media}>
    <div className={s.preview}>
      {poster && <Image className={s.poster} src={poster} alt="" fill unoptimized />}
      <button
        className={s.play}
        type="button"
        aria-label={`Play ${title}`}
        aria-haspopup="dialog"
        aria-disabled={phase === "loading"}
        onClick={() => { if (phase === "idle") setPhase("loading"); }}
        ref={trigger}
      >
        <span className={s.playIcon} aria-hidden="true" />
      </button>
      <div className={s.videoLoading} role="status">
        {phase === "loading" && <>
          <span className={s.playIcon} aria-hidden="true" />
          <span className={s.loadingText}>Loading video</span>
        </>}
      </div>
    </div>
    <dialog
      className={s.theater}
      aria-label={title}
      data-closing={phase === "closing"}
      ref={dialog}
      onCancel={(event) => { event.preventDefault(); closePlayer(); }}
      onPointerDown={(event) => { if (event.target === event.currentTarget) closePlayer(); }}
      onClose={() => {
        shouldPlay.current = true;
        setPhase("idle");
        trigger.current?.focus();
      }}
    >
      <button className={s.closeVideo} type="button" aria-label="Close video" onClick={closePlayer}>
        <span aria-hidden="true">×</span>
      </button>
      <div
        className={s.theaterScreen}
        onAnimationEnd={(event) => {
          if (event.target !== event.currentTarget) return;
          if (phase === "closing") {
            dialog.current?.close();
            return;
          }
          if (phase === "opening") {
            setPhase("open");
            playWhenReady(event.currentTarget.querySelector("video"));
          }
        }}
      >
        {phase !== "idle" && <VideoPlayer
          source={src}
          layout="fill"
          onPlaybackError={showPlaybackError}
          mediaProps={{
            poster, playsInline: true, preload: "auto", "aria-label": title,
            onCanPlay: (event) => {
              if (phase === "open") playWhenReady(event.currentTarget);
              else showPlayer();
            },
          }}
        />}
      </div>
    </dialog>
  </div>;
}
