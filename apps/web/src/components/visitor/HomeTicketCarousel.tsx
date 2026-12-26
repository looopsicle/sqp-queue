"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { VisitorTicket } from "../../data/visitorData";
import { VisitorCopy } from "../../data/visitorI18n";

interface HomeTicketCarouselProps {
  tickets: VisitorTicket[];
  copy: VisitorCopy;
  onSelectTicket: (ticketId: string) => void;
}

export function HomeTicketCarousel({
  tickets,
  copy,
  onSelectTicket,
}: HomeTicketCarouselProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const prevBtnRef = useRef<HTMLButtonElement | null>(null);
  const nextBtnRef = useRef<HTMLButtonElement | null>(null);

  const [activeIndex, setActiveIndex] = useState(0);
  const [settledIndex, setSettledIndex] = useState(0);
  const [announcement, setAnnouncement] = useState("");

  const hasMountedRef = useRef(false);
  const pendingTargetRef = useRef<{ index: number; left: number } | null>(null);
  const rafRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const prevDisabledRef = useRef(true);
  const nextDisabledRef = useRef(tickets.length <= 1);

  const clampedActiveIndex =
    tickets.length === 0 ? 0 : Math.min(activeIndex, tickets.length - 1);

  const getNearestSlideIndex = useCallback(() => {
    const track = trackRef.current;
    if (!track || track.children.length === 0) return 0;
    const scrollLeft = track.scrollLeft;
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < track.children.length; i++) {
      const slide = track.children[i] as HTMLElement;
      const diff = Math.abs(slide.offsetLeft - scrollLeft);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    return bestIdx;
  }, []);

  const handleSettle = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;

    const pending = pendingTargetRef.current;
    const nearest = getNearestSlideIndex();

    if (pending) {
      if (Math.abs(track.scrollLeft - pending.left) > 8 && nearest !== pending.index) {
        return;
      }
      pendingTargetRef.current = null;
    }

    setActiveIndex(nearest);
    setSettledIndex((prevSettled) => {
      if (hasMountedRef.current && prevSettled !== nearest && tickets.length > 0) {
        setAnnouncement(copy.home.announcedSlide(nearest + 1, tickets.length));
      }
      hasMountedRef.current = true;
      return nearest;
    });
  }, [copy.home, getNearestSlideIndex, tickets.length]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    const supportsScrollEnd = "onscrollend" in window;

    const onScroll = () => {
      if (!pendingTargetRef.current) {
        if (rafRef.current === null) {
          rafRef.current = window.requestAnimationFrame(() => {
            rafRef.current = null;
            const nearest = getNearestSlideIndex();
            setActiveIndex((prev) => (prev === nearest ? prev : nearest));
          });
        }
      }

      if (!supportsScrollEnd) {
        if (settleTimerRef.current !== null) {
          window.clearTimeout(settleTimerRef.current);
        }
        settleTimerRef.current = window.setTimeout(() => {
          settleTimerRef.current = null;
          handleSettle();
        }, 120);
      }
    };

    const onScrollEnd = () => {
      handleSettle();
    };

    track.addEventListener("scroll", onScroll, { passive: true });
    if (supportsScrollEnd) {
      track.addEventListener("scrollend", onScrollEnd);
    }

    return () => {
      track.removeEventListener("scroll", onScroll);
      if (supportsScrollEnd) {
        track.removeEventListener("scrollend", onScrollEnd);
      }
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
    };
  }, [getNearestSlideIndex, handleSettle]);

  const isPrevDisabled = clampedActiveIndex <= 0;
  const isNextDisabled = clampedActiveIndex >= tickets.length - 1;

  useEffect(() => {
    if (!prevDisabledRef.current && isPrevDisabled) {
      if (document.activeElement === prevBtnRef.current) {
        nextBtnRef.current?.focus();
      }
    } else if (!nextDisabledRef.current && isNextDisabled) {
      if (document.activeElement === nextBtnRef.current) {
        prevBtnRef.current?.focus();
      }
    }
    prevDisabledRef.current = isPrevDisabled;
    nextDisabledRef.current = isNextDisabled;
  }, [isPrevDisabled, isNextDisabled]);

  const scrollToSlide = (targetIdx: number) => {
    const track = trackRef.current;
    if (!track || tickets.length === 0) return;
    const bounded = Math.max(0, Math.min(targetIdx, tickets.length - 1));
    const slide = track.children[bounded] as HTMLElement | undefined;
    if (!slide) return;

    const targetLeft = slide.offsetLeft;
    pendingTargetRef.current = { index: bounded, left: targetLeft };
    setActiveIndex(bounded);

    const delta = targetLeft - track.scrollLeft;
    if (Math.abs(delta) <= 2) {
      pendingTargetRef.current = null;
      if (settledIndex !== bounded) {
        setSettledIndex(bounded);
        setAnnouncement(copy.home.announcedSlide(bounded + 1, tickets.length));
      }
      return;
    }

    const reducedMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)"
    )?.matches;
    track.scrollBy({
      left: delta,
      behavior: reducedMotion ? "auto" : "smooth",
    });
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label={copy.home.carouselLabel}
      className="relative"
    >
      {/* Controls placed before the track in DOM order */}
      {tickets.length > 1 && (
        <div className="mb-2 flex items-center justify-end gap-2">
          <button
            ref={prevBtnRef}
            type="button"
            disabled={isPrevDisabled}
            aria-label={copy.home.prevSlide}
            onClick={() => {
              const base = pendingTargetRef.current?.index ?? clampedActiveIndex;
              scrollToSlide(base - 1);
            }}
            className="w-8 h-8 rounded-full bg-[#E8EFD9] text-[#263B29] font-extrabold text-[14px] flex items-center justify-center shadow-2xs hover:bg-[#d8e4c4] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer touch-manipulation focus-visible:outline-2 focus-visible:outline-[#4D8B45] focus-visible:outline-offset-2"
          >
            ‹
          </button>
          <button
            ref={nextBtnRef}
            type="button"
            disabled={isNextDisabled}
            aria-label={copy.home.nextSlide}
            onClick={() => {
              const base = pendingTargetRef.current?.index ?? clampedActiveIndex;
              scrollToSlide(base + 1);
            }}
            className="w-8 h-8 rounded-full bg-[#E8EFD9] text-[#263B29] font-extrabold text-[14px] flex items-center justify-center shadow-2xs hover:bg-[#d8e4c4] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer touch-manipulation focus-visible:outline-2 focus-visible:outline-[#4D8B45] focus-visible:outline-offset-2"
          >
            ›
          </button>
        </div>
      )}

      <div
        ref={trackRef}
        tabIndex={0}
        role="group"
        aria-label={copy.home.carouselLabel}
        className="sqp-ticket-carousel-track focus-visible:outline-2 focus-visible:outline-[#4D8B45] focus-visible:outline-offset-2 rounded-2xl"
      >
        {tickets.map((tkt, idx) => {
          const thumbSrc =
            tkt.cardThumbImage === "/assets/visitor/ticket-sqp-express.png"
              ? "/assets/visitor/sqp-express.png"
              : tkt.cardThumbImage;

          return (
            <div
              key={tkt.id}
              role="group"
              aria-roledescription="slide"
              aria-label={copy.home.slideOf(idx + 1, tickets.length)}
              className="sqp-ticket-carousel-slide group flex flex-col bg-transparent drop-shadow-[0_2px_6px_rgba(38,59,41,0.08)] hover:drop-shadow-[0_6px_14px_rgba(38,59,41,0.14)] transition-all"
            >
              <button
                type="button"
                onClick={() => onSelectTicket(tkt.id)}
                className="text-left w-full flex-1 flex flex-col justify-between bg-[#E8EFD9] rounded-t-[18px] pb-3 overflow-hidden cursor-pointer focus-visible:outline-2 focus-visible:outline-[#4D8B45] focus-visible:outline-offset-[-2px]"
              >
                <div>
                  <div className="relative h-[146px] w-full rounded-[16px] overflow-hidden">
                    <img
                      src={thumbSrc}
                      alt={tkt.attractionName}
                      fetchPriority={idx > 0 ? "low" : undefined}
                      loading={idx > 0 ? "lazy" : undefined}
                      width={232}
                      height={146}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    {tkt.queueStatus === "in_queue" && (
                      <span className="absolute top-2.5 right-2.5 bg-[#F2C94C] text-[#263B29] font-extrabold text-[10.5px] px-2.5 py-0.5 rounded-full shadow-xs">
                        {tkt.queuePosition}
                      </span>
                    )}
                    {tkt.isExpired && (
                      <span className="absolute top-2.5 left-2.5 bg-[#FCE8E6] text-[#B42318] font-bold text-[10px] px-2 py-0.5 rounded-full shadow-xs">
                        {copy.statuses.expired}
                      </span>
                    )}
                  </div>

                  <div className="px-3.5 pt-3">
                    <h3 className="font-bold text-[15px] text-[#263B29] leading-tight truncate">
                      {tkt.attractionName}
                    </h3>
                    <p className="text-[12px] text-[#6B665C] mt-0.5 truncate">
                      {tkt.guestSummaryHome}
                    </p>
                  </div>
                </div>

                <div className="px-3.5 mt-3">
                  <span className="inline-flex items-center justify-center bg-[#4D8B45] group-hover:bg-[#3d7236] text-white font-semibold text-[11.5px] px-4 py-1.5 rounded-full transition-colors">
                    {copy.home.viewTicket}
                  </span>
                </div>
              </button>

              {/* Transparent Scalloped Cutout Edge matching Warm Cream (#FFF4DC) */}
              <img
                src="/assets/visitor/ticket-scallop.svg"
                alt=""
                aria-hidden="true"
                className="w-full h-[14px] -mt-[1px] block select-none pointer-events-none shrink-0"
              />
            </div>
          );
        })}
      </div>

      {/* Live status announcement for assistive tech */}
      <p className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </p>

      {/* Slide Markers */}
      {tickets.length > 1 && (
        <nav
          aria-label={copy.home.chooseSlide}
          className="mt-2 flex items-center justify-center gap-1"
        >
          {tickets.map((tkt, idx) => {
            const isCurrent = clampedActiveIndex === idx;
            return (
              <button
                key={tkt.id}
                type="button"
                aria-label={copy.home.goToSlide(idx + 1)}
                aria-current={isCurrent ? "true" : undefined}
                onClick={() => scrollToSlide(idx)}
                className="min-w-[24px] min-h-[24px] flex items-center justify-center cursor-pointer touch-manipulation focus-visible:outline-2 focus-visible:outline-[#4D8B45] rounded-full"
              >
                <span
                  className={`block h-2 rounded-full transition-all ${
                    isCurrent
                      ? "w-6 bg-[#4D8B45] ring-2 ring-[#4D8B45]/25"
                      : "w-2 bg-[#C8D5BE]"
                  }`}
                />
              </button>
            );
          })}
        </nav>
      )}
    </section>
  );
}
