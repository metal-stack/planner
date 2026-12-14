// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import App from '../App'
import { validatePlan } from '../derive/validate'
import type { Plan } from '../model/plan'
import { templates } from '../model/templates'
import { usePlanStore } from '../store/planStore'
import { runHeadless } from './player'
import {
  demoScript,
  demoStartPlan,
  scriptDuration,
  targetSelector,
  type DemoTarget,
} from './script'

// React warns about updates outside act() unless told this is a test.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** A plan without its generated ids, timestamps and undefined fields, so
 *  two independently built plans compare by content. */
function shape(plan: Plan): unknown {
  const ids = new Map<string, string>()
  const json = JSON.stringify(plan, (key, value: unknown) => {
    if (key === 'createdAt' || key === 'updatedAt') return undefined
    if (typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value)) {
      if (!ids.has(value)) ids.set(value, `id${ids.size}`)
      return ids.get(value)
    }
    return value
  })
  return JSON.parse(json)
}

const production = templates.find((t) => t.id === 'production')!

beforeEach(() => {
  usePlanStore.setState({ plan: demoStartPlan(), activeView: 'plan' })
})

describe('demo script', () => {
  it('builds the Production template from the start plan', () => {
    runHeadless(demoScript)
    const built = usePlanStore.getState().plan
    expect(shape(built)).toEqual(shape(production.build()))
    expect(validatePlan(built).filter((i) => i.severity === 'error')).toEqual([])
  })

  it('never shows a validation error on the way, keystroke by keystroke', () => {
    const errors = new Set<string>()
    const check = () =>
      validatePlan(usePlanStore.getState().plan)
        .filter((i) => i.severity === 'error')
        .forEach((i) => errors.add(i.message))
    for (const step of demoScript) {
      if (step.kind === 'type') {
        // What the player applies: every prefix of the text in turn.
        for (let n = 1; n <= step.text.length; n++) {
          step.act(usePlanStore.getState(), step.text.slice(0, n))
          check()
        }
      } else {
        runHeadless([step])
        check()
      }
    }
    expect([...errors]).toEqual([])
  })

  it('starts from a plan with no racks', () => {
    expect(demoStartPlan().partitions.flatMap((p) => p.racks)).toEqual([])
  })

  it('runs between 60 and 90 seconds at normal speed', () => {
    const seconds = scriptDuration() / 1000
    expect(seconds).toBeGreaterThanOrEqual(60)
    expect(seconds).toBeLessThanOrEqual(90)
  })
})

describe('demo targets in the running app', () => {
  let root: Root
  let container: HTMLElement

  beforeEach(() => {
    container = document.createElement('div')
    document.body.append(container)
    act(() => {
      root = createRoot(container)
      root.render(createElement(App))
    })
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('points only at elements the app shows at that moment', () => {
    const missing: string[] = []
    // runHeadless applies each step synchronously; act() flushes the
    // render it causes before the next step looks for its target.
    for (const step of demoScript) {
      const state = usePlanStore.getState()
      const target: DemoTarget | undefined =
        step.kind === 'view'
          ? { demo: `tab-${step.view}` }
          : step.kind === 'caption'
            ? undefined
            : step.target(state)
      if (target && !container.querySelector(targetSelector(target))) {
        missing.push(targetSelector(target))
      }
      act(() => runHeadless([step]))
    }
    expect(missing).toEqual([])
  })
})
