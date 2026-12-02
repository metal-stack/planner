import {
  availableDimmSlots,
  catalog,
  cpuFitsServer,
  dimmTypeForSocket,
  gpuFits,
  itemLabel,
  fitsRack,
  rackUnit,
  drivesForServer,
  driveFitsServer,
  nicFitsServer,
  nosLabel,
  portCount,
  runsNos,
  uplinkPortSpeed,
  type DimmType,
  type SwitchRole,
} from '../model/catalog'
import { configBuckets, positionListLabel } from '../model/nodeConfig'
import {
  mgmtDeviceCount,
  rackNos,
  type Nos,
  type NodeConfig,
  type Partition,
  type Plan,
  type Rack,
  type ServerGroup,
} from '../model/plan'
import { nodeSize, resolveNodeCompute, sizeLabel } from '../model/sizes'
import {
  formatGbps,
  formatRatio,
  rackBandwidth,
  requiredLeafSpineLinks,
  requiredSuperspines,
  spineBandwidth,
} from './bandwidth'
import { deriveBom, mgmtUplinkSpeed, rackBmcPorts, spinePortsPerSpine } from './bom'
import {
  controlPlaneHost,
  controlPlaneLeafCount,
  controlPlaneSwitchPorts,
  inCentralRack,
} from './controlPlane'
import { validateIpPlan } from './ip/validateIp'
import { deriveRackLayout, formatPower } from './rackLayout'
import { orv3Infrastructure } from './orv3'

// Validates a Plan against physical switch limits and the official
// metal-stack hardware compatibility list (encoded in catalog.ts).
// Like the BOM, issues are always derived, never stored.
//
// Capacity model assumptions (documented, kept simple on purpose):
// - Fabric links use the switches' 100G ports; one link per adjacency
//   (each leaf connects once to every spine, each spine once to every
//   superspine/exit/storage leaf).
// - 2x25G server uplinks terminate on 100G leaf ports via 4x25G breakout,
//   2x100G uplinks use one leaf port per server port.

/** What an issue is about, so the UI can badge and scroll to the right
 *  editor section. Plan-level issues have no partition; partition-level
 *  issues (fabric, mgmt network, central rack) have no rack. */
export interface IssueTarget {
  partitionId?: string
  rackId?: string
  /** Issues outside a partition: 'ips' for the IP plan tab, 'control-plane'
   *  for the plan's control plane section. */
  section?: 'ips' | 'control-plane'
  /** Field id within the section (e.g. "ipv4.shootPodCidr"). For a rack or
   *  central rack section, 'advanced' means the fix is in its folded
   *  Advanced section, which navigation then opens. */
  field?: string
}

export interface Issue {
  severity: 'error' | 'warning'
  /** Human-readable location, e.g. "Partition A / Rack 2". */
  where: string
  message: string
  target: IssueTarget
}

/** Location an issue is reported against: label plus structured target. */
interface Scope {
  where: string
  target: IssueTarget
}

function report(issues: Issue[], scope: Scope, severity: Issue['severity'], message: string) {
  issues.push({ severity, where: scope.where, message, target: scope.target })
}

/** Issues for one editor section: a rack, or a partition's fabric section
 *  (partition-level issues only, not its racks'). */
export function issuesFor(issues: Issue[], target: IssueTarget): Issue[] {
  return issues.filter(
    (i) =>
      i.target.partitionId === target.partitionId &&
      (i.target.rackId ?? null) === (target.rackId ?? null),
  )
}

export function countIssues(issues: Issue[]): {
  errors: number
  warnings: number
} {
  let errors = 0
  let warnings = 0
  for (const i of issues) {
    if (i.severity === 'error') errors++
    else warnings++
  }
  return { errors, warnings }
}

/** A switch model must fit its role and run its network's NOS. The NOS is
 *  set per network, so changing it can strand models picked before. */
