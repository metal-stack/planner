import {
  availableDimmSlots,
  catalog,
  cpuLabel,
  cpusForServer,
  drivesForServer,
  rackUnit,
  defaultNicId,
  dimmsForServer,
  driveOptions,
  gpusForServer,
  itemLabel,
  nicsForServer,
  serversForUsage,
  type CatalogItem,
} from '../../model/catalog'
import { useState } from 'react'
import { chassisPositions, groupConfig, nodeConfig } from '../../model/nodeConfig'
import type { DriveConfig, Nos, NodeConfig, Partition, Rack, ServerGroup } from '../../model/plan'
import { nodeSizes, resolveNodeCompute } from '../../model/sizes'
import { formatTally, rackNodes } from '../../derive/nodes'
import { formatGbps, formatRatio, rackBandwidth } from '../../derive/bandwidth'
import { issuesFor, leafPortsAvailable, leafPortsNeeded, type Issue } from '../../derive/validate'
import HoverHint from '../HoverHint'
import { usePlanStore } from '../../store/planStore'
import { DOCS } from './docs'
import { NumberField, SelectField } from './fields'
import IssueBadges from './IssueBadges'
import { rackAnchor } from './navigate'
import { ACTION_ICON, Icon, SECTION_ICON } from '../icons'
import RackWidthField from './RackWidthField'
import { leafNosOptions, optionLabel, serverOptions, switchOptions } from './options'

/** Catalog choices with an optional default and any incompatible current selection. */
function catalogOptions(items: CatalogItem[], id?: string, defaultLabel?: string) {
  const options = items.map((item) => ({ value: item.id, label: optionLabel(item) }))
  if (defaultLabel) options.unshift({ value: '', label: defaultLabel })
  if (id && !options.some((option) => option.value === id)) {
    const label = catalog[id] ? optionLabel(catalog[id]) : id
    options.push({ value: id, label: `${label} (incompatible)` })
  }
  return options
}

/** Node selector chip in the Node configuration menu: `custom` marks a node
 *  carrying its own configuration. */
