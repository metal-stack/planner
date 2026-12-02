import { z } from 'zod'
import { defaultIpPlan, IpPlanSchema } from './ipPlan'
import { SCHEMA_VERSION } from './migrate'
import { DEFAULT_SIZE_ID } from './sizes'

// The Plan is the single document the whole app operates on. These Zod
// schemas are the source of truth — all TypeScript types are inferred from
// them, and every JSON import must pass PlanSchema before entering the store.

export const UplinkSpeedSchema = z.enum(['2x25G', '2x100G'])
export type UplinkSpeed = z.infer<typeof UplinkSpeedSchema>

/** Roles of server groups in compute racks. Management servers are not a
 *  group role — they live in the central rack (FabricConfig.mgmt). */
export const ServerRoleSchema = z.enum(['worker', 'storage'])
export type ServerRole = z.infer<typeof ServerRoleSchema>

export const FabricTypeSchema = z.enum(['leaf-spine', 'leaf-spine-superspine'])
export type FabricType = z.infer<typeof FabricTypeSchema>

export const MgmtLayerSchema = z.enum(['l2', 'l3'])
export type MgmtLayer = z.infer<typeof MgmtLayerSchema>

/** Network OS of a network's switches; picks the NOS support license every
 *  switch gets in the BOM, and which switch models can be chosen (each
 *  distribution runs only on some hardware, see catalog `nosSupport`).
 *  Broadcom's distribution is the default: Edgecore's own is end-of-life at
 *  the vendor. */
export const NosSchema = z.enum([
  'broadcom-sonic',
  'edgecore-sonic',
  'asterfusion-asternos',
  'nvidia-sonic',
])
export type Nos = z.infer<typeof NosSchema>

/** GPUs fitted to every node of a group. Absent means none; the server
 *  model's `gpuCapable` caps `perNode`. */
export const GpuConfigSchema = z.object({
  modelId: z.string(),
  perNode: z.number().int().min(1),
})
export type GpuConfig = z.infer<typeof GpuConfigSchema>

/** Custom deviations from the group's node size. Each field overrides one
 *  part of the size resolution; absent fields keep the size's preset part
 *  for the server board (see model/sizes.ts). */
export const ComputeOverrideSchema = z.object({
  cpuModelId: z.string().optional(),
  /** Installed identical CPUs per node. Absent = one, including older plans. */
  cpuCount: z.union([z.literal(1), z.literal(2)]).optional(),
  dimmModelId: z.string().optional(),
  dimmsPerNode: z.number().int().min(1).optional(),
})
export type ComputeOverride = z.infer<typeof ComputeOverrideSchema>

/** A drive model fitted `perNode` times to every node of a configuration. */
export const DriveConfigSchema = z.object({
  modelId: z.string(),
  perNode: z.number().int().min(1),
})
export type DriveConfig = z.infer<typeof DriveConfigSchema>

/** A complete node configuration, the same fields the group itself carries:
 *  a node with an entry uses it in place of the group's, with the same
 *  defaults for absent sub-fields (preset parts, the uplink's NIC, no GPU). */
export const NodeConfigSchema = z.object({
  sizeId: z.string(),
  compute: ComputeOverrideSchema.optional(),
  nicModelId: z.string().optional(),
  gpu: GpuConfigSchema.optional(),
  /** Drives fitted to every node. Absent = the catalog's default pair
   *  (one M.2 boot drive, one data drive); an empty list means none. */
  drives: z.array(DriveConfigSchema).optional(),
})
export type NodeConfig = z.infer<typeof NodeConfigSchema>

export const ServerGroupSchema = NodeConfigSchema.extend({
  id: z.string(),
  role: ServerRoleSchema,
  /** Catalog id of the server model (nodes, not chassis — chassis count is derived). */
  modelId: z.string(),
  /** Number of server nodes in this group. */
  count: z.number().int().min(0),
  uplink: UplinkSpeedSchema,
  sizeId: NodeConfigSchema.shape.sizeId.default(DEFAULT_SIZE_ID),
  /** Per-node deviations, keyed by the node's position within its chassis
   *  ("0" to nodesPerChassis - 1) and applying to that position in every
   *  chassis of the group. Positions without an entry use the group's
   *  configuration; entries at or above the model's nodes per chassis are
   *  ignored. */
  nodeConfigs: z.record(z.string(), NodeConfigSchema).default({}),
})
export type ServerGroup = z.infer<typeof ServerGroupSchema>

/** 'rack-group': one entity of three physical racks sharing the middle
 *  rack's leaf pair and mgmt leaf — compute spreads middle, then left,
 *  then right. heightUnits applies per physical rack. */