function checkSwitchRole(
  issues: Issue[],
  scope: Scope,
  modelId: string,
  role: SwitchRole,
  label: string,
  nos: Nos,
  whose: string = role.startsWith('mgmt-') ? 'the management' : 'the production',
): void {
  const item = catalog[modelId]
  if (!item) {
    report(issues, scope, 'error', `${label}: unknown model "${modelId}".`)
    return
  }
  if (!item.switchRoles?.includes(role)) {
    report(
      issues,
      scope,
      'error',
      `${label}: ${itemLabel(modelId)} is not on the metal-stack compatibility list for the ${role} role.`,
    )
  }
  if (!runsNos(modelId, nos)) {
    report(
      issues,
      scope,
      'error',
      `${label}: ${itemLabel(modelId)} does not run ${nosLabel(nos)}, ${whose} network OS. ` +
        'Pick a model that runs it, or change the network OS.',
    )
  }
}

/** 100G leaf ports a rack's servers consume (breakout math for 25G). */
export function leafPortsNeeded(rack: Rack): number {
  let breakout25gPorts = 0
  let native100gPorts = 0
  for (const group of rack.servers) {
    const uplinkPorts = 2 * group.count
    if (group.uplink === '2x25G') breakout25gPorts += uplinkPorts
    else native100gPorts += uplinkPorts
  }
  return Math.ceil(breakout25gPorts / 4) + native100gPorts
}

/** 100G leaf ports a rack has left for servers after spine uplinks. The
 *  leaf<->mgmt connectivity uses the switches' dedicated OOB management
 *  port and therefore consumes no front-panel ports. */
export function leafPortsAvailable(rack: Rack, partition: Partition): number {
  const leaf = catalog[rack.leafModelId]
  const total = leaf ? rack.leafCount * portCount(leaf, '100G') : 0
  return total - rack.leafCount * partition.fabric.spineCount * partition.fabric.leafSpineLinks
}