function NodeButton({
  active,
  custom,
  onClick,
  children,
}: {
  active: boolean
  custom?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded border px-2 py-1 text-xs font-medium transition-colors ${
        active
          ? 'border-ink bg-ink text-white'
          : custom
            ? 'border-brand-strong bg-white font-semibold text-brand-strong hover:bg-white/60'
            : 'border-gray-300 bg-white text-gray-700 hover:bg-white/60'
      }`}
    >
      {children}
    </button>
  )
}

function ServerGroupRow({
  partition,
  rack,
  group,
}: {
  partition: Partition
  rack: Rack
  group: ServerGroup
}) {
  const patchServerGroup = usePlanStore((s) => s.patchServerGroup)
  const removeServerGroup = usePlanStore((s) => s.removeServerGroup)
  const patch = (p: Partial<ServerGroup>) => {
    const switchesToOrv3 =
      rack.widthInches !== 21 &&
      p.modelId !== undefined &&
      catalog[p.modelId]?.rackWidthInches === 21
    if (
      switchesToOrv3 &&
      rack.servers.some(
        (server) => server.count > 0 && (catalog[server.modelId]?.rackWidthInches ?? 19) === 19,
      ) &&
      !window.confirm(
        `Selecting this ORV3 node will change ${rack.name}${rack.kind === 'rack-group' ? ' (all three racks)' : ''} to 21″ ORV3. Additional mounting adapter kits for 19″ equipment will be added to the BOM. Continue?`,
      )
    ) {
      return
    }
    patchServerGroup(partition.id, rack.id, group.id, p)
  }

  const nodesPer = catalog[group.modelId]?.nodesPerChassis ?? 1
  const multiNode = nodesPer > 1
  // Nodes this group could grow to with the leaf ports the other groups
  // leave free: 25G needs half a 100G port per node (4x25G breakout, 2
  // ports per node), 100G two full ports — rounded down to whole chassis.
  const others = { ...rack, servers: rack.servers.filter((g) => g.id !== group.id) }
  const freePorts = Math.max(0, leafPortsAvailable(rack, partition) - leafPortsNeeded(others))
  const maxNodes = group.uplink === '2x25G' ? freePorts * 2 : Math.floor(freePorts / 2)
  const fillCount = Math.floor(maxNodes / nodesPer) * nodesPer

  const socket = catalog[group.modelId]?.socket
  const cpuOptions = cpusForServer(group.modelId)
  const dimmOptions = dimmsForServer(group.modelId)

  // The chassis position whose configuration the fields edit: null = the
  // group's shared configuration; a position applies to that node in every
  // chassis and keeps its own complete copy once edited.
  const positions = chassisPositions(group)
  const [selectedNode, setSelectedNode] = useState<number | null>(null)
  // Single-node servers edit their effective configuration directly, including
  // a position-zero override from an imported plan or a previous model.
  const sel = !multiNode
    ? group.nodeConfigs[0] !== undefined
      ? 0
      : null
    : selectedNode !== null && selectedNode < positions
      ? selectedNode
      : null
  const shown: NodeConfig = sel === null ? groupConfig(group) : nodeConfig(group, sel)
  const customPositions = Object.keys(group.nodeConfigs)
    .map(Number)
    .filter((i) => i >= 0 && i < positions)

  const gpuOptions = catalogOptions(gpusForServer(group.modelId), shown.gpu?.modelId)

  const perNode = Math.min(shown.gpu?.perNode ?? 1, catalog[group.modelId]?.gpuCapable ?? 1)
  const resolvedCompute = resolveNodeCompute({ modelId: group.modelId, ...shown })
  const dimmSlots = availableDimmSlots(group.modelId, resolvedCompute.cpuCount)
  // The preset's own parts, for naming what "Preset default" resolves to.
  const presetParts = resolveNodeCompute({ modelId: group.modelId, sizeId: shown.sizeId })
  // The preset stays the baseline; deviating fields mark it "customized".
  const sizeOptions = nodeSizes.map((size) => {
    const note =
      !socket || !size.parts[socket]
        ? ', not for this model'
        : size.id === shown.sizeId && resolvedCompute.custom
          ? ', customized'
          : ''
    return {
      value: size.id,
      label: `${size.id} (${size.cores} cores, ${size.memoryGiB} GiB${note})`,
    }
  })
  const defaultNic = defaultNicId(group.uplink)
  const nicOptions = catalogOptions(
    nicsForServer(group.modelId, group.uplink).filter(
      (item) => item.id !== defaultNic || item.id === shown.nicModelId,
    ),
    shown.nicModelId,
    `${itemLabel(defaultNic)} (default)`,
  )
  // Multi-node summaries describe the shared configuration; single-node
  // summaries describe the configuration being edited.
  const summaryConfig = multiNode ? groupConfig(group) : shown
  const groupResolved = resolveNodeCompute({ modelId: group.modelId, ...summaryConfig })
  const nodeSummary = [
    groupResolved.cpuModelId
      ? catalog[groupResolved.cpuModelId]?.category === 'cpu'
        ? `${groupResolved.cpuCount}× ${cpuLabel(catalog[groupResolved.cpuModelId])}`
        : itemLabel(groupResolved.cpuModelId)
      : undefined,
    groupResolved.dimmModelId && groupResolved.dimmsPerNode
      ? `${groupResolved.dimmsPerNode}× ${catalog[groupResolved.dimmModelId]?.description ?? groupResolved.dimmModelId}`
      : undefined,
    itemLabel(summaryConfig.nicModelId ?? defaultNic),
    summaryConfig.gpu ? itemLabel(summaryConfig.gpu.modelId) : undefined,
    multiNode && customPositions.length > 0
      ? `${customPositions.length} chassis position${customPositions.length === 1 ? '' : 's'} customized`
      : undefined,
  ]
    .filter(Boolean)
    .join(', ')

  const patchShown = (change: Partial<NodeConfig>) => {
    if (sel === null) {
      patch(change)
    } else {
      patch({ nodeConfigs: { ...group.nodeConfigs, [sel]: { ...shown, ...change } } })
    }
  }
  const patchCompute = (change: NonNullable<ServerGroup['compute']>) => {
    const next = { ...shown.compute, ...change }
    const compute =
      next.cpuModelId || next.cpuCount === 2 || next.dimmModelId || next.dimmsPerNode
        ? {
            ...(next.cpuModelId && { cpuModelId: next.cpuModelId }),
            ...(next.cpuCount === 2 && { cpuCount: next.cpuCount }),
            ...(next.dimmModelId && { dimmModelId: next.dimmModelId }),
            ...(next.dimmsPerNode && { dimmsPerNode: next.dimmsPerNode }),
          }
        : undefined
    patchShown({ compute })
  }
  // Board- or uplink-specific parts in per-node configurations reset along
  // with the group's when the model or uplink changes.
  const configsWithout = (field: 'compute' | 'nicModelId') =>
    Object.fromEntries(
      Object.entries(group.nodeConfigs).map(([node, config]) => [
        node,
        { ...config, [field]: undefined },
      ]),
    )
  const configureAll = () => {
    patch({
      sizeId: shown.sizeId,
      compute: shown.compute,
      nicModelId: shown.nicModelId,
      gpu: shown.gpu,
      drives: shown.drives,
      nodeConfigs: {},
    })
    setSelectedNode(null)
  }
  // Drives are a free list per configuration; a list matching the default
  // pair is stored as "unset" so the configuration keeps following the
  // default.
  const defaultDrives = drivesForServer(group.modelId)
  const compatibleDrives = driveOptions(group.modelId)
  const shownDrives = shown.drives ?? defaultDrives
  const patchDrives = (next: DriveConfig[]) => {
    patchShown({
      drives: JSON.stringify(next) === JSON.stringify(defaultDrives) ? undefined : next,
    })
  }

  return (
    // Storage groups carry the racks view's storage color (sky), workers
    // the brand tint.
    <div
      className={`mt-3 rounded-md border p-3 ${
        group.role === 'storage' ? 'border-sky-300 bg-sky-100' : 'border-brand-soft bg-brand-tint'
      }`}
    >
      <div className="grid grid-cols-2 items-end gap-3 md:grid-cols-6">
        <SelectField
          label="Role"
          value={group.role}
          options={[
            { value: 'worker', label: 'Worker' },
            { value: 'storage', label: 'Storage' },
          ]}
          onChange={(v) => {
            const role = v as ServerGroup['role']
            const compatible = serversForUsage(role)
            patch(
              compatible.some((i) => i.id === group.modelId)
                ? { role }
                : {
                    role,
                    modelId: compatible[0]?.id ?? group.modelId,
                    compute: undefined,
                    nodeConfigs: configsWithout('compute'),
                  },
            )
          }}
        />
        <SelectField
          label="Server model"
          info={{
            text: 'Server choices match metal-stack compatibility for this role. Selecting an ORV3 node automatically changes this rack or rack group to 21-inch ORV3, with confirmation if 19-inch servers are already selected. ORV3 racks also accept 19-inch servers, with mounting adapter kits added to the BOM. Counts are nodes; the BOM derives chassis and separately ordered ORV3 trays.',
            href: DOCS.hardware,
          }}
          value={group.modelId}
          options={serverOptions(serversForUsage(group.role), group.modelId)}
          onChange={(v) =>
            patch({
              modelId: v,
              compute: undefined,
              nodeConfigs: configsWithout('compute'),
            })
          }
        />
        <NumberField
          label="Nodes"
          value={group.count}
          step={nodesPer}
          onChange={(n) => patch({ count: n })}
          action={
            <HoverHint
              interactive
              hint={
                fillCount === group.count
                  ? `Already filling the rack's leaf capacity (${fillCount} nodes).`
                  : `Fill to leaf capacity: set ${fillCount} nodes, what the rack's remaining leaf ports allow in whole chassis of ${nodesPer}.`
              }
            >
              <button
                type="button"
                onClick={() => patch({ count: fillCount })}
                disabled={fillCount === group.count}
                aria-label={`Fill to leaf capacity (${fillCount} nodes)`}
                className="text-gray-400 hover:text-brand-strong disabled:cursor-default disabled:text-gray-300"
              >
                <Icon icon={ACTION_ICON.fill} className="h-3.5 w-3.5" />
              </button>
            </HoverHint>
          }
        />
        <SelectField
          label="Uplink"
          info={{
            text: 'Every node is dual-attached to the leaf pair. 25G server ports terminate on 100G leaf ports through 4×25G breakout cables; 100G uses one leaf port per server port. This drives the leaf port check and the transceiver and cable counts.',
            href: DOCS.networking,
          }}
          value={group.uplink}
          options={[
            { value: '2x25G', label: '2x 25G' },
            { value: '2x100G', label: '2x 100G' },
          ]}
          onChange={(v) =>
            patch({
              uplink: v as ServerGroup['uplink'],
              nicModelId: undefined,
              nodeConfigs: configsWithout('nicModelId'),
            })
          }
        />
        <button
          onClick={() => removeServerGroup(partition.id, rack.id, group.id)}
          className="btn-secondary justify-self-start"
        >
          <Icon icon={ACTION_ICON.remove} />
          Remove
        </button>
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-semibold text-gray-700">
          Node configuration{' '}
          {nodeSummary && <span className="font-normal text-gray-500">· {nodeSummary}</span>}
        </summary>
        {multiNode && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <NodeButton active={sel === null} onClick={() => setSelectedNode(null)}>
              All nodes
            </NodeButton>
            {Array.from({ length: positions }, (_, i) => (
              <NodeButton
                key={i}
                active={sel === i}
                custom={customPositions.includes(i)}
                onClick={() => setSelectedNode(i)}
              >
                {i + 1}
              </NodeButton>
            ))}
            <button
              onClick={configureAll}
              disabled={sel === null && customPositions.length === 0}
              className="btn-secondary ml-auto"
            >
              Configure all nodes
            </button>
          </div>
        )}
        {multiNode && sel !== null && group.nodeConfigs[sel] !== undefined && (
          <button
            type="button"
            onClick={() => {
              const rest = { ...group.nodeConfigs }
              delete rest[sel]
              patch({ nodeConfigs: rest })
            }}
            className="mt-2 text-xs text-gray-600 underline hover:text-ink"
          >
            Reset chassis position {sel + 1} to the group configuration
          </button>
        )}
        <div className="mt-3 grid grid-cols-2 items-start gap-3 md:grid-cols-6">
          <SelectField
            label="Preset"
            info={{
              text:
                'Presets mirror the metalstack.cloud machine types and resolve to orderable CPU and memory parts for the chosen server model; the BOM lists them per node. Storage groups use the same presets. Changing a field below deviates from the preset.' +
                (multiNode
                  ? ' Selecting a number above configures that node position in every chassis of the group.'
                  : ''),
            }}
            value={shown.sizeId}
            options={sizeOptions}
            onChange={(v) => patchShown({ sizeId: v, compute: undefined })}
          />
          {/* Boards with a soldered CPU (X11 MicroCloud) configure memory
              only, so the CPU select needs offerable CPUs but the memory
              fields just a DIMM type. */}
          {(cpuOptions.length > 0 || dimmOptions.length > 0) && (
            <>
              {cpuOptions.length > 0 && (
                <SelectField
                  label="CPU"
                  value={shown.compute?.cpuModelId ?? ''}
                  options={catalogOptions(
                    cpuOptions,
                    shown.compute?.cpuModelId,
                    presetParts.cpuModelId
                      ? cpuLabel(catalog[presetParts.cpuModelId], 'preset')
                      : 'Preset default',
                  )}
                  onChange={(v) => patchCompute({ cpuModelId: v || undefined })}
                />
              )}
              {catalog[group.modelId]?.cpuSockets === 2 && (
                <NumberField
                  label="CPU sockets"
                  min={1}
                  max={2}
                  value={resolvedCompute.cpuCount}
                  onChange={(value) => {
                    if (value === 1 || value === 2) {
                      patchCompute({ cpuCount: value === 2 ? 2 : undefined })
                    }
                  }}
                />
              )}
              <SelectField
                label="DIMM model"
                info={{
                  text: 'Capacity is per module. The displayed speed is the module rating; operating speed depends on the CPU, board revision and BIOS. These are representative parts, so confirm the exact SKU against the server vendor’s qualified memory list.',
                }}
                value={shown.compute?.dimmModelId ?? ''}
                options={catalogOptions(
                  dimmOptions,
                  shown.compute?.dimmModelId,
                  presetParts.dimmModelId
                    ? `${catalog[presetParts.dimmModelId]?.description ?? presetParts.dimmModelId} (preset)`
                    : 'Preset default',
                )}
                onChange={(v) => patchCompute({ dimmModelId: v || undefined })}
              />
              <NumberField
                label="DIMMs per node"
                min={resolvedCompute.cpuCount}
                max={dimmSlots}
                info={{
                  text: `${availableDimmSlots(group.modelId) ?? 'Unknown number of'} DIMM slots per CPU; ${dimmSlots ?? 'unknown'} available with ${resolvedCompute.cpuCount} CPU${resolvedCompute.cpuCount === 1 ? '' : 's'} installed.`,
                }}
                value={shown.compute?.dimmsPerNode ?? resolvedCompute.dimmsPerNode ?? 0}
                onChange={(value) =>
                  patchCompute({
                    dimmsPerNode: value && value !== presetParts.dimmsPerNode ? value : undefined,
                  })
                }
              />
            </>
          )}
          <SelectField
            label="NIC"
            info={{
              text: "Dual-port NIC fitted to every node, filtered to the server's connector compatibility and the group's uplink speed. All options are on the metal-stack hardware compatibility list; the default is the Intel E810 the reference setups use.",
              href: DOCS.hardware,
            }}
            value={shown.nicModelId ?? ''}
            options={nicOptions}
            onChange={(v) => patchShown({ nicModelId: v || undefined })}
          />
          {gpuOptions.length > 0 && (
            <SelectField
              label="GPU"
              info={{
                text: 'GPUs on the metal-stack hardware compatibility list, offered for server models that accept one. They add to the BOM and to the rack power estimate.',
                href: DOCS.hardware,
              }}
              value={shown.gpu?.modelId ?? ''}
              options={[{ value: '', label: 'None' }, ...gpuOptions]}
              onChange={(v) =>
                patchShown({ gpu: v ? { modelId: v, perNode: perNode } : undefined })
              }
            />
          )}
          {shown.gpu && (catalog[group.modelId]?.gpuCapable ?? 0) > 1 && (
            <NumberField
              label="GPUs per node"
              value={shown.gpu.perNode}
              min={1}
              onChange={(v) =>
                shown.gpu && patchShown({ gpu: { modelId: shown.gpu.modelId, perNode: v || 1 } })
              }
            />
          )}
        </div>
        <div className="mt-3">
          <span className="text-sm font-semibold text-gray-700">
            Drives <span className="font-normal text-gray-500">· fitted to every node</span>
          </span>
          <div className="mt-2 space-y-2">
            {shownDrives.map((drive, i) => (
              <div key={i} className="flex items-end gap-1.5">
                <div className="w-44">
                  <SelectField
                    label={`Drive ${i + 1}`}
                    value={drive.modelId}
                    options={[
                      ...compatibleDrives.map((item) => ({
                        value: item.id,
                        // Model names collide across capacities; show the spec.
                        label: item.description,
                      })),
                      ...(!compatibleDrives.some((item) => item.id === drive.modelId)
                        ? [
                            {
                              value: drive.modelId,
                              label: `${catalog[drive.modelId]?.description ?? drive.modelId} (incompatible)`,
                            },
                          ]
                        : []),
                    ]}
                    onChange={(v) =>
                      patchDrives(shownDrives.map((d, n) => (n === i ? { ...d, modelId: v } : d)))
                    }
                  />
                </div>
                <div className="w-24">
                  <NumberField
                    label="Per node"
                    value={drive.perNode}
                    min={1}
                    onChange={(v) =>
                      patchDrives(
                        shownDrives.map((d, n) => (n === i ? { ...d, perNode: v || 1 } : d)),
                      )
                    }
                  />
                </div>
                <button
                  type="button"
                  onClick={() => patchDrives(shownDrives.filter((_, n) => n !== i))}
                  aria-label={`Remove drive ${i + 1}`}
                  className="mb-2 text-gray-400 hover:text-red-700"
                >
                  <Icon icon={ACTION_ICON.remove} className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              patchDrives([...shownDrives, { modelId: compatibleDrives[0]?.id ?? '', perNode: 1 }])
            }
            className="btn-secondary mt-2"
          >
            Add drive
          </button>
        </div>
      </details>
    </div>
  )
}

