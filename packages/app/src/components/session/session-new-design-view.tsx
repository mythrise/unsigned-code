import { createUniqueId, type JSX } from "solid-js"
import { NEW_SESSION_CONTENT_WIDTH } from "@/pages/session/new-session-layout"

const GLYPHS = {
  u: ["....", "#..#", "#..#", "#..#", "#..#", "####"],
  n: ["....", "###.", "#..#", "#..#", "#..#", "#..#"],
  a: ["....", ".##.", "#..#", "####", "#..#", "#..#"],
  s: ["....", "####", "#...", "####", "...#", "####"],
  i: [".##.", "....", ".##.", ".##.", ".##.", ".##."],
  g: ["....", ".###", "#...", "#.##", "#..#", ".###"],
  e: ["....", "####", "#...", "###.", "#...", "####"],
  d: ["...#", "####", "#..#", "#..#", "#..#", "####"],
} as const

const WORDMARK = ["u", "n", "a", "n", "s", "i", "g", "n", "e", "d"] as const
const CELL_WIDTH = 18.4615
const CELL_HEIGHT = 18.4286
const GLYPH_STEP = CELL_WIDTH * 5
const WORDMARK_WIDTH = CELL_WIDTH * (WORDMARK.length * 4 + WORDMARK.length - 1)
const WORDMARK_CELLS = WORDMARK.flatMap((glyph, glyphIndex) =>
  GLYPHS[glyph].flatMap((row, rowIndex) =>
    [...row].flatMap((cell, columnIndex) =>
      cell === "#"
        ? [
            {
              x: glyphIndex * GLYPH_STEP + columnIndex * CELL_WIDTH,
              y: rowIndex * CELL_HEIGHT,
            },
          ]
        : [],
    ),
  ),
)

/**
 * A brand-specific companion to OpenCode's WordmarkV2. It deliberately uses
 * the same modular geometry, quiet opacity and lower-edge fade instead of a
 * stretched system font, so the mark is identical on every desktop platform.
 */
function UnassignedWordmark() {
  const mask = createUniqueId()
  const maskGradient = createUniqueId()

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${WORDMARK_WIDTH} 129`}
      class="unassigned-wordmark h-auto w-full overflow-visible"
      fill="none"
      role="img"
      aria-label="unassigned"
    >
      <g opacity="0.6">
        <g mask={`url(#${mask})`}>
          <g fill="currentColor" opacity="0.16">
            {WORDMARK_CELLS.map((cell) => (
              <rect x={cell.x} y={cell.y} width={CELL_WIDTH} height={CELL_HEIGHT} />
            ))}
          </g>
        </g>
      </g>
      <defs>
        <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width={WORDMARK_WIDTH} height="129">
          <rect width={WORDMARK_WIDTH} height="129" fill={`url(#${maskGradient})`} />
        </mask>
        <linearGradient
          id={maskGradient}
          x1={WORDMARK_WIDTH / 2}
          y1="68"
          x2={WORDMARK_WIDTH / 2}
          y2="129"
          gradientUnits="userSpaceOnUse"
        >
          <stop stop-color="white" stop-opacity="0.7" />
          <stop offset="1" stop-color="white" stop-opacity="0" />
        </linearGradient>
      </defs>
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
        <div class="w-full">
          <div class="relative mx-auto w-full max-w-[840px] text-v2-background-bg-inverse">
            <UnassignedWordmark />
            <div class="pointer-events-none absolute left-full top-1/2 ml-5 hidden size-[92px] -translate-y-1/2 text-v2-background-bg-inverse opacity-20 min-[1180px]:block">
              <KleinBottleMark />
            </div>
          </div>
          <div class={`mx-auto mt-8 ${NEW_SESSION_CONTENT_WIDTH}`}>{props.children}</div>
        </div>
      </div>
    </div>
  )
}
