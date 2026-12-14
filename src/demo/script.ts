import { serversForUsage } from '../model/catalog'
import { createEmptyPlan } from '../model/defaults'
import type { Plan } from '../model/plan'
import type { PlannerState, View } from '../store/planStore'
import { CONTROL_PLANE_ANCHOR, fabricAnchor, rackAnchor } from '../views/plan/navigate'

// The demo mode's script: an empty plan built up, click by click, into the
// Production template, then a tour of the derived views. Every step changes
// the plan through the same store actions the editor calls, so the demo
// cannot drift into states the UI could not reach; script.test.ts runs it
// headless and checks that it ends exactly at the template.
//
// The player (player.ts) animates each step: it scrolls to the step's
// target, glides the cursor there, then acts (one character at a time for
// `type`). Durations below are at 1× speed.

/** Where a step points: an element carrying `data-demo`, optionally inside
 *  the element with DOM id `scope` and the server group `group`. */
export interface DemoTarget {
  scope?: string
  group?: string
  demo?: string
}

export function targetSelector(t: DemoTarget): string {
  return [
    t.scope && `#${t.scope}`,
    t.group && `[data-group="${t.group}"]`,
    t.demo && `[data-demo="${t.demo}"]`,
  ]
    .filter(Boolean)
    .join(' ')
}

type Target = (s: PlannerState) => DemoTarget

export type DemoStep =
  /** Shows a caption and holds it for reading. */
  | { kind: 'caption'; title: string; text: string }
  /** Moves the cursor to an element and highlights it, without acting. */
  | { kind: 'point'; target: Target; hold: number }
  /** Clicks a button or picks a dropdown option. */
  | { kind: 'click'; target: Target; act: (s: PlannerState) => void }
  /** Types `text` into a field, applying every prefix as a keystroke. */
  | { kind: 'type'; target: Target; text: string; act: (s: PlannerState, value: string) => void }
  /** Clicks a tab in the header. */
  | { kind: 'view'; view: View }

// Timing at 1×, shared by the player and the duration check in the tests.
export const TIMING = {
  /** Scrolling a target into view. */
  scroll: 450,
  /** Gliding the cursor to a target. */
  move: 650,
  /** Pressing: the ripple before the action lands. */
  press: 300,
  /** Between two typed characters. */
  keystroke: 120,
  /** After every action, so its effect can be seen. */
  settle: 700,
  /** Caption hold: a base plus this much per word. A caption stays up
   *  through the actions after it, so this is only its head start. */
  captionBase: 700,
  captionPerWord: 110,
  /** Looking at a view after switching to it. */
  view: 1200,
} as const

export function stepDuration(step: DemoStep): number {
  const reach = TIMING.scroll + TIMING.move
  switch (step.kind) {
    case 'caption':
      return TIMING.captionBase + TIMING.captionPerWord * step.text.split(/\s+/).length
    case 'point':
      return reach + step.hold
    case 'click':
      return reach + TIMING.press + TIMING.settle
    case 'type':
      return reach + TIMING.press + TIMING.keystroke * step.text.length + TIMING.settle
    case 'view':
      return TIMING.move + TIMING.press + TIMING.settle + TIMING.view
  }
}

/** The empty plan the demo starts from: one partition with no racks, an
 *  unnamed plan and a single management network, so each of them is a step. */
export function demoStartPlan(): Plan {
  const plan = createEmptyPlan()
  plan.name = ''
  const partition = plan.partitions[0]
  partition.racks = []
  partition.fabric = { ...partition.fabric, mgmt: { ...partition.fabric.mgmt, redundant: false } }
  return plan
}

const partition = (s: PlannerState) => s.plan.partitions[0]
const rack = (s: PlannerState, i: number) => partition(s).racks[i]
const group = (s: PlannerState, r: number, g: number) => rack(s, r).servers[g]

const STORAGE_MODEL = 'server-superserver-tn12'

/** Nodes field of group `g` in rack `r`. */
function nodesTarget(r: number, g: number): Target {
  return (s) => ({ scope: rackAnchor(rack(s, r).id), group: group(s, r, g).id, demo: 'nodes' })
}

function setNodes(r: number, g: number) {
  return (s: PlannerState, value: string) =>
    s.patchServerGroup(partition(s).id, rack(s, r).id, group(s, r, g).id, { count: Number(value) })
}

function addRackGroup(): DemoStep {
  return {
    kind: 'click',
    target: (s) => ({ demo: `add-rack-group-${partition(s).id}` }),
    act: (s) => s.addRack(partition(s).id, 'rack-group'),
  }
}

