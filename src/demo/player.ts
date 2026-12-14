import { create } from 'zustand'
import type { PersistStorage } from 'zustand/middleware'
import type { Plan } from '../model/plan'
import { usePlanStore, type PlannerState, type View } from '../store/planStore'
import { useToastStore } from '../store/toastStore'
import {
  demoScript,
  demoStartPlan,
  targetSelector,
  TIMING,
  type DemoStep,
  type DemoTarget,
} from './script'

// Plays the demo script in the live app. While it runs, the user's own plan
// is out of reach: it is snapshotted on start, the plan store stops writing
// to localStorage and stops recording undo history, and stopping puts all
// of it back. Only "Keep this plan" turns the demo's result into a normal,
// undoable edit.

export type DemoStatus = 'idle' | 'playing' | 'paused' | 'finished'

interface Caption {
  title: string
  text: string
}

interface DemoState {
  status: DemoStatus
  /** Index of the step being played, for the progress bar. */
  step: number
  caption: Caption | null
  /** Cursor position in viewport pixels; null hides it. */
  cursor: { x: number; y: number } | null
  /** Bumped on every press, so the ripple restarts. */
  press: number
  speed: 1 | 2
  loop: boolean
}

export const useDemoStore = create<DemoState>()(() => ({
  status: 'idle',
  step: 0,
  caption: null,
  cursor: null,
  press: 0,
  speed: 1,
  loop: false,
}))

const set = useDemoStore.setState
const get = useDemoStore.getState

/** Applies the script to the plan store without any animation: what the
 *  player does, minus the waiting. `before` runs ahead of every step. */
export function runHeadless(
  steps: DemoStep[],
  before?: (step: DemoStep, state: PlannerState) => void,
): void {
  for (const step of steps) {
    const state = usePlanStore.getState()
    before?.(step, state)
    applyStep(step, state)
  }
}

function applyStep(step: DemoStep, state: PlannerState): void {
  if (step.kind === 'click') step.act(state)
  else if (step.kind === 'type') step.act(state, step.text)
  else if (step.kind === 'view') state.setActiveView(step.view)
}

// --- Snapshot and restore -------------------------------------------------

interface Snapshot {
  plan: Plan
  activeView: View
  scrollY: number
  storage: PersistStorage<unknown> | undefined
}

let snapshot: Snapshot | null = null

const noStorage: PersistStorage<unknown> = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
}

function takeSnapshot(): void {
  const { plan, activeView } = usePlanStore.getState()
  snapshot = {
    plan,
    activeView,
    scrollY: window.scrollY,
    storage: usePlanStore.persist.getOptions().storage as PersistStorage<unknown> | undefined,
  }
  usePlanStore.temporal.getState().pause()
  usePlanStore.persist.setOptions({ storage: noStorage as never })
}

function restoreSnapshot(): void {
  if (!snapshot) return
  const { plan, activeView, scrollY, storage } = snapshot
  snapshot = null
  // Still paused and detached from localStorage: the stored plan is the
  // one restored here, so nothing needs writing.
  usePlanStore.setState({ plan, activeView })
  if (storage) usePlanStore.persist.setOptions({ storage: storage as never })
  usePlanStore.temporal.getState().resume()
  requestAnimationFrame(() => window.scrollTo({ top: scrollY }))
}

// --- Playback ---------------------------------------------------------------

/** Every run gets a token; a stopped or restarted run notices its token is
 *  stale at its next wait and ends. */
let run = 0

class Cancelled extends Error {}

async function wait(ms: number, token: number): Promise<void> {
  let left = ms
  while (left > 0) {
    if (token !== run) throw new Cancelled()
    if (get().status === 'paused') {
      await new Promise((r) => setTimeout(r, 100))
      continue
    }
    const slice = Math.min(left, 50)
    await new Promise((r) => setTimeout(r, slice))
    left -= slice * get().speed
  }
  if (token !== run) throw new Cancelled()
}

let highlighted: Element | null = null

function highlight(el: Element | null): void {
  highlighted?.classList.remove('demo-target')
  highlighted = el
  el?.classList.add('demo-target')
}

function find(target: DemoTarget): HTMLElement | null {
  return document.querySelector<HTMLElement>(targetSelector(target))
}