function validateRack(issues: Issue[], partition: Partition, rack: Rack): void {
  const scope: Scope = {
    where: `${partition.name} / ${rack.name}`,
    target: { partitionId: partition.id, rackId: rack.id },
  }
  // Leaf model and count are edited in the rack's Advanced section.
  const inAdvanced: Scope = { ...scope, target: { ...scope.target, field: 'advanced' } }
  checkSwitchRole(
    issues,
    inAdvanced,
    rack.leafModelId,
    'leaf',
    'Leaf switch',
    rackNos(partition, rack),
    rack.nos ? 'the rack’s' : undefined,
  )

  const nodes = rack.servers.reduce((n, g) => n + g.count, 0)
  if (nodes > 0 && rack.leafCount === 0) {
    report(issues, inAdvanced, 'error', 'Rack has servers but no leaf switches.')
    return
  }
  if (rack.leafCount === 1) {
    report(issues, inAdvanced, 'warning', 'Only one leaf switch: no rack-level network redundancy.')
  }

  const needed = leafPortsNeeded(rack)
  const available = leafPortsAvailable(rack, partition)
  if (needed > available) {
    report(
      issues,
      scope,
      'error',
      `Leaf capacity exceeded: servers need ${needed} 100G leaf ports, ` +
        `but ${Math.max(available, 0)} are available ` +
        `(${rack.leafCount}x ${itemLabel(rack.leafModelId)}, ` +
        `minus spine uplinks). ` +
        `Reduce servers, add leaves, or switch uplink speeds.`,
    )
  }

  // Non-blocking fabric (opt-in): the machines of a rack must not have more
  // bandwidth than its leaf uplinks towards the spines.
  const bandwidth = rackBandwidth(rack, partition)
  if (partition.fabric.nonBlocking && bandwidth.ratio !== null && bandwidth.ratio > 1) {
    report(
      issues,
      scope,
      'error',
      `Fabric is oversubscribed ${formatRatio(bandwidth.ratio)}: ${formatGbps(bandwidth.downGbps)} ` +
        `of server bandwidth behind ${formatGbps(bandwidth.upGbps)} of leaf uplinks. ` +
        `A non-blocking fabric needs ${requiredLeafSpineLinks(rack, partition)} links per ` +
        `leaf ↔ spine pair (now ${partition.fabric.leafSpineLinks}), more spines, or fewer nodes in the rack.`,
    )
  }

  // Mgmt leaf port budget (1G copper): BMC ports per chassis or ORv3 sled, plus one
  // management interface per leaf, against the rack's mgmt leaves.
  const mgmtLeaf = catalog[partition.fabric.mgmt.leafModelId]
  if (mgmtLeaf && nodes > 0) {
    const copperNeeded = rackBmcPorts(rack) + rack.leafCount
    const copperAvailable = partition.fabric.mgmt.leafPerRack * portCount(mgmtLeaf, '1G')
    if (copperNeeded > copperAvailable) {
      report(
        issues,
        scope,
        'error',
        `Mgmt leaf capacity exceeded: ${copperNeeded} 1G ports needed for BMC and leaf links, ` +
          `but ${partition.fabric.mgmt.leafPerRack}x ${itemLabel(partition.fabric.mgmt.leafModelId)} has ${copperAvailable}. ` +
          `Add mgmt leaves per rack or reduce chassis.`,
      )
    }
  }

  for (const group of rack.servers) {
    const item = catalog[group.modelId]
    if (!item) {
      report(issues, scope, 'error', `Unknown server model "${group.modelId}".`)
      continue
    }
    if (group.count > 0 && !fitsRack(item, rack.widthInches)) {
      report(
        issues,
        inAdvanced,
        'error',
        `${itemLabel(group.modelId)} requires a ${item.rackWidthInches ?? 19}″ rack, but this rack is ${rack.widthInches}″. Change the rack format or server model.`,
      )
    }
    if (!item.serverUsages?.includes(group.role)) {
      report(
        issues,
        scope,
        'error',
        `${itemLabel(group.modelId)} is not on the metal-stack compatibility list for ${group.role} usage.`,
      )
    }
    if (item.status === 'alpha') {
      report(
        issues,
        scope,
        'warning',
        `${itemLabel(group.modelId)}: metal-stack support status is alpha.`,
      )
    }
    // The shared configuration and every per-position deviation are checked
    // alike; a deviating bucket's messages name its chassis positions.
    if (!item.socket) {
      report(
        issues,
        scope,
        'warning',
        `CPU and memory are not modeled for ${itemLabel(group.modelId)}, so the BOM has no CPU or DIMM lines for this group.`,
      )
    }
    for (const bucket of configBuckets(group)) {
      if (
        group.count > 0 &&
        (bucket.config.drives ?? drivesForServer(group.modelId)).length === 0 &&
        item.rackWidthInches === 21
      ) {
        report(
          issues,
          scope,
          'warning',
          `${itemLabel(group.modelId)}: no drives configured. Add a compatible M.2 or E1.S drive if local storage is required.`,
        )
      }
      const label = positionListLabel(bucket.positions)
      const prefix = bucket.custom ? `${label[0].toUpperCase()}${label.slice(1)}: ` : ''
      checkGpu(issues, scope, group, bucket.config, prefix)
      checkCompute(issues, scope, group, bucket.config, prefix)
      checkNic(issues, scope, group, bucket.config, prefix)
      checkDrives(issues, scope, group.modelId, bucket.config, prefix)
    }
  }
}

/** GPUs must exist, be GPUs, and fit the server model's per-node limit. */
function checkGpu(
  issues: Issue[],
  scope: Scope,
  group: ServerGroup,
  config: NodeConfig,
  prefix: string,
): void {
  const { gpu } = config
  if (!gpu) return
  const server = catalog[group.modelId]
  const item = catalog[gpu.modelId]
  if (!item || item.category !== 'gpu') {
    report(issues, scope, 'error', `${prefix}Unknown GPU model "${gpu.modelId}".`)
    return
  }
  const capacity = server?.gpuCapable ?? 0
  if (capacity === 0) {
    report(
      issues,
      scope,
      'error',
      `${prefix}${itemLabel(group.modelId)} takes no GPUs, but ${gpu.perNode} per node are configured. ` +
        `Choose a GPU-capable server model or remove the GPUs.`,
    )
    return
  }
  if (server && !gpuFits(item, server)) {
    report(
      issues,
      scope,
      'error',
      `${prefix}${itemLabel(item.id)} is a ${item.gpuWidth}-width GPU, but ` +
        `${itemLabel(group.modelId)} takes ${server.gpuWidth}-width cards.`,
    )
  }
  if (gpu.perNode > capacity) {
    report(
      issues,
      scope,
      'error',
      `${prefix}${itemLabel(group.modelId)} accepts ${capacity} GPU${capacity === 1 ? '' : 's'} per node, ` +
        `but ${gpu.perNode} are configured.`,
    )
  }
}

