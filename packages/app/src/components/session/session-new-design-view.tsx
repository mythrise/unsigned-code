import { createUniqueId, type JSX } from "solid-js"
import { NEW_SESSION_CONTENT_WIDTH } from "@/pages/session/new-session-layout"

function UnsignedWordmark() {
  const fill = createUniqueId()
  const mask = createUniqueId()
  const maskGradient = createUniqueId()
  const blur = createUniqueId()

  return (
    <svg viewBox="0 0 720 126" class="h-auto w-full overflow-visible" fill="none" role="img" aria-label="unsigned code">
      <defs>
        <linearGradient id={fill} x1="360" y1="14" x2="360" y2="116" gradientUnits="userSpaceOnUse">
          <stop stop-color="currentColor" stop-opacity="0.96" />
          <stop offset="0.54" stop-color="currentColor" stop-opacity="0.72" />
          <stop offset="1" stop-color="currentColor" stop-opacity="0.18" />
        </linearGradient>
        <linearGradient id={maskGradient} x1="360" y1="18" x2="360" y2="126" gradientUnits="userSpaceOnUse">
          <stop stop-color="white" stop-opacity="0.96" />
          <stop offset="0.62" stop-color="white" stop-opacity="0.72" />
          <stop offset="1" stop-color="white" stop-opacity="0.08" />
        </linearGradient>
        <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="720" height="126">
          <rect width="720" height="126" fill={`url(#${maskGradient})`} />
        </mask>
        <filter id={blur} x="-8%" y="-28%" width="116%" height="164%">
          <feGaussianBlur stdDeviation="4.2" />
        </filter>
      </defs>
      <g mask={`url(#${mask})`}>
        <text
          aria-hidden="true"
          x="8"
          y="99"
          textLength="674"
          lengthAdjust="spacingAndGlyphs"
          fill="currentColor"
          opacity="0.18"
          filter={`url(#${blur})`}
          font-family="Inter, ui-sans-serif, system-ui, sans-serif"
          font-size="106"
          font-weight="520"
          letter-spacing="-4"
        >
          unsigned code
        </text>
        <text
          aria-hidden="true"
          x="8"
          y="99"
          textLength="674"
          lengthAdjust="spacingAndGlyphs"
          fill={`url(#${fill})`}
          opacity="0.68"
          font-family="Inter, ui-sans-serif, system-ui, sans-serif"
          font-size="106"
          font-weight="520"
          letter-spacing="-4"
        >
          unsigned code
        </text>
      </g>
    </svg>
  )
}

function KleinBottleMark() {
  const lineGradient = createUniqueId()

  return (
    <svg
      viewBox="0 0 160 160"
      class="size-full animate-[spin_28s_linear_infinite] motion-reduce:animate-none"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={lineGradient} x1="30" y1="20" x2="132" y2="142" gradientUnits="userSpaceOnUse">
          <stop stop-color="currentColor" stop-opacity="0.2" />
          <stop offset="0.48" stop-color="currentColor" stop-opacity="0.72" />
          <stop offset="1" stop-color="currentColor" stop-opacity="0.12" />
        </linearGradient>
      </defs>
      <ellipse cx="80" cy="116" rx="48" ry="27" stroke={`url(#${lineGradient})`} stroke-width="2" />
      <ellipse cx="80" cy="116" rx="30" ry="14" stroke="currentColor" stroke-opacity="0.18" />
      <path
        d="M67 27c0-8 6-14 14-14s14 6 14 14v43c0 11 9 20 20 20h5c15 0 27 12 27 27s-12 27-27 27H66c-29 0-52-18-52-41 0-19 16-35 39-40 20-4 36 1 47 11"
        stroke={`url(#${lineGradient})`}
        stroke-width="3"
        stroke-linecap="round"
      />
      <path
        d="M67 27v54c0 13 11 24 24 24h27c8 0 14 5 14 12s-6 12-14 12H67c-21 0-38-11-38-26 0-12 11-22 28-25 16-3 31 1 43 10"
        stroke="currentColor"
        stroke-opacity="0.34"
        stroke-width="2"
        stroke-linecap="round"
      />
      <ellipse cx="81" cy="27" rx="14" ry="7" stroke="currentColor" stroke-opacity="0.46" stroke-width="2" />
      <path d="M67 54c8 4 20 4 28 0M67 68c8 4 20 4 28 0" stroke="currentColor" stroke-opacity="0.18" />
    </svg>
  )
}

export function NewSessionDesignView(props: { children: JSX.Element }) {
  return (
    <div data-component="session-new-design" class="relative size-full overflow-hidden bg-v2-background-bg-deep ">
      <div class="absolute inset-x-0 top-[25.375%] flex justify-center px-6">
        <div class={NEW_SESSION_CONTENT_WIDTH}>
          <div class="flex items-center justify-between gap-5 text-v2-background-bg-inverse">
            <div class="min-w-0 flex-1 select-none opacity-90">
              <UnsignedWordmark />
            </div>
            <div class="size-[clamp(64px,9vw,104px)] shrink-0 text-v2-background-bg-inverse opacity-30">
              <KleinBottleMark />
            </div>
          </div>
          <div class="mt-8">{props.children}</div>
        </div>
      </div>
    </div>
  )
}