/** Physical racks of a rack group, in `memberNames` order. */
const MEMBER_LABELS = ['Left rack', 'Middle rack (leaves, mgmt leaf)', 'Right rack']

export default function RackSection({
  partition,
  rack,
  issues,
}: {
  partition: Partition
  rack: Rack
  issues: Issue[]
}) {
  const own = issuesFor(issues, { partitionId: partition.id, rackId: rack.id })
  const hasErrors = own.some((i) => i.severity === 'error')
  const advancedIssues = own.filter((i) => i.target.field === 'advanced')
  const patchRack = usePlanStore((s) => s.patchRack)
  const setRackKind = usePlanStore((s) => s.setRackKind)
  const removeRack = usePlanStore((s) => s.removeRack)
  const addServerGroup = usePlanStore((s) => s.addServerGroup)

  const bandwidth = rackBandwidth(rack, partition)
  const needed = leafPortsNeeded(rack)
  const available = leafPortsAvailable(rack, partition)
  const overCapacity = needed > available
  const nodes = rackNodes(rack)

  return (
    <section
      id={rackAnchor(rack.id)}
      className={`relative scroll-mt-6 rounded-lg border bg-white p-4 ${
        hasErrors ? 'border-red-300' : 'border-gray-200'
      }`}
    >
      <button
        type="button"
        onClick={() => removeRack(partition.id, rack.id)}
        title="Remove this rack (undoable)"
        className="absolute top-2 right-3 flex items-center gap-1 text-xs text-gray-400 hover:text-red-700 hover:underline"
      >
        <Icon icon={ACTION_ICON.remove} className="h-3.5 w-3.5" />
        Remove rack
      </button>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <Icon
          icon={rack.kind === 'rack-group' ? SECTION_ICON.rackGroup : SECTION_ICON.rack}
          className="mb-2.5 h-5 w-5 text-gray-400"
        />
        <label className="block text-sm">
          <span className="mb-1 block text-gray-600">
            {rack.kind === 'rack-group' ? 'Group name' : 'Rack name'}
          </span>
          <input
            type="text"
            value={rack.name}
            onChange={(e) => patchRack(partition.id, rack.id, { name: e.target.value })}
            className="rounded-md border border-gray-300 bg-white px-2 py-1.5"
          />
        </label>
        <div className="w-52">
          <SelectField
            label="Rack type"
            info={{
              text: 'A rack group is one entity of three physical racks that share the leaf pair and the management leaf of the middle rack; server chassis are spread evenly across the three. See the rack spreading proposal.',
              href: DOCS.rackSpreading,
              linkLabel: 'MEP-12',
            }}
            value={rack.kind}
            options={[
              { value: 'single', label: 'Single rack' },
              { value: 'rack-group', label: 'Rack group (3 racks)' },
            ]}
            onChange={(v) => setRackKind(partition.id, rack.id, v as Rack['kind'])}
          />
        </div>
        {rack.memberNames && (
          <span className="mb-2 text-xs text-gray-500">{rack.memberNames.join(' · ')}</span>
        )}
        {/* Tallies on the right, as in the central rack: leaf ports, fabric
            ratio, issues and node count. */}
        <span className="mb-1 ml-auto flex flex-wrap items-center justify-end gap-1.5">
          <HoverHint
            hint={`${needed} of ${Math.max(available, 0)} leaf ports used: ${rack.leafCount}x ${itemLabel(rack.leafModelId)} after the spine uplinks, 25G servers on 4x25G breakout.`}
          >
            <span
              className={`rounded px-2 py-1 text-xs font-medium ${
                overCapacity ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              Leaf ports {needed} / {Math.max(available, 0)}
            </span>
          </HoverHint>
          {bandwidth.ratio !== null && (
            <HoverHint
              hint={`${formatGbps(bandwidth.downGbps)} of server bandwidth against ${formatGbps(bandwidth.upGbps)} of leaf uplinks (${rack.leafCount} leaves × ${partition.fabric.spineCount} spines × ${partition.fabric.leafSpineLinks} link${partition.fabric.leafSpineLinks === 1 ? '' : 's'} × 100 Gbit/s).`}
            >
              <span
                className={`rounded px-2 py-1 text-xs font-medium ${
                  bandwidth.ratio <= 1
                    ? 'bg-emerald-100 text-emerald-800'
                    : partition.fabric.nonBlocking
                      ? 'bg-red-100 text-red-800'
                      : 'bg-amber-100 text-amber-800'
                }`}
              >
                Fabric {formatRatio(bandwidth.ratio)}
              </span>
            </HoverHint>
          )}
          <IssueBadges issues={own} />
          <HoverHint hint={formatTally(nodes)}>
            <span className="rounded bg-gray-100 px-2 py-1 text-xs font-medium text-gray-700">
              {nodes.total} {nodes.total === 1 ? 'node' : 'nodes'}
            </span>
          </HoverHint>
        </span>
      </div>

      {rack.servers.map((group) => (
        <ServerGroupRow key={group.id} partition={partition} rack={rack} group={group} />
      ))}
      <button onClick={() => addServerGroup(partition.id, rack.id)} className="btn-secondary mt-3">
        <Icon icon={ACTION_ICON.add} />
        Add server group
      </button>
      <details className="mt-3" data-advanced>
        <summary className="cursor-pointer text-sm font-semibold text-gray-700">
          Advanced{' '}
          <span className="font-normal text-gray-500">
            · {rack.widthInches}″ {rack.widthInches === 21 ? 'ORV3' : 'EIA'}, rack format,{' '}
            {rack.memberNames ? 'rack names, ' : ''}leaves and their network OS, height and power
            budget
          </span>
          {advancedIssues.length > 0 && (
            <span className="ml-2 inline-flex align-middle">
              <IssueBadges issues={advancedIssues} />
            </span>
          )}
        </summary>
        <div className="mt-3 space-y-3">
          {rack.memberNames && (
            <div className="flex flex-wrap items-end gap-3">
              {MEMBER_LABELS.map((label, i) => (
                <label key={label} className="block text-sm">
                  <span className="mb-1 block text-gray-600">{label}</span>
                  <input
                    type="text"
                    value={rack.memberNames![i]}
                    onChange={(e) => {
                      const memberNames = [...rack.memberNames!] as [string, string, string]
                      memberNames[i] = e.target.value
                      patchRack(partition.id, rack.id, { memberNames })
                    }}
                    className="w-40 rounded-md border border-gray-300 bg-white px-2 py-1.5"
                  />
                </label>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-40">
              <RackWidthField
                value={rack.widthInches}
                onChange={(widthInches) => patchRack(partition.id, rack.id, { widthInches })}
              />
            </div>
            <div className="w-44">
              <SelectField
                label="Leaf model"
                info={{
                  text: 'Leaf switches run metal-core, which configures them from the metal-api. Picking a model that does not run the rack’s network OS switches this rack’s OS to one it runs, leaving the rest of the partition as it is; models the metal-stack hardware list does not name are marked.',
                  href: DOCS.hardware,
                }}
                value={rack.leafModelId}
                options={switchOptions('leaf', rack.leafModelId)}
                onChange={(v) => patchRack(partition.id, rack.id, { leafModelId: v })}
              />
            </div>
            <div className="w-64">
              <SelectField
                label="Leaf network OS"
                info={{
                  text: 'SONiC distribution on this rack’s leaves, which decides their support licenses in the BOM. Only the distributions the rack’s leaf model runs are offered. By default the rack follows the partition’s network OS, set in the central rack’s Advanced section; choosing one here keeps it for this rack whatever the partition uses.',
                  href: DOCS.hardware,
                }}
                value={rack.nos ?? ''}
                options={leafNosOptions(partition.fabric.nos, rack.nos, rack.leafModelId)}
                onChange={(v) =>
                  patchRack(partition.id, rack.id, { nos: v ? (v as Nos) : undefined })
                }
              />
            </div>
            <div className="w-24">
              <NumberField
                label="Leaves"
                info={{
                  text: 'Bare-metal servers are dual-attached, so a rack normally has a pair of leaves. Each leaf uplinks to every spine.',
                  href: DOCS.networking,
                }}
                value={rack.leafCount}
                onChange={(n) => patchRack(partition.id, rack.id, { leafCount: n })}
              />
            </div>
            <div className="w-28">
              <NumberField
                label={`Height (${rackUnit(rack.widthInches)})`}
                value={rack.heightUnits}
                min={1}
                onChange={(n) => patchRack(partition.id, rack.id, { heightUnits: n })}
              />
            </div>
            <div className="w-44">
              <NumberField
                label="Max power draw (kW)"
                info={{
                  text: 'Power budget of this physical rack (each rack of a rack group). The estimate sums typical per-device draw from the catalog; validation reports racks over budget.',
                }}
                value={rack.maxPowerWatts / 1000}
                min={1}
                onChange={(n) => patchRack(partition.id, rack.id, { maxPowerWatts: n * 1000 })}
              />
            </div>
          </div>
        </div>
      </details>
    </section>
  )
}