export const demoScript: DemoStep[] = [
  {
    kind: 'caption',
    title: 'Plan a metal-stack installation',
    text: 'We start from an empty plan and build a production setup. The topology, the rack elevations, the address plan and the bill of materials all follow from a few inputs.',
  },
  {
    kind: 'type',
    target: () => ({ demo: 'plan-name' }),
    text: 'Production',
    act: (s, value) => s.setPlanName(value),
  },
  {
    kind: 'caption',
    title: 'Partition',
    text: 'A partition is one failure domain, usually a site or a room. Its machines share one network fabric.',
  },
  { kind: 'point', target: (s) => ({ demo: `partition-name-${partition(s).id}` }), hold: 600 },
  {
    kind: 'caption',
    title: 'Central rack',
    text: 'Every partition has a central rack: internet routers, exit switches and spines for the production network, next to the management switches and servers.',
  },
  { kind: 'point', target: (s) => ({ scope: fabricAnchor(partition(s).id) }), hold: 800 },
  {
    kind: 'caption',
    title: 'Management network',
    text: 'A separate network for switch management and out-of-band access to every server. Redundant means two management spines and two management servers.',
  },
  {
    kind: 'click',
    target: (s) => ({ scope: fabricAnchor(partition(s).id), demo: 'mgmt-redundancy' }),
    act: (s) =>
      s.patchFabric(partition(s).id, {
        mgmt: { ...partition(s).fabric.mgmt, redundant: true },
      }),
  },
  {
    kind: 'caption',
    title: 'Rack group',
    text: "Three physical racks that share the middle rack's leaf pair and management leaf.",
  },
  addRackGroup(),
  {
    kind: 'caption',
    title: 'Nodes, not chassis',
    text: 'We count server nodes and the planner derives the chassis: 112 MicroCloud nodes fill 14 chassis of eight, spread evenly over the three racks.',
  },
  { kind: 'type', target: nodesTarget(0, 0), text: '112', act: setNodes(0, 0) },
  {
    kind: 'caption',
    title: 'Storage servers',
    text: 'A second server group with the storage role. Dropdowns only offer hardware that metal-stack supports for the role.',
  },
  {
    kind: 'click',
    target: (s) => ({ scope: rackAnchor(rack(s, 0).id), demo: 'add-server-group' }),
    act: (s) => s.addServerGroup(partition(s).id, rack(s, 0).id),
  },
  // The count first: three nodes of the new group's default model stay
  // within the rack's power budget, eight storage servers would not.
  { kind: 'type', target: nodesTarget(0, 1), text: '3', act: setNodes(0, 1) },
  {
    kind: 'click',
    target: (s) => ({ scope: rackAnchor(rack(s, 0).id), group: group(s, 0, 1).id, demo: 'role' }),
    act: (s) =>
      // What the Role dropdown does when the current model does not fit
      // the new role: switch to the first compatible model.
      s.patchServerGroup(partition(s).id, rack(s, 0).id, group(s, 0, 1).id, {
        role: 'storage',
        modelId: serversForUsage('storage')[0]?.id ?? STORAGE_MODEL,
        compute: undefined,
        nodeConfigs: {},
      }),
  },
  {
    kind: 'caption',
    title: 'Scaling out',
    text: 'A second rack group doubles the workers. Leaf and spine port budgets are checked as we type.',
  },
  addRackGroup(),
  { kind: 'type', target: nodesTarget(1, 0), text: '112', act: setNodes(1, 0) },
  {
    kind: 'caption',
    title: 'Control plane',
    text: 'metal-stack itself runs on a Kubernetes cluster. A managed cluster orders no hardware; here we buy three nodes, the smallest cluster that keeps etcd quorum.',
  },
  {
    kind: 'click',
    target: () => ({ scope: CONTROL_PLANE_ANCHOR, demo: 'cp-hosting' }),
    act: (s) => s.patchControlPlane({ hosting: 'on-prem' }),
  },
  { kind: 'point', target: () => ({ scope: CONTROL_PLANE_ANCHOR, demo: 'cp-nodes' }), hold: 600 },
  {
    kind: 'caption',
    title: 'Live validation',
    text: 'The side panel tallies nodes and racks and lists every issue, each linked to the section that fixes it.',
  },
  { kind: 'point', target: () => ({ demo: 'side-panel' }), hold: 600 },
  {
    kind: 'caption',
    title: 'Topology',
    text: 'The fabric derived from the plan: routers, exits and spines in the central rack, each rack group as three physical racks below.',
  },
  { kind: 'view', view: 'topology' },
  {
    kind: 'caption',
    title: 'Rack elevations',
    text: "Every physical rack unit by unit, with its estimated power draw against the rack's budget.",
  },
  { kind: 'view', view: 'racks' },
  {
    kind: 'caption',
    title: 'IP address plan',
    text: 'IPv4 and IPv6 ranges for the project networks, Kubernetes and the infrastructure, sized from the switches and servers in the plan.',
  },
  { kind: 'view', view: 'ips' },
  {
    kind: 'caption',
    title: 'Bill of materials',
    text: 'Switches, licenses, servers, NICs and every cable and transceiver, and Show derivation explains every quantity. Export it as CSV or XLSX.',
  },
  { kind: 'view', view: 'bom' },
  {
    kind: 'caption',
    title: 'That is the Production template',
    text: 'Pick it from Templates on the Plan tab to explore it yourself.',
  },
]

/** The script's length at 1× speed, in milliseconds. */
export function scriptDuration(steps: DemoStep[] = demoScript): number {
  return steps.reduce((sum, step) => sum + stepDuration(step), 0)
}