export const RackKindSchema = z.enum(['single', 'rack-group'])
export type RackKind = z.infer<typeof RackKindSchema>

export const RackWidthSchema = z.union([z.literal(19), z.literal(21)])
export type RackWidth = z.infer<typeof RackWidthSchema>

/** Defaults a partition applies to racks it creates; each rack keeps its
 *  own copy and can override it in its Advanced section. */
export const RackDefaultsSchema = z.object({
  /** Native mounting width; heightUnits is U at 19 inches, OU at 21 inches. */
  widthInches: RackWidthSchema.default(19),
  heightUnits: z.number().int().positive().default(42),
  maxPowerWatts: z.number().int().positive().default(10000),
})
export type RackDefaults = z.infer<typeof RackDefaultsSchema>

export const RackSchema = z.object({
  /** Native mounting width; heightUnits is U at 19 inches, OU at 21 inches. */
  widthInches: RackWidthSchema.default(19),
  id: z.string(),
  name: z.string(),
  kind: RackKindSchema.default('single'),
  /** Names of a rack group's left, middle and right physical racks; `name`
   *  then names the group itself. Absent for a single rack. */
  memberNames: z.tuple([z.string(), z.string(), z.string()]).optional(),
  heightUnits: z.number().int().positive(),
  /** Power budget per physical rack, W; the estimate is checked against it. */
  maxPowerWatts: z.number().int().positive().default(10000),
  leafModelId: z.string(),
  leafCount: z.number().int().min(0),
  /** Network OS of this rack's leaves; absent = the partition's production
   *  NOS (`fabric.nos`), which it then follows. See `rackNos()`. */
  nos: NosSchema.optional(),
  servers: z.array(ServerGroupSchema),
})
export type Rack = z.infer<typeof RackSchema>

/** The management network has its own topology: a flat L2 network or an L3
 *  (routed) fabric, redundant (2 mgmt spines / 2 mgmt servers) or not. */
export const MgmtNetworkSchema = z.object({
  layer: MgmtLayerSchema.default('l3'),
  redundant: z.boolean().default(true),
  spineModelId: z.string().default('switch-as4630'),
  leafModelId: z.string().default('switch-as4630'),
  leafPerRack: z.number().int().min(0).default(1),
  serverModelId: z.string().default('server-mgmt-121h'),
  /** Network OS of the mgmt spines and leaves, chosen apart from the
   *  production fabric's: the management switches may run a distribution
   *  the production switches cannot. Files from before this field existed
   *  get the partition's `nos` (model/migrate.ts), not this default. */
  nos: NosSchema.default('broadcom-sonic'),
})
export type MgmtNetwork = z.infer<typeof MgmtNetworkSchema>

/** Redundancy drives the count of mgmt spines and mgmt servers. */
export function mgmtDeviceCount(mgmt: MgmtNetwork): number {
  return mgmt.redundant ? 2 : 1
}

// New fields carry .default() so plan files exported before they existed
// still import (Zod fills the gaps); schemaVersion only changes for
// non-additive changes, which get a migration in model/migrate.ts.
export const FabricConfigSchema = z.object({
  fabricType: FabricTypeSchema.default('leaf-spine'),
  spineModelId: z.string(),
  spineCount: z.number().int().min(0),
  superspineModelId: z.string().default('switch-as7726'),
  superspineCount: z.number().int().min(0).default(0),
  exitModelId: z.string(),
  exitSwitchCount: z.number().int().min(0),
  /** Internet routers in the central rack, each linked twice to every exit. */
  routerCount: z.number().int().min(0).default(0),
  storageLeafModelId: z.string().default('switch-as7726'),
  storageLeafCount: z.number().int().min(0).default(0),
  mgmt: MgmtNetworkSchema.default({
    layer: 'l3',
    redundant: true,
    spineModelId: 'switch-as4630',
    leafModelId: 'switch-as4630',
    leafPerRack: 1,
    serverModelId: 'server-mgmt-121h',
    nos: 'broadcom-sonic',
  }),
  /** 100G links from every leaf to every spine (uplink bundle size). Every
   *  switch's single management interface connects to the management
   *  network on its own — that is not configurable. */
  leafSpineLinks: z.number().int().min(1).default(1),
  /** Require leaf → spine bandwidth to match the attached machines (1:1). */
  nonBlocking: z.boolean().default(false),
  /** Network OS of this partition's production switches (leaves, spines,
   *  superspines, exits, storage leaves); the management network has its
   *  own, `mgmt.nos`. Drives the license lines and the offered models. */
  nos: NosSchema.default('broadcom-sonic'),
})
export type FabricConfig = z.infer<typeof FabricConfigSchema>

