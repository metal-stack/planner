import { describe, expect, it } from 'vitest'
import {
  createEmptyPlan,
  newRack,
  nextGroupName,
  nextRackNames,
  physicalRackNames,
  withLeafNos,
  withRackKind,
  withSwitchNos,
} from './defaults'

function partition() {
  return createEmptyPlan().partitions[0]
}

describe('default rack names', () => {
  it('numbers every physical rack uniquely, a group taking three numbers', () => {
    const p = partition()
    p.racks.push(newRack(p, 'rack-group'))
    p.racks.push(newRack(p, 'single'))
    expect(p.racks.map((r) => r.name)).toEqual(['Rack 1', 'Rack group 1', 'Rack 5'])
    expect(physicalRackNames(p)).toEqual(['Rack 1', 'Rack 2', 'Rack 3', 'Rack 4', 'Rack 5'])
    expect(nextRackNames(p, 3)).toEqual(['Rack 6', 'Rack 7', 'Rack 8'])
    expect(nextGroupName(p)).toBe('Rack group 2')
  })

  it('continues above the highest number instead of reusing a gap', () => {
    const p = partition()
    p.racks.push(newRack(p, 'single'))
    p.racks.push(newRack(p, 'single'))
    p.racks.splice(1, 1) // remove Rack 2
    expect(nextRackNames(p, 1)).toEqual(['Rack 4'])
  })

  it('ignores custom names when numbering', () => {
    const p = partition()
    p.racks[0].name = 'GPU rack'
    expect(nextRackNames(p, 1)).toEqual(['Rack 1'])
  })
})

describe('withRackKind', () => {
  it('turns a single rack into a group and back without duplicating names', () => {
    const p = partition()
    p.racks.push(newRack(p, 'single')) // Rack 2
    const group = withRackKind(p, p.racks[0], 'rack-group')
    expect(group.name).toBe('Rack group 1')
    expect(group.memberNames).toEqual(['Rack 1', 'Rack 3', 'Rack 4'])

    p.racks[0] = group
    const single = withRackKind(p, group, 'single')
    expect(single.name).toBe('Rack 3') // the middle rack, which holds the switches
    expect(single.memberNames).toBeUndefined()
    expect(single.id).toBe(group.id)
  })

  it('leaves a rack of the requested kind unchanged', () => {
    const p = partition()
    expect(withRackKind(p, p.racks[0], 'single')).toBe(p.racks[0])
  })
})

describe('withSwitchNos', () => {
  it('moves the production NOS to one a newly picked switch runs', () => {
    const before = partition().fabric
    const after = withSwitchNos(before, { ...before, spineModelId: 'switch-cx532p' })
    expect(after.nos).toBe('asterfusion-asternos')
    // The management network keeps its own.
    expect(after.mgmt.nos).toBe('broadcom-sonic')
  })

  it('keeps the NOS when the picked switch runs it', () => {
    const before = { ...partition().fabric, nos: 'edgecore-sonic' as const }
    expect(withSwitchNos(before, { ...before, exitModelId: 'switch-as7712' }).nos).toBe(
      'edgecore-sonic',
    )
  })

  it('moves the mgmt NOS on a mgmt switch pick', () => {
    const before = { ...partition().fabric, nos: 'asterfusion-asternos' as const }
    before.mgmt = { ...before.mgmt, nos: 'asterfusion-asternos' }
    const after = withSwitchNos(before, {
      ...before,
      mgmt: { ...before.mgmt, leafModelId: 'switch-as4625' },
    })
    expect(after.mgmt.nos).toBe('broadcom-sonic')
    expect(after.nos).toBe('asterfusion-asternos')
  })

  it('lets an edit that sets the NOS itself keep it', () => {
    const before = partition().fabric
    const after = withSwitchNos(before, {
      ...before,
      spineModelId: 'switch-cx532p',
      nos: 'edgecore-sonic',
    })
    expect(after.nos).toBe('edgecore-sonic')
  })
})

describe('withLeafNos', () => {
  it('gives the rack its own NOS when its new leaf model does not run the partition one', () => {
    const p = partition()
    const rack = p.racks[0]
    const after = withLeafNos(p, rack, { ...rack, leafModelId: 'switch-cx532p' })
    expect(after.nos).toBe('asterfusion-asternos')
    // The partition itself is not touched.
    expect(p.fabric.nos).toBe('broadcom-sonic')
  })

  it('drops the override once the leaf runs the partition NOS again', () => {
    const p = partition()
    const rack = {
      ...p.racks[0],
      leafModelId: 'switch-cx532p',
      nos: 'asterfusion-asternos' as const,
    }
    expect(withLeafNos(p, rack, { ...rack, leafModelId: 'switch-as7726' }).nos).toBeUndefined()
  })

  it('keeps an override the new leaf runs, and one the edit sets itself', () => {
    const p = partition()
    const rack = { ...p.racks[0], nos: 'edgecore-sonic' as const }
    expect(withLeafNos(p, rack, { ...rack, leafModelId: 'switch-as7712' }).nos).toBe(
      'edgecore-sonic',
    )
    const after = withLeafNos(p, p.racks[0], {
      ...p.racks[0],
      leafModelId: 'switch-cx532p',
      nos: 'nvidia-sonic',
    })
    expect(after.nos).toBe('nvidia-sonic')
  })
})