const DIMM_TYPE_LABEL: Record<DimmType, string> = {
  'ddr5-ecc-udimm': 'DDR5 ECC UDIMM',
  'ddr5-rdimm': 'DDR5 RDIMM',
  'ddr4-rdimm': 'DDR4 RDIMM',
}

/** The selected size and any custom CPU or memory must resolve to parts
 *  compatible with the server board. */
function checkCompute(
  issues: Issue[],
  scope: Scope,
  group: ServerGroup,
  config: NodeConfig,
  prefix: string,
): void {
  const size = nodeSize(config.sizeId)
  if (!size) {
    report(issues, scope, 'error', `${prefix}Unknown node size "${config.sizeId}".`)
    return
  }

  const server = catalog[group.modelId]
  const socket = server?.socket
  const cpuCount = config.compute?.cpuCount ?? 1
  if (cpuCount > (server?.cpuSockets ?? 1)) {
    report(
      issues,
      scope,
      'error',
      `${prefix}${itemLabel(group.modelId)} does not support a dual-socket configuration in the planner.`,
    )
  }
  // Socketless boards get their single group-level warning in validateRack.
  if (!socket) return

  const compute = resolveNodeCompute({ modelId: group.modelId, ...config })
  if (!size.parts[socket] && !(compute.cpuModelId && compute.dimmModelId && compute.dimmsPerNode)) {
    report(
      issues,
      scope,
      'error',
      `${prefix}${sizeLabel(size)} is not orderable for ${itemLabel(group.modelId)} (${socket}). ` +
        `Pick another size or server model, or set a custom CPU and memory.`,
    )
  }

  if (compute.cpuModelId) {
    const cpu = catalog[compute.cpuModelId]
    if (!cpu || cpu.category !== 'cpu') {
      report(issues, scope, 'error', `${prefix}Unknown CPU model "${compute.cpuModelId}".`)
    } else if (cpu.socket !== socket) {
      report(
        issues,
        scope,
        'error',
        `${prefix}${itemLabel(cpu.id)} (${cpu.socket}) does not fit ${itemLabel(group.modelId)} (${socket}).`,
      )
    } else if (!cpuFitsServer(cpu, server)) {
      report(
        issues,
        scope,
        'error',
        `${prefix}${itemLabel(cpu.id)} has a stock TDP of ${cpu.powerWatts ?? 'unknown'} W, ` +
          `but ${itemLabel(group.modelId)} supports CPUs up to ${server.maxCpuTdpWatts} W.`,
      )
    } else if (server.cpuCompatibilityNotes?.[cpu.id]) {
      report(issues, scope, 'warning', `${prefix}${server.cpuCompatibilityNotes[cpu.id]}`)
    }
  }

  if (compute.dimmModelId) {
    const dimm = catalog[compute.dimmModelId]
    if (!dimm || dimm.category !== 'memory') {
      report(issues, scope, 'error', `${prefix}Unknown DIMM model "${compute.dimmModelId}".`)
    } else {
      const expected = dimmTypeForSocket[socket]
      if (dimm.dimmType !== expected) {
        report(
          issues,
          scope,
          'error',
          `${prefix}${itemLabel(dimm.id)} is ${DIMM_TYPE_LABEL[dimm.dimmType!]}, but ` +
            `${itemLabel(group.modelId)} takes ${DIMM_TYPE_LABEL[expected]}.`,
        )
      } else if (
        server.requiredDimmRatedSpeed &&
        dimm.dimmRatedSpeed !== server.requiredDimmRatedSpeed
      ) {
        report(
          issues,
          scope,
          'error',
          `${prefix}${itemLabel(group.modelId)} requires ${server.requiredDimmRatedSpeed} MT/s-rated DIMMs, ` +
            `but ${itemLabel(dimm.id)} is rated ${dimm.dimmRatedSpeed ?? 'unknown'} MT/s.`,
        )
      } else if (server.dimmCompatibilityNotes?.[dimm.id]) {
        report(issues, scope, 'warning', `${prefix}${server.dimmCompatibilityNotes[dimm.id]}`)
      }
    }
  }

  const dimmSlots = availableDimmSlots(group.modelId, cpuCount)
  if (compute.dimmsPerNode && dimmSlots && compute.dimmsPerNode > dimmSlots) {
    report(
      issues,
      scope,
      'error',
      `${prefix}${itemLabel(group.modelId)} supports ${availableDimmSlots(group.modelId)} DIMM slots per CPU: ` +
        `${dimmSlots} available, ${compute.dimmsPerNode} configured.`,
    )
  }
  if (compute.dimmsPerNode && compute.dimmsPerNode < cpuCount) {
    report(
      issues,
      scope,
      'error',
      `${prefix}${itemLabel(group.modelId)} needs at least one DIMM per installed CPU, ` +
        `but ${compute.dimmsPerNode} DIMM is configured for ${cpuCount} CPUs.`,
    )
  }
}

