import type { CatalogItem, NosOption, SwitchRole } from '../../model/catalog'
import { catalog, cpuLabel, itemLabel, nosLabel, switchesForRole } from '../../model/catalog'
import type { SelectOption, SelectOptionGroup } from './fields'

export function optionLabel(item: CatalogItem): string {
  const notes = [
    item.status === 'alpha' ? 'alpha' : '',
    item.availability === 'eol' ? 'end of life' : '',
    item.availability === 'withdrawn' ? 'withdrawn' : '',
    item.category === 'switch' && !item.status ? 'not on the metal-stack list' : '',
  ].filter(Boolean)
  if (item.category === 'cpu') return cpuLabel(item, ...notes)
  const label =
    item.category === 'memory' ? `${item.description} · ${itemLabel(item.id)}` : itemLabel(item.id)
  return notes.length ? `${label} (${notes.join(', ')})` : label
}

/** Each model appears once. Retired hardware goes last; current ORV3 models
 * stay together even when support is alpha, which their option label retains. */
export function serverOptions(
  items: CatalogItem[],
  currentId?: string,
): (SelectOption | SelectOptionGroup)[] {
  const groups: SelectOptionGroup[] = [
    { label: 'ORV3', options: [] },
    { label: 'Multi-node Servers', options: [] },
    { label: 'Single-node Servers', options: [] },
    { label: 'Alpha', options: [] },
    { label: 'EOL Systems', options: [] },
  ]
  for (const item of items) {
    const group =
      item.availability === 'eol' || item.availability === 'withdrawn'
        ? groups[4]
        : item.rackWidthInches === 21
          ? groups[0]
          : item.status === 'alpha'
            ? groups[3]
            : (item.nodesPerChassis ?? 1) > 1
              ? groups[1]
              : groups[2]
    group.options.push({ value: item.id, label: optionLabel(item) })
  }
  const options: (SelectOption | SelectOptionGroup)[] = groups.filter(
    (group) => group.options.length > 0,
  )
  if (currentId && !items.some((item) => item.id === currentId)) {
    options.push({ value: currentId, label: `${itemLabel(currentId)} (incompatible)` })
  }
  return options
}

/** Every switch model that fits a role, whatever its network's NOS:
 *  picking one the NOS does not run moves the network to one it does. */
export function switchOptions(role: SwitchRole, currentId: string): SelectOption[] {
  const items = switchesForRole(role)
  const options = items.map((item) => ({ value: item.id, label: optionLabel(item) }))
  if (!items.some((item) => item.id === currentId)) {
    options.push({ value: currentId, label: `${itemLabel(currentId)} (incompatible)` })
  }
  return options
}

/** How a NOS is named in the dropdown, with the caveat that matters at the
 *  moment of choosing: Edgecore's distribution is verified by metal-stack
 *  but end-of-life; the others are not in that list. */
export function nosOptionLabel(option: NosOption): string {
  const license = option.licenses['100g']
  const note = option.verified
    ? license && catalog[license]?.availability === 'eol'
      ? 'end of life'
      : ''
    : 'not on the metal-stack list'
  return note ? `${nosLabel(option.id)} (${note})` : nosLabel(option.id)
}
