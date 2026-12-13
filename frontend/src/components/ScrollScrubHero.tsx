import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUpRight } from 'lucide-react';

interface ScrollScrubHeroProps {
  onOpenLogin: () => void;
}

export function ScrollScrubHero({ onOpenLogin }: ScrollScrubHeroProps) {
  const trackRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const spaceOverlayRef = useRef<HTMLDivElement | null>(null);
  const campusOverlayRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  const [useMobileFallback, setUseMobileFallback] = useState(() => {
    if (typeof window === 'undefined') return false;
    const ua = navigator.userAgent || '';
    const isAndroidWebView = /Android/i.test(ua) && /wv|Version\/[\d.]+/i.test(ua);
    const isSmallTouch = window.innerWidth < 768 && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
    return isAndroidWebView || isSmallTouch;
  });

  useEffect(() => {
    const checkMode = () => {
      const ua = navigator.userAgent || '';
      const isAndroidWebView = /Android/i.test(ua) && /wv|Version\/[\d.]+/i.test(ua);
      const isSmallTouch = window.innerWidth < 768 && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
      setUseMobileFallback(isAndroidWebView || isSmallTouch);
    };
    window.addEventListener('resize', checkMode);
    return () => window.removeEventListener('resize', checkMode);
  }, []);

  useEffect(() => {
    let rafId = 0;
    let isRunning = false;
    let targetProgress = 0;
    let currentProgress = 0;
    let pendingSeekTime: number | null = null;

    const computeScrollProgress = () => {
      const track = trackRef.current;
      if (!track) return 0;
      const rect = track.getBoundingClientRect();
      const scrollableDistance = Math.max(1, track.offsetHeight - window.innerHeight);
      const scrolled = Math.min(Math.max(-rect.top, 0), scrollableDistance);
      return scrolled / scrollableDistance;
    };

    const seekVideoSafely = (video: HTMLVideoElement, nextTime: number) => {
      if (video.readyState < 1 || !Number.isFinite(video.duration) || video.duration <= 0) return;
      if (Math.abs(video.currentTime - nextTime) <= 0.025) return;
      if (video.seeking) {
        pendingSeekTime = nextTime;
        return;
      }
      pendingSeekTime = null;
      video.currentTime = nextTime;
    };

    const applyVisualState = (p: number) => {
      if (useMobileFallback) {
        // Silky 60 FPS GPU-accelerated zoom/descend effect for mobile & Android WebView
        const img = bgImgRef.current;
        if (img) {
          const scale = 1.0 + p * 0.52;
          const translateY = p * -4;
          img.style.transform = `translate3d(0, ${translateY.toFixed(2)}%, 0) scale(${scale.toFixed(4)})`;
        }
      } else {
        const video = videoRef.current;
        if (video && video.readyState >= 1 && Number.isFinite(video.duration) && video.duration > 0) {
          seekVideoSafely(video, p * video.duration);
        }
      }

      // 0% - 30%: Space View (crisp), 30% - 60%: smooth fade out + upward translate
      const spaceEl = spaceOverlayRef.current;
      if (spaceEl) {
        const fadeOut = p <= 0.3 ? 1 : p >= 0.6 ? 0 : 1 - (p - 0.3) / 0.3;
        const translateY = p <= 0.3 ? 0 : Math.min(48, ((p - 0.3) / 0.3) * 48);
        spaceEl.style.opacity = fadeOut.toFixed(3);
        spaceEl.style.transform = `translate3d(0, -${translateY.toFixed(1)}px, 0)`;
        spaceEl.style.pointerEvents = fadeOut > 0.15 ? 'auto' : 'none';
      }

      // 70% - 100%: Campus Arrival card fades in smoothly (0.70 -> 0.85)
      const campusEl = campusOverlayRef.current;
      if (campusEl) {
        const fadeIn = p < 0.7 ? 0 : p >= 0.85 ? 1 : (p - 0.7) / 0.15;
        const translateY = p < 0.7 ? 28 : Math.max(0, 28 - ((p - 0.7) / 0.15) * 28);
        campusEl.style.opacity = fadeIn.toFixed(3);
        campusEl.style.transform = `translate3d(0, ${translateY.toFixed(1)}px, 0)`;
        campusEl.style.pointerEvents = fadeIn > 0.15 ? 'auto' : 'none';
      }

      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${p.toFixed(4)})`;
      }
    };

    const tick = () => {
      targetProgress = computeScrollProgress();
      const diff = targetProgress - currentProgress;
      currentProgress += diff * (useMobileFallback ? 0.22 : 0.16);
      if (Math.abs(diff) < 0.0008) {
        currentProgress = targetProgress;
        applyVisualState(currentProgress);
        isRunning = false;
        rafId = 0;
        return;
      }
      applyVisualState(currentProgress);
      rafId = window.requestAnimationFrame(tick);
    };

    const kick = () => {
      if (!isRunning) {
        isRunning = true;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onSeeked = () => {
      const video = videoRef.current;
      if (video && pendingSeekTime !== null) {
        const t = pendingSeekTime;
        pendingSeekTime = null;
        if (Math.abs(video.currentTime - t) > 0.025) {
          video.currentTime = t;
        }
      }
    };

    const onLoadedMetadata = () => {
      applyVisualState(computeScrollProgress());
    };

    const video = videoRef.current;
    video?.addEventListener('loadedmetadata', onLoadedMetadata);
    video?.addEventListener('seeked', onSeeked);
    window.addEventListener('scroll', kick, { passive: true });
    window.addEventListener('resize', kick, { passive: true });

    currentProgress = computeScrollProgress();
    applyVisualState(currentProgress);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      video?.removeEventListener('loadedmetadata', onLoadedMetadata);
      video?.removeEventListener('seeked', onSeeked);
      window.removeEventListener('scroll', kick);
      window.removeEventListener('resize', kick);
    };
  }, [useMobileFallback]);

  const scrollToAbout = () => {
    const el = document.getElementById('about');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section
      id="home"
      ref={trackRef}
      className={`relative ${useMobileFallback ? 'h-[240vh]' : 'h-[350vh]'} bg-[#07060E]`}
    >
      <div className="sticky top-0 h-screen w-full overflow-hidden">
        {useMobileFallback ? (
          <img
            ref={bgImgRef}
            src="/campus-bg.png"
            alt="Canara Engineering College Campus"
            loading="eager"
            decoding="async"
            className="w-full h-full object-cover will-change-transform origin-center"
            style={{ transform: 'translate3d(0, 0%, 0) scale(1)' }}
          />
        ) : (
          <video
            ref={videoRef}
            src="/campus-zoom-smooth.mp4"
            poster="/campus-bg.png"
            muted
            playsInline
            preload="auto"
            className="w-full h-full object-cover will-change-transform"
          />
        )}

        {/* Deep Space & Contrast Scrim */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#07060E]/65 via-[#07060E]/25 to-[#07060E]/85 pointer-events-none" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(124,58,237,0.16),transparent_65%)] pointer-events-none" />

        {/* Phase 1 (0% - 30%): Space View Hero Overlay */}
        <div
          ref={spaceOverlayRef}
          className="absolute inset-0 flex flex-col items-center justify-center text-center px-4 sm:px-6 will-change-transform"
        >
          <h1 className="text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-[0.06em] text-white drop-shadow-[0_4px_30px_rgba(0,0,0,0.75)] max-w-5xl">
            CAMPUS FLOW INTELLIGENCE
          </h1>

          <p className="mt-4 text-sm sm:text-base lg:text-lg tracking-[0.18em] text-white/85 font-medium max-w-2xl">
            SMARTER CAMPUS OPERATIONS — ZERO GUESSWORK
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={onOpenLogin}
              className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] text-white font-semibold text-sm sm:text-base transition-all shadow-[0_0_32px_rgba(124,58,237,0.6)] cursor-pointer"
            >
              <span>Login</span>
              <ArrowUpRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={scrollToAbout}
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-white/[0.07] hover:bg-white/[0.14] backdrop-blur-md border border-white/15 text-white font-medium text-sm sm:text-base transition-all cursor-pointer"
            >
              <span>Scroll to Descend</span>
              <ArrowDown className="w-4 h-4 text-[#A78BFA]" />
            </button>
          </div>
        </div>

        {/* Phase 3 (70% - 100%): Campus Arrival Overlay */}
        <div
          ref={campusOverlayRef}
          style={{ opacity: 0, pointerEvents: 'none' }}
          className="absolute inset-x-0 bottom-12 sm:bottom-16 flex justify-center px-4 sm:px-6 will-change-transform"
        >
          <div className="max-w-2xl w-full rounded-2xl bg-[#0B0A14]/45 backdrop-blur-md sm:backdrop-blur-xl border border-white/15 border-t-white/25 p-6 sm:p-7 text-center shadow-[0_16px_48px_rgba(0,0,0,0.35),0_0_50px_rgba(124,58,237,0.28)]">
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#A78BFA] font-semibold">
              Aerial Campus Arrival — 2026–27 Academic Term
            </p>
            <h2 className="mt-2 text-xl sm:text-2xl font-bold text-white">
              Welcome to Unified Smart Campus Operations
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-white/75 leading-relaxed">
              Live attendance monitoring, early academic risk scoring, SLA-backed escalation workflows, and centralized institutional records in one command hub.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={scrollToAbout}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-white text-[#07060E] hover:bg-[#7C3AED] hover:text-white font-semibold text-xs sm:text-sm transition-all cursor-pointer"
              >
                <span>Explore Portal</span>
                <ArrowDown className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onOpenLogin}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-white font-medium text-xs sm:text-sm transition-all cursor-pointer"
              >
                <span>Login</span>
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Scrub Progress Indicator */}
        <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/10 pointer-events-none">
          <div
            ref={progressBarRef}
            style={{ transform: 'scaleX(0)' }}
            className="h-full origin-left bg-gradient-to-r from-[#7C3AED] via-[#A78BFA] to-[#38BDF8]"
          />
        </div>
      </div>
    </section>
  );
}