function checkDrives(
  issues: Issue[],
  scope: Scope,
  serverModelId: string,
  config: NodeConfig,
  prefix: string,
): void {
  const drives = config.drives ?? drivesForServer(serverModelId)
  for (const { modelId } of drives) {
    const drive = catalog[modelId]
    if (!drive || drive.category !== 'drive') {
      report(issues, scope, 'error', `${prefix}Unknown drive model "${modelId}".`)
    } else if (!driveFitsServer(drive, serverModelId)) {
      report(
        issues,
        scope,
        'error',
        `${prefix}${drive.description} does not fit ${itemLabel(serverModelId)} drive bays.`,
      )
    }
  }
  for (const bay of catalog[serverModelId]?.driveBays ?? []) {
    const fitted = drives.reduce(
      (sum, drive) => sum + (catalog[drive.modelId]?.driveType === bay.type ? drive.perNode : 0),
      0,
    )
    if (fitted > bay.count) {
      const label = bay.type === 'e1s-9.5-nvme' ? 'E1.S' : 'M.2'
      report(
        issues,
        scope,
        'error',
        `${prefix}${itemLabel(serverModelId)} has ${bay.count} ${label} bays per node, but ${fitted} drives are configured.`,
      )
    }
  }
}

/** A custom NIC must fit the server and provide ports at the uplink speed. */
function checkNic(
  issues: Issue[],
  scope: Scope,
  group: ServerGroup,
  config: NodeConfig,
  prefix: string,
): void {
  if (!config.nicModelId) return
  const nic = catalog[config.nicModelId]
  if (!nic || nic.category !== 'nic') {
    report(issues, scope, 'error', `${prefix}Unknown NIC model "${config.nicModelId}".`)
    return
  }
  const server = catalog[group.modelId]
  if (server && !nicFitsServer(nic, server)) {
    report(
      issues,
      scope,
      'error',
      `${prefix}${itemLabel(nic.id)} requires a ${nic.nicFormFactor?.toUpperCase()} slot, ` +
        `which ${itemLabel(group.modelId)} does not provide.`,
    )
  }
  if (portCount(nic, uplinkPortSpeed(group.uplink)) === 0) {
    report(
      issues,
      scope,
      'error',
      `${prefix}${itemLabel(nic.id)} has no ${uplinkPortSpeed(group.uplink)} ports, ` +
        `but the group's uplink is ${group.uplink}.`,
    )
  }
}