/** A Partition is a metal-stack failure domain (one site / room). Spines,
 *  exits, superspines, mgmt spines and mgmt servers live in its central
 *  rack; workers and storage live in the compute racks. */
export const PartitionSchema = z.object({
  id: z.string(),
  name: z.string(),
  fabric: FabricConfigSchema,
  racks: z.array(RackSchema),
  rackDefaults: RackDefaultsSchema.default({
    widthInches: 19,
    heightUnits: 42,
    maxPowerWatts: 10000,
  }),
})
export type Partition = z.infer<typeof PartitionSchema>

/** Network OS of a rack's leaves: its own override, else the partition's
 *  production NOS. */
export function rackNos(partition: Partition, rack: Rack): Nos {
  return rack.nos ?? partition.fabric.nos
}

/** External attachment points (internet uplink, company networks, storage
 *  backends). They attach at the exit switches of a partition. */
export const ExternalNetworkSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(['internet', 'company', 'storage', 'other']),
  attachedPartitionId: z.string().default(''),
})
export type ExternalNetwork = z.infer<typeof ExternalNetworkSchema>

// Where the metal-stack control plane runs. It is a Kubernetes cluster
// carrying metal-api, masterdata-api, go-ipam, NSQ, RethinkDB, their
// backup-restore sidecars and an ingress controller. The deployment guide
// leaves the location open ("it does not matter where your control plane
// Kubernetes cluster is located, you can of course use a cluster managed
// by a hyperscaler") and asks only that the partitions can reach it, so a
// plan says which of the two it is: 'kaas', a managed service that orders
// no hardware, or 'on-prem', dedicated nodes this plan has to buy. One
// control plane serves the whole installation, so it is plan-level rather
// than part of a Partition. Its nodes run the Kubernetes cluster and are
// never metal-stack-managed machines: they stay out of the machine pool
// (planNodes) and the hardware compatibility list does not apply to them.
export const ControlPlaneHostingSchema = z.enum(['kaas', 'on-prem'])
export type ControlPlaneHosting = z.infer<typeof ControlPlaneHostingSchema>

/** 'central-rack': the nodes join the host partition's central rack and
 *  attach to its exit switches. 'own-rack': a dedicated rack with its own
 *  leaf pair, uplinked to the spines like a compute rack. */
export const ControlPlanePlacementSchema = z.enum(['central-rack', 'own-rack'])
export type ControlPlanePlacement = z.infer<typeof ControlPlanePlacementSchema>

/** Geometry of the control-plane rack, mirroring what a compute rack keeps
 *  in its Advanced section. */
export const ControlPlaneRackSchema = z.object({
  /** Native mounting width; heightUnits is U at 19 inches, OU at 21 inches. */
  widthInches: RackWidthSchema.default(19),
  name: z.string().default('Control plane rack'),
  heightUnits: z.number().int().positive().default(42),
  maxPowerWatts: z.number().int().positive().default(12000),
  leafModelId: z.string().default('switch-as7726'),
  leafCount: z.number().int().min(0).default(2),
})
export type ControlPlaneRack = z.infer<typeof ControlPlaneRackSchema>

export const ControlPlaneSchema = z.object({
  hosting: ControlPlaneHostingSchema.default('kaas'),
  /** Nodes of the Kubernetes cluster (on-prem); three for etcd quorum. */
  nodeCount: z.number().int().min(0).default(3),
  nodeModelId: z.string().default('server-mgmt-121h'),
  uplink: UplinkSpeedSchema.default('2x25G'),
  /** Partition whose site hosts the nodes; empty means the first one. */
  partitionId: z.string().default(''),
  placement: ControlPlanePlacementSchema.default('central-rack'),
  rack: ControlPlaneRackSchema.default({
    widthInches: 19,
    name: 'Control plane rack',
    heightUnits: 42,
    maxPowerWatts: 12000,
    leafModelId: 'switch-as7726',
    leafCount: 2,
  }),
})
export type ControlPlane = z.infer<typeof ControlPlaneSchema>

export function defaultControlPlane(): ControlPlane {
  return ControlPlaneSchema.parse({})
}

export const PlanSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  id: z.string(),
  name: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  partitions: z.array(PartitionSchema),
  externalNetworks: z.array(ExternalNetworkSchema),
  /** Fixed number of spares added per transceiver and cable BOM line. */
  sparesPerLine: z.number().int().min(0).default(2),
  /** IPv4/IPv6 address plan (IPs tab). */
  ipPlan: IpPlanSchema.default(defaultIpPlan),
  /** Where the metal-stack control plane runs (one per installation). */
  controlPlane: ControlPlaneSchema.default(defaultControlPlane),
})
export type Plan = z.infer<typeof PlanSchema>
