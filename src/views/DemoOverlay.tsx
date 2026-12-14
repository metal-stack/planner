import { useEffect, useRef } from 'react'
import {
  demoLength,
  keepDemoPlan,
  setLoop,
  setSpeed,
  startDemo,
  stopDemo,
  togglePause,
  useDemoStore,
} from '../demo/player'
import { TIMING } from '../demo/script'
import { ACTION_ICON, Icon } from './icons'

// What the demo mode draws over the app: a click shield, so the plan cannot
// be edited under a running demo (a click pauses it instead), the cursor
// with its press ripple, and the caption card with the player controls.

export default function DemoOverlay() {
  const status = useDemoStore((s) => s.status)
  const caption = useDemoStore((s) => s.caption)
  const cursor = useDemoStore((s) => s.cursor)
  const press = useDemoStore((s) => s.press)
  const step = useDemoStore((s) => s.step)
  const speed = useDemoStore((s) => s.speed)
  const loop = useDemoStore((s) => s.loop)
  const card = useRef<HTMLDivElement>(null)
  const active = status !== 'idle'

  // Escape stops, Space pauses; other keys must not reach the editor
  // (no undo under a running demo). The controls keep their own keys.
  useEffect(() => {
    if (!active) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        stopDemo()
        return
      }
      if (card.current?.contains(e.target as Node)) return
      e.preventDefault()
      e.stopPropagation()
      if (e.key === ' ') togglePause()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [active])

  if (!active) return null
  const finished = status === 'finished'
  const progress = Math.min(step / demoLength, 1)

  return (
    <>
      <div
        className="fixed inset-0 z-[45] cursor-default"
        onPointerDown={() => status === 'playing' && togglePause()}
        aria-hidden
      />

      {cursor && (
        <div
          className="pointer-events-none fixed top-0 left-0 z-[60]"
          style={{
            // The pointer's tip sits about 4 px into its glyph.
            transform: `translate(${cursor.x - 4}px, ${cursor.y - 4}px)`,
            transition: `transform ${TIMING.move / speed}ms ease-in-out`,
          }}
          aria-hidden
        >
          <span
            key={press}
            className={`absolute top-0 left-0 h-10 w-10 rounded-full bg-brand/60 ${press ? 'demo-press' : 'opacity-0'}`}
          />
          <Icon
            icon={ACTION_ICON.pointer}
            className="relative h-7 w-7 fill-ink text-white drop-shadow-md"
          />
        </div>
      )}

      <div
        ref={card}
        className="card fixed bottom-4 left-1/2 z-[60] w-[36rem] max-w-[calc(100vw-2rem)] -translate-x-1/2 overflow-hidden shadow-xl"
      >
        <div className="h-1 bg-gray-100">
          <div
            className="h-full bg-brand transition-[width] duration-500"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
        <div className="px-5 pt-4 pb-3" aria-live="polite">
          {finished ? (
            <>
              <p className="text-base font-semibold">Demo finished</p>
              <p className="mt-1 text-sm text-gray-600">
                Keep the plan the demo built, or go back to your own plan.
              </p>
            </>
          ) : caption ? (
            <>
              <p className="text-base font-semibold">{caption.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-gray-600">{caption.text}</p>
            </>
          ) : (
            <p className="text-sm text-gray-600">Starting the demo…</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 px-5 py-2.5">
          {finished ? (
            <>
              <button type="button" onClick={() => startDemo()} className="btn-secondary">
                <Icon icon={ACTION_ICON.reset} />
                Replay
              </button>
              <button type="button" onClick={keepDemoPlan} className="btn-secondary">
                Keep this plan
              </button>
              <button type="button" onClick={stopDemo} className="btn-primary ml-auto">
                Back to my plan
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={togglePause}
                className="btn-secondary w-24"
                title={status === 'paused' ? 'Resume (Space)' : 'Pause (Space)'}
              >
                <Icon icon={status === 'paused' ? ACTION_ICON.play : ACTION_ICON.pause} />
                {status === 'paused' ? 'Resume' : 'Pause'}
              </button>
              <button
                type="button"
                onClick={() => startDemo()}
                className="btn-secondary"
                title="Restart from the beginning"
              >
                <Icon icon={ACTION_ICON.reset} />
                Restart
              </button>
              <button
                type="button"
                onClick={() => setSpeed(speed === 1 ? 2 : 1)}
                className="btn-secondary w-14 justify-center tabular-nums"
                title="Playback speed"
              >
                {speed}×
              </button>
              <button
                type="button"
                onClick={() => setLoop(!loop)}
                aria-pressed={loop}
                className={loop ? 'btn-primary' : 'btn-secondary'}
                title="Start over after the end, for an unattended screen"
              >
                <Icon icon={ACTION_ICON.loop} />
                Loop
              </button>
              <button
                type="button"
                onClick={stopDemo}
                className="btn-secondary ml-auto"
                title="Stop and go back to your plan (Esc)"
              >
                <Icon icon={ACTION_ICON.close} />
                Stop
              </button>
            </>
          )}
        </div>
      </div>
    </>
  )
}