function validatePartition(issues: Issue[], plan: Plan, partition: Partition): void {
  const scope: Scope = {
    where: partition.name,
    target: { partitionId: partition.id },
  }
  const { fabric } = partition
  // Hardware models are picked in the central rack's Advanced section.
  const inAdvanced: Scope = { ...scope, target: { ...scope.target, field: 'advanced' } }

  const { nos } = fabric
  const mgmtNos = fabric.mgmt.nos
  checkSwitchRole(issues, inAdvanced, fabric.spineModelId, 'spine', 'Spine switch', nos)
  checkSwitchRole(issues, scope, fabric.exitModelId, 'exit', 'Exit switch', nos)
  checkSwitchRole(issues, inAdvanced, fabric.mgmt.spineModelId, 'mgmt-spine', 'Mgmt spine', mgmtNos)
  checkSwitchRole(issues, inAdvanced, fabric.mgmt.leafModelId, 'mgmt-leaf', 'Mgmt leaf', mgmtNos)
  if (fabric.storageLeafCount > 0) {
    checkSwitchRole(
      issues,
      inAdvanced,
      fabric.storageLeafModelId,
      'storage-leaf',
      'Storage leaf',
      nos,
    )
  }
  const mgmtServer = catalog[fabric.mgmt.serverModelId]
  if (!mgmtServer?.serverUsages?.includes('management')) {
    report(
      issues,
      inAdvanced,
      'error',
      `Mgmt server: ${itemLabel(fabric.mgmt.serverModelId)} is not a management server model.`,
    )
  }
  if (!fabric.mgmt.redundant) {
    report(
      issues,
      scope,
      'warning',
      'Management network is not redundant: a single mgmt spine and mgmt server.',
    )
  }

  if (fabric.fabricType === 'leaf-spine-superspine') {
    checkSwitchRole(issues, inAdvanced, fabric.superspineModelId, 'superspine', 'Superspine', nos)
    if (fabric.superspineCount === 0) {
      report(
        issues,
        scope,
        'error',
        'Fabric type is leaf-spine-superspine but the superspine count is 0.',
      )
    }
  } else if (fabric.superspineCount > 0) {
    report(
      issues,
      scope,
      'warning',
      'Superspine count is set but the fabric type is leaf-spine, so superspines are ignored.',
    )
  }

  if (fabric.spineCount === 1) {
    report(issues, scope, 'warning', 'Only one spine: no fabric redundancy.')
  }
  if (fabric.spineCount === 0 && partition.racks.length > 0) {
    report(issues, scope, 'error', 'Partition has racks but no spines.')
  }

  // Spine port budget: leafSpineLinks 100G ports per leaf, one per storage
  // leaf, exit switch and (if present) superspine.
  const spine = catalog[fabric.spineModelId]
  if (spine && fabric.spineCount > 0) {
    const cpLeaves = controlPlaneLeafCount(plan, partition)
    const leaves = partition.racks.reduce((n, r) => n + r.leafCount, 0) + cpLeaves
    const superspines = fabric.fabricType === 'leaf-spine-superspine' ? fabric.superspineCount : 0
    const needed = spinePortsPerSpine(partition, cpLeaves)
    const available = portCount(spine, '100G')
    if (needed > available) {
      report(
        issues,
        scope,
        'error',
        `Spine capacity exceeded: each spine needs ${needed} 100G ports ` +
          `(${leaves} leaves × ${fabric.leafSpineLinks}, ${fabric.storageLeafCount} storage leaves, ` +
          `${fabric.exitSwitchCount} exits, ${superspines} superspines), ` +
          `but ${itemLabel(fabric.spineModelId)} has ${available}.`,
      )
    }
  }

  // Non-blocking fabric at the spine tier (only with superspines).
  const spineTier = spineBandwidth(partition)
  if (fabric.nonBlocking && spineTier && spineTier.ratio !== null && spineTier.ratio > 1) {
    report(
      issues,
      scope,
      'error',
      `Spine tier is oversubscribed ${formatRatio(spineTier.ratio)}: ${formatGbps(spineTier.downGbps)} ` +
        `from the leaves against ${formatGbps(spineTier.upGbps)} towards the superspines. ` +
        `A non-blocking fabric needs ${requiredSuperspines(partition)} superspines ` +
        `(now ${fabric.superspineCount}).`,
    )
  }

  // Exit switch port budget: one 100G port per spine, two per router and,
  // when the control-plane nodes hang off the exits, their ports too (25G
  // uplinks go through 4x25G breakout, as everywhere else).
  const exit = catalog[fabric.exitModelId]
  if (exit && fabric.exitSwitchCount > 0) {
    const cpPorts = inCentralRack(plan, partition) ? controlPlaneSwitchPorts(plan.controlPlane) : 0
    const needed = fabric.spineCount + 2 * fabric.routerCount + cpPorts
    const available = portCount(exit, '100G')
    if (needed > available) {
      const cpWhy = cpPorts > 0 ? `, ${cpPorts} for the control plane nodes` : ''
      report(
        issues,
        cpPorts > 0 ? { where: 'Control plane', target: { section: 'control-plane' } } : scope,
        'error',
        `Exit switch capacity exceeded: each exit needs ${needed} 100G ports ` +
          `(${fabric.spineCount} spines, 2 × ${fabric.routerCount} routers${cpWhy}), ` +
          `but ${itemLabel(fabric.exitModelId)} has ${available}.`,
      )
    }
  }

  // Mgmt spine port budgets, matching the cabling model in bom.ts: copper
  // 1G ports for the mgmt servers and the management interface of every
  // central-rack switch and router; fiber ports (25G, or 10G on switches
  // without 25G) for the uplink of every mgmt leaf.
  const mgmtSpine = catalog[fabric.mgmt.spineModelId]
  if (mgmtSpine && partition.racks.length > 0) {
    const superspines = fabric.fabricType === 'leaf-spine-superspine' ? fabric.superspineCount : 0
    const copperNeeded =
      mgmtDeviceCount(fabric.mgmt) +
      fabric.spineCount +
      fabric.exitSwitchCount +
      superspines +
      fabric.storageLeafCount +
      fabric.routerCount
    const copperAvailable = portCount(mgmtSpine, '1G')
    if (copperNeeded > copperAvailable) {
      report(
        issues,
        scope,
        'error',
        `Mgmt spine capacity exceeded: ${copperNeeded} 1G ports needed, ` +
          `but ${itemLabel(fabric.mgmt.spineModelId)} has ${copperAvailable}.`,
      )
    }

    const speed = mgmtUplinkSpeed(fabric.mgmt.leafModelId, fabric.mgmt.spineModelId)
    const fiberNeeded = fabric.mgmt.leafPerRack * partition.racks.length
    const fiberAvailable = portCount(mgmtSpine, speed)
    if (fiberNeeded > fiberAvailable) {
      report(
        issues,
        inAdvanced,
        'warning',
        `Mgmt spine fiber ports: ${fiberNeeded} mgmt leaf uplinks need ${fiberNeeded} ${speed} ports ` +
          `per mgmt spine, but ${itemLabel(fabric.mgmt.spineModelId)} has ${fiberAvailable}. ` +
          `Plan a breakout of its 100G ports or fewer racks per partition.`,
      )
    }
  }

  for (const rack of partition.racks) validateRack(issues, partition, rack)
}