/** Scrolls the target into view, glides the cursor onto it and highlights it. */
async function reach(target: DemoTarget, token: number): Promise<HTMLElement | null> {
  const el = find(target)
  if (!el) return null
  // Scroll only when the element is not comfortably visible already.
  const box = el.getBoundingClientRect()
  if (box.top < 80 || box.bottom > window.innerHeight - 180) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
  await wait(TIMING.scroll, token)
  const r = el.getBoundingClientRect()
  // Fields: aim at the control, not the label above it.
  const control = el.querySelector('input, select') ?? el
  const c = control.getBoundingClientRect()
  const big = r.height > 120
  set({
    cursor: {
      x: big ? r.left + 40 : c.left + Math.min(c.width / 2, 60),
      y: big ? r.top + 28 : c.top + c.height / 2,
    },
  })
  highlight(el)
  await wait(TIMING.move, token)
  return el
}

async function press(token: number): Promise<void> {
  set((s) => ({ press: s.press + 1 }))
  await wait(TIMING.press, token)
}

async function playStep(step: DemoStep, token: number): Promise<void> {
  const plan = () => usePlanStore.getState()
  switch (step.kind) {
    case 'caption': {
      set({ caption: { title: step.title, text: step.text } })
      const words = step.text.split(/\s+/).length
      await wait(TIMING.captionBase + TIMING.captionPerWord * words, token)
      return
    }
    case 'point':
      await reach(step.target(plan()), token)
      await wait(step.hold, token)
      return
    case 'click':
      await reach(step.target(plan()), token)
      await press(token)
      step.act(plan())
      await wait(TIMING.settle, token)
      return
    case 'type':
      await reach(step.target(plan()), token)
      await press(token)
      for (let i = 1; i <= step.text.length; i++) {
        step.act(plan(), step.text.slice(0, i))
        await wait(TIMING.keystroke, token)
      }
      await wait(TIMING.settle, token)
      return
    case 'view':
      highlight(null)
      await reach({ demo: `tab-${step.view}` }, token)
      await press(token)
      plan().setActiveView(step.view)
      window.scrollTo({ top: 0, behavior: 'smooth' })
      highlight(null)
      await wait(TIMING.settle + TIMING.view, token)
      return
  }
}

async function playFromStart(token: number): Promise<void> {
  usePlanStore.setState({ plan: demoStartPlan(), activeView: 'plan' })
  window.scrollTo({ top: 0 })
  set({ step: 0, caption: null, cursor: null })
  for (let i = 0; i < demoScript.length; i++) {
    set({ step: i })
    await playStep(demoScript[i], token)
  }
  highlight(null)
  set({ step: demoScript.length, cursor: null })
}

async function loop(token: number): Promise<void> {
  try {
    for (;;) {
      await playFromStart(token)
      if (!get().loop) break
      await wait(4000, token)
    }
    set({ status: 'finished' })
  } catch (err) {
    if (!(err instanceof Cancelled)) throw err
  }
}

/** Starts the demo; a running demo restarts from the beginning. */
export function startDemo(options: { loop?: boolean } = {}): void {
  if (!snapshot) takeSnapshot()
  highlight(null)
  const token = ++run
  set({ status: 'playing', ...(options.loop !== undefined && { loop: options.loop }) })
  void loop(token)
}

export function togglePause(): void {
  const { status } = get()
  if (status === 'playing') set({ status: 'paused' })
  else if (status === 'paused') set({ status: 'playing' })
}

/** Ends the demo and puts the user's plan back. */
export function stopDemo(): void {
  run++
  highlight(null)
  set({ status: 'idle', caption: null, cursor: null, step: 0 })
  restoreSnapshot()
}

/** Ends the demo but keeps the plan it built, as one undoable edit. */
export function keepDemoPlan(): void {
  const built = usePlanStore.getState().plan
  stopDemo()
  usePlanStore.getState().replacePlan(built)
  useToastStore.getState().notify('Kept the plan from the demo.', {
    action: { label: 'Undo', onClick: () => usePlanStore.temporal.getState().undo() },
  })
}

export function setSpeed(speed: 1 | 2): void {
  set({ speed })
}

export function setLoop(loop: boolean): void {
  set({ loop })
}

export const demoLength = demoScript.length