/** Vendor lifecycle, once per distinct item the plan would order. The BOM
 *  is the complete list of what a plan needs — switches, servers, GPUs,
 *  cables and NOS licenses — so it is the right thing to walk here. */
const AVAILABILITY_NOTE: Record<'eol' | 'withdrawn', string> = {
  eol: 'is end-of-life at the vendor',
  withdrawn: 'has been withdrawn by the vendor',
}

/** Warnings about what the plan orders, once per catalog item however many
 *  lines order it: hardware the vendor no longer sells, and switches the
 *  metal-stack hardware list does not name (no `status` in the catalog:
 *  offered, but metal-core has not been verified on them). */
function checkOrderedItems(issues: Issue[], plan: Plan): void {
  const scope = { where: 'Plan', target: {} }
  const ids = new Set(deriveBom(plan).map((line) => line.catalogId.split('#')[0]))
  for (const id of ids) {
    const item = catalog[id]
    const availability = item?.availability
    if (availability && availability !== 'current') {
      report(
        issues,
        scope,
        'warning',
        `${itemLabel(id)} ${AVAILABILITY_NOTE[availability]}, so it may no longer be orderable.`,
      )
    }
    if (item?.category === 'switch' && !item.status) {
      report(
        issues,
        scope,
        'warning',
        `${itemLabel(id)} is not on the metal-stack hardware list, so metal-stack has not verified it.`,
      )
    }
  }
}

/** The control plane's own checks. Where it runs is free (the deployment
 *  guide is explicit that a managed cluster is fine), so only the on-prem
 *  node count is checked here; the ports those nodes take are part of the
 *  exit switch budget in validatePartition. */
function validateControlPlane(issues: Issue[], plan: Plan): void {
  const cp = plan.controlPlane
  if (cp.hosting !== 'on-prem') return
  const scope = { where: 'Control plane', target: { section: 'control-plane' as const } }
  if (cp.nodeCount === 0) {
    report(
      issues,
      scope,
      'error',
      'The control plane runs on-prem but has no nodes: it needs a Kubernetes cluster to run on.',
    )
    return
  }
  if (cp.nodeCount < 3) {
    report(
      issues,
      scope,
      'warning',
      `Only ${cp.nodeCount} control plane node(s): etcd needs three for quorum, ` +
        'so the cluster cannot survive the loss of one.',
    )
  }
  // A rack of its own has leaves of the host partition's production fabric.
  const host = controlPlaneHost(plan)
  if (host && cp.placement === 'own-rack') {
    checkSwitchRole(issues, scope, cp.rack.leafModelId, 'leaf', 'Leaf switch', host.fabric.nos)
  }
}

export function validatePlan(plan: Plan): Issue[] {
  const issues: Issue[] = []
  for (const partition of plan.partitions) validatePartition(issues, plan, partition)
  validateControlPlane(issues, plan)

  // Physical height: no rack may hold more units than it has.
  for (const layout of deriveRackLayout(plan)) {
    // Rack names are editable, so uniqueness is checked rather than
    // enforced; the physical rack names are what goes on the labels.
    const seen = new Set<string>()
    for (const rack of layout.racks) {
      const where = `${layout.partitionName} / ${rack.name}`
      const target = { partitionId: layout.partitionId, rackId: rack.rackId }
      // Height, power and a group's member names are edited in the rack's
      // Advanced section; the central rack's budget is partition-level.
      const inAdvanced = { where, target: { ...target, ...(rack.rackId && { field: 'advanced' }) } }
      const infrastructure = orv3Infrastructure(rack)
      if (infrastructure && rack.heightUnits > infrastructure.usableHeightUnits) {
        report(
          issues,
          inAdvanced,
          'warning',
          `Configured usable height ${rack.heightUnits}OU exceeds the reference ORV3 frame's ${infrastructure.usableHeightUnits}OU mounting capacity. Reduce usable height or arrange a different rack configuration with the supplier.`,
        )
      }
      if (seen.has(rack.name)) {
        report(
          issues,
          rack.group ? inAdvanced : { where, target },
          'warning',
          `Rack name "${rack.name}" is used more than once in ${layout.partitionName}. ` +
            `Give every physical rack its own name.`,
        )
      }
      seen.add(rack.name)
      if (rack.powerWatts > rack.maxPowerWatts) {
        report(
          issues,
          inAdvanced,
          'error',
          `Rack power budget exceeded: estimated ${formatPower(rack.powerWatts)} of ` +
            `${formatPower(rack.maxPowerWatts)} allowed. Raise the budget in the rack's ` +
            `Advanced section or move servers to another rack.`,
        )
      }
      if (rack.usedU > rack.heightUnits) {
        report(
          issues,
          inAdvanced,
          'error',
          `Rack height exceeded: ${rack.usedU}${rackUnit(rack.widthInches)} of ${rack.heightUnits}${rackUnit(rack.widthInches)} used.`,
        )
      }
    }
  }

  checkOrderedItems(issues, plan)
  issues.push(...validateIpPlan(plan))
  return issues
}
