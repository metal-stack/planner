// Static hardware catalog. Hardware facts (part numbers, port counts, U
// heights, nodes per chassis, compatibility) live here as data — derivation
// code in src/derive/ must never hard-code them.
//
// Compatibility (`status`, `switchRoles`, `serverUsages`) follows the official
// metal-stack list. A switch that list does not name carries no `status`:
// it is offered, but validation warns that metal-stack has not verified it.
// The list:
// https://docs.metal-stack.io/ -> Operators -> Hardware Support
// (docs repo: docs/src/operators/hardware.md). Management servers, routers
// and mgmt/OOB gear are not provisioned by metal-stack itself, so the list
// does not apply to them; they carry roles but no support status. CPU, DIMM
// and drive entries are representative public parts verified against
// ark.intel.com, amd.com, micron.com and vendor listings, not the
// compatibility list or sample BOMs.
//
// That list is authoritative for *compatibility only*, not for spelling: it
// mixes prefixed and unprefixed Supermicro models in one table
// (`SYS-2029BT-HNR` beside `5039MD8-H8TNR`) and spells the vendor
// `Edge-Core`, `EdgeCore` and `Edgecore` on the same page. Here, identity is
// split into three fields instead:
//
//   vendor      the manufacturer, in the vendor's own spelling
//   model       the designation people say out loud ('AS7726-32X')
//   partNumber  the orderable ordering code, when a stable one exists
//
// `model` and `partNumber` coincide for Supermicro (SYS-220BT-HNTR) but
// diverge for Intel (E810-CQDA2 vs the ordering code E810CQDA2). For the
// Edgecore switches the full orderable code additionally encodes airflow,
// PSU and region (e.g. 7726-32X-O-AC-F-US for the AS7726-32X / DCS204) —
// choices this planner does not model, so `partNumber` stays the model and
// the configuration is left to the order. Commodity items (copper patch
// leads, LC duplex patch cables) have no stable public SKU and carry none;
// inventing one would be worse than an empty cell.
//
// Description grammar — checked by catalog.test.ts:
//   - spec only: never the vendor, model, part number, U height or node
//     count, all of which are fields above
//   - ports as `<n>× <speed> <form factor>`, comma-separated, in the order
//     of the `ports` array, with PortSpeed spellings (1G/10G/25G/100G)
//   - `×` and `→`, never `x` or `->`
//   - drives as `<n>× <size> <kind>`, e.g. `20× 2.5" NVMe`
//   - parentheses for caveats and cross-references only, never for specs
//   - no trailing period
//
// Part number provenance. Verified against the real orders in sample-boms/
// (untracked): the Supermicro SYS-/SSG- codes, ET7402-SR4, ET5402-SR,
// ET4201-RJ45, ET5402-RJ45, SFP28-25G-SR, all four NOS support licenses
// (S-ECSONIC-* and S-SONIC-EB-*) and the two BlueOptics cable codes. Verified against the vendor's own site:
// AS-3015MR-H8TNR, SYS-2029UZ-TN20R25M, the Intel ordering codes, and the
// two NVIDIA codes (no sample BOM orders GPUs).
//
// Beware search engines here: neither BlueOptics cable code is indexed, and
// Edgecore's site lists ET4202-RJ45 where the orders show ET4201-RJ45. The
// sample BOMs outrank both — they are what was actually bought.

import type { DriveConfig, Nos, RackWidth, UplinkSpeed } from './plan'

export type CatalogCategory =
  | 'switch'
  | 'server'
  | 'chassis'
  | 'accessory'
  | 'rack'
  | 'power'
  | 'router'
  | 'nic'
  | 'gpu'
  | 'cpu'
  | 'memory'
  | 'drive'
  | 'transceiver'
  | 'cable'
  | 'license'

export type SupportStatus = 'stable' | 'alpha'

/** Vendor lifecycle, independent of metal-stack's `status`: a model can be
 *  perfectly supported by metal-stack and no longer orderable. */
export type Availability = 'current' | 'eol' | 'withdrawn'

export type SwitchRole =
  'leaf' | 'spine' | 'superspine' | 'exit' | 'storage-leaf' | 'mgmt-spine' | 'mgmt-leaf'

export type ServerUsage = 'worker' | 'management' | 'storage'

export type PortSpeed = '1G' | '10G' | '25G' | '100G'

/** CPU platform of a server board. 'D-2100' is the soldered Xeon D platform
 *  of the X11 MicroCloud: no orderable CPUs exist for it, but its memory is
 *  configurable like any other board's. */
export type CpuSocket =
  'AM5' | 'SP5' | 'LGA-1700' | 'LGA-3647' | 'LGA-4189' | 'LGA-4677' | 'LGA-4710' | 'D-2100'

export type DimmType = 'ddr5-ecc-udimm' | 'ddr5-rdimm' | 'ddr4-rdimm'

export type DriveType = 'm2-sata' | 'm2-nvme' | 'u3-nvme' | 'e1s-9.5-nvme'

export type GpuWidth = 'single' | 'double'

export type NicFormFactor = 'siom' | 'micro-lp'

// Memory technology follows the socket. Individual boards may also require
// a specific DIMM speed rating, independently of their operating speed.
export const dimmTypeForSocket: Record<CpuSocket, DimmType> = {
  AM5: 'ddr5-ecc-udimm',
  SP5: 'ddr5-rdimm',
  'LGA-1700': 'ddr5-ecc-udimm',
  'LGA-3647': 'ddr4-rdimm',
  'LGA-4189': 'ddr4-rdimm',
  'LGA-4677': 'ddr5-rdimm',
  'LGA-4710': 'ddr5-rdimm',
  'D-2100': 'ddr4-rdimm',
}

/** Platform tier a NOS support license is priced by. The vendors name the
 *  tiers differently — Edgecore sells "40/100G" and "10/25G", Broadcom
 *  "100G" and "10G" — so the license table maps this per NOS. */
export type LicenseClass = '100g' | '25g'

export interface CatalogItem {
  id: string
  category: CatalogCategory
  /** Manufacturer, in the vendor's own spelling: 'Edgecore', 'Supermicro'. */
  vendor?: string
  /** Vendor model designation: 'AS7726-32X', 'SYS-220BT-HNTR'. */
  model?: string
  /** Orderable ordering code, where a stable public one exists. */
  partNumber?: string
  /** Spec only — see the description grammar in the header. */
  description: string
  /** Native mounting width; unspecified equipment uses 19-inch EIA racks. */
  rackWidthInches?: RackWidth
  /** U for EIA equipment, OU for 21-inch ORv3 equipment. */
  heightUnits?: number
  /** Separately ordered tray: this item's BOM quantity counts nodes, while
   * nodesPerChassis and heightUnits describe a populated tray. */
  trayModelId?: string
  /** ORv3 sleds each have their own BMC, unlike the legacy chassis model. */
  bmcPerNode?: boolean
  /** Platform-specific defaults; an empty list deliberately orders no drives. */
  defaultDrives?: DriveConfig[]
  driveType?: DriveType
  /** Verified bays per node, including any separately ordered adapter. */
  driveBays?: { type: DriveType; count: number; adapterModelId?: string }[]
  /** For multi-node chassis (MicroCloud, BigTwin): server nodes per chassis. */
  nodesPerChassis?: number
  /** Typical power draw per chassis / device in watts, for rack power
   *  estimates. MicroCloud and BigTwin figures come from the sample BOMs
   *  (1600 W / 2200 W per full chassis); the rest are datasheet-based
   *  estimates. Partial chassis are scaled by their node count. */
  powerWatts?: number
  /** Rated output capacity of a power shelf or PSU, not its consumption. */
  powerCapacityWatts?: number
  /** Modular power shelf components; its controller is included in the shelf. */
  psuSlots?: number
  psuModelId?: string
  psuBlankModelId?: string
  /** Rack space available before power shelves and mounting reservations. */
  usableHeightUnits?: number
  ports?: { speed: PortSpeed; count: number }[]
  /** Board socket on servers, compatible socket on CPUs. */
  socket?: CpuSocket
  /** Physical cores on CPUs. */
  cores?: number
  /** Hardware threads on CPUs. */
  threads?: number
  /** CPU sockets on servers with modeled multi-CPU configuration. */
  cpuSockets?: 2
  maxCpuTdpWatts?: number
  /** Revision/firmware requirements that the plan cannot verify, keyed by CPU id. */
  cpuCompatibilityNotes?: Record<string, string>
  /** Total ordinary DIMM slots per server node, across all CPU sockets. */
  dimmSlots?: number
  /** Additional qualification requirements, keyed by memory catalog id. */
  dimmCompatibilityNotes?: Record<string, string>
  /** Memory module technology and capacity. */
  dimmType?: DimmType
  dimmGiB?: number
  /** Module's rated transfer rate, not its negotiated operating speed. */
  dimmRatedSpeed?: number
  /** Required module rating on boards that restrict it. */
  requiredDimmRatedSpeed?: number
  /** Proprietary NIC connector; absent means a standard PCIe card. */
  nicFormFactor?: NicFormFactor
  /** Proprietary NIC connectors available on a server. */
  nicFormFactors?: NicFormFactor[]
  /** metal-stack support status; absent = not applicable (mgmt gear, cables…). */
  status?: SupportStatus
  /** Vendor lifecycle; absent = current. */
  availability?: Availability
  /** Fabric roles a switch may take. */
  switchRoles?: SwitchRole[]
  /** Platform tier a switch is licensed as. The license itself depends on
   *  the partition's chosen NOS — see `nosLicenseId`. */
  licenseClass?: LicenseClass
  /** Network OS distributions a switch runs. Each is tied to switching
   *  silicon (Broadcom's and Edgecore's SONiC need a Broadcom ASIC, AsterNOS
   *  ships on Asterfusion hardware, NVIDIA's SONiC needs Spectrum), so a
   *  network can only use the switches that run its `nos`. */
  nosSupport?: Nos[]
  /** Usages a server model fits. */
  serverUsages?: ServerUsage[]
  /** Max GPUs a single server node of this model accepts; absent = none. */
  gpuCapable?: number
  /** On GPUs: the card's slot width. On servers: the widest card a node's
   *  GPU bay accepts (a double-width bay takes single-width cards too). */
  gpuWidth?: GpuWidth
  /** No plan can select this item, so it never reaches a BOM: it is kept
   *  because the official compatibility list names it. Say why. Every
   *  otherwise-unreachable entry must set this (catalog.test.ts), so that
   *  dead entries are a declared choice rather than an oversight. */
  referenceOnly?: string
}

export const catalog: Record<string, CatalogItem> = {
  // --- Switches (official metal-stack compatibility list, SONiC) ---
  // Edgecore's current product names are DCS204 (AS7726-32X), DCS501
  // (AS7712-32X) and EPS201 (AS4630-54TE); the model designations below are
  // what the metal-stack list and the sample BOMs use.
  'switch-as7726': {
    id: 'switch-as7726',
    category: 'switch',
    vendor: 'Edgecore',
    model: 'AS7726-32X',
    partNumber: 'AS7726-32X',
    description: '32× 100G QSFP28',
    heightUnits: 1,
    powerWatts: 300,
    ports: [{ speed: '100G', count: 32 }],
    status: 'stable',
    switchRoles: ['leaf', 'spine', 'superspine', 'exit', 'storage-leaf'],
    licenseClass: '100g',
    nosSupport: ['broadcom-sonic', 'edgecore-sonic'],
  },
  'switch-as7712': {
    id: 'switch-as7712',
    category: 'switch',
    vendor: 'Edgecore',
    model: 'AS7712-32X',
    partNumber: 'AS7712-32X',
    description: '32× 100G QSFP28',
    heightUnits: 1,
    powerWatts: 250,
    ports: [{ speed: '100G', count: 32 }],
    status: 'stable',
    // Edgecore lists AS7712-32X-EC on its end-of-life page.
    availability: 'eol',
    switchRoles: ['leaf', 'spine', 'superspine', 'exit', 'storage-leaf'],
    licenseClass: '100g',
    nosSupport: ['broadcom-sonic', 'edgecore-sonic'],
  },
  'switch-as4630': {
    id: 'switch-as4630',
    category: 'switch',
    vendor: 'Edgecore',
    model: 'AS4630-54TE',
    partNumber: 'AS4630-54TE',
    description: '48× 1G RJ45, 4× 25G SFP28, 2× 100G QSFP28',
    heightUnits: 1,
    powerWatts: 90,
    ports: [
      { speed: '1G', count: 48 },
      { speed: '25G', count: 4 },
      { speed: '100G', count: 2 },
    ],
    status: 'stable',
    switchRoles: ['mgmt-spine', 'mgmt-leaf'],
    licenseClass: '25g',
    nosSupport: ['broadcom-sonic', 'edgecore-sonic'],
  },
  'switch-as4625': {
    id: 'switch-as4625',
    category: 'switch',
    vendor: 'Edgecore',
    model: 'AS4625-54T',
    partNumber: 'AS4625-54T',
    description: '48× 1G RJ45, 6× 10G SFP+',
    heightUnits: 1,
    powerWatts: 70,
    ports: [
      { speed: '1G', count: 48 },
      { speed: '10G', count: 6 },
    ],
    status: 'stable',
    switchRoles: ['mgmt-spine', 'mgmt-leaf'],
    licenseClass: '25g',
    nosSupport: ['broadcom-sonic', 'edgecore-sonic'],
  },

  // --- Switches not on the official metal-stack list ---
  // No `status`: the list does not name them, so validation warns. Roles
  // are what their ports allow, not what metal-stack has verified.
  //
  // Asterfusion CX-N datasheets (2022 CX532P-N sheet, 2026 CX-N series
  // v4.1): Marvell (formerly Innovium) Teralynx ASIC, 1U, AsterNOS
  // preloaded, 2× 10G SFP+ beside the 32 QSFP28 ports. Not the CX532P-N-V2,
  // which is a different ASIC. Power: the 2022 sheet's 330 W AC maximum;
  // the 2026 sheet states 710 W maximum.
  'switch-cx532p': {
    id: 'switch-cx532p',
    category: 'switch',
    vendor: 'Asterfusion',
    model: 'CX532P-N',
    partNumber: 'CX532P-N',
    description: '32× 100G QSFP28, 2× 10G SFP+',
    heightUnits: 1,
    powerWatts: 330,
    ports: [
      { speed: '100G', count: 32 },
      { speed: '10G', count: 2 },
    ],
    switchRoles: ['leaf', 'spine', 'superspine', 'exit', 'storage-leaf'],
    licenseClass: '100g',
    nosSupport: ['asterfusion-asternos'],
  },
  // NVIDIA Spectrum-2 SN3000 hardware manual: the SN3700C is the 100G
  // model, 32× QSFP28, 1U, 242 W. NVIDIA's ordering table lists its OPNs
  // as end of life; the ordering code also encodes airflow and the
  // preinstalled OS (ONIE for SONiC), so `partNumber` stays the model, as
  // for the Edgecore switches. Chosen over the 200G SN3700 (32× QSFP56),
  // whose speed this 100G fabric would not use.
  'switch-sn3700c': {
    id: 'switch-sn3700c',
    category: 'switch',
    vendor: 'NVIDIA',
    model: 'SN3700C',
    partNumber: 'SN3700C',
    description: '32× 100G QSFP28',
    heightUnits: 1,
    powerWatts: 242,
    ports: [{ speed: '100G', count: 32 }],
    availability: 'eol',
    switchRoles: ['leaf', 'spine', 'superspine', 'exit', 'storage-leaf'],
    licenseClass: '100g',
    nosSupport: ['nvidia-sonic'],
  },

  // --- Servers (official metal-stack compatibility list) ---
  'server-microcloud-x11': {
    id: 'server-microcloud-x11',
    category: 'server',
    vendor: 'Supermicro',
    model: 'SYS-5039MD8-H8TNR',
    // sample BOM: "8 Worker-Server: SUPERMICRO SYS-5039MD8-H8TNR".
    partNumber: 'SYS-5039MD8-H8TNR',
    description: 'MicroCloud SuperServer, X11SDD-8C-F board, Xeon D-2141I soldered per node',
    heightUnits: 3,
    powerWatts: 1600,
    nodesPerChassis: 8,
    status: 'stable',
    availability: 'eol',
    serverUsages: ['worker'],
    socket: 'D-2100',
    dimmSlots: 4,
    nicFormFactors: ['micro-lp'],
  },
  'server-microcloud-x13': {
    id: 'server-microcloud-x13',
    category: 'server',
    vendor: 'Supermicro',
    model: 'SYS-531MC-H8TNR',
    partNumber: 'SYS-531MC-H8TNR',
    description: 'MicroCloud SuperServer, X13SCD-F board, single-width GPU per node',
    heightUnits: 3,
    powerWatts: 2000,
    nodesPerChassis: 8,
    status: 'stable',
    serverUsages: ['worker'],
    gpuCapable: 1,
    gpuWidth: 'single',
    socket: 'LGA-1700',
    dimmSlots: 4,
    nicFormFactors: ['micro-lp'],
  },
  'server-microcloud-h13': {
    id: 'server-microcloud-h13',
    category: 'server',
    vendor: 'Supermicro',
    model: 'AS-3015MR-H8TNR',
    partNumber: 'AS-3015MR-H8TNR',
    description: 'MicroCloud A+ Server, H13SRD-F board, AMD EPYC, single-width GPU per node',
    heightUnits: 3,
    powerWatts: 2000,
    nodesPerChassis: 8,
    status: 'stable',
    serverUsages: ['worker'],
    gpuCapable: 1,
    gpuWidth: 'single',
    socket: 'AM5',
    dimmSlots: 4,
    nicFormFactors: ['micro-lp'],
  },
  'server-bigtwin-x11': {
    id: 'server-bigtwin-x11',
    category: 'server',
    vendor: 'Supermicro',
    model: 'SYS-2029BT-HNR',
    partNumber: 'SYS-2029BT-HNR',
    description: 'BigTwin SuperServer, X11DPT-B board',
    heightUnits: 2,
    powerWatts: 2200,
    nodesPerChassis: 4,
    status: 'stable',
    serverUsages: ['worker'],
    availability: 'eol',
    socket: 'LGA-3647',
    cpuSockets: 2,
    dimmSlots: 24,
    // https://www.supermicro.com/datasheet/datasheet_BigTwin.pdf
    nicFormFactors: ['siom'],
  },
  'server-bigtwin-x12': {
    id: 'server-bigtwin-x12',
    category: 'server',
    vendor: 'Supermicro',
    model: 'SYS-220BT-HNTR',
    partNumber: 'SYS-220BT-HNTR',
    description: 'BigTwin SuperServer, X12DPT-B6 board, 6× 2.5" NVMe per node',
    heightUnits: 2,
    powerWatts: 2600,
    nodesPerChassis: 4,
    status: 'stable',
    serverUsages: ['worker'],
    socket: 'LGA-4189',
    cpuSockets: 2,
    dimmSlots: 16,
  },
  'server-bigtwin-x14': {
    id: 'server-bigtwin-x14',
    category: 'server',
    vendor: 'Supermicro',
    model: 'SYS-222BT-HNR',
    partNumber: 'SYS-222BT-HNR',
    description: 'BigTwin SuperServer, X14 generation',
    heightUnits: 2,
    // Typical draw estimate (2x 3600 W nameplate PSUs); not from a sample BOM.
    powerWatts: 2400,
    nodesPerChassis: 4,
    status: 'alpha',
    serverUsages: ['worker'],
    socket: 'LGA-4710',
    cpuSockets: 2,
    dimmSlots: 16,
    // X14DBT-B requires 6400-rated RDIMMs even at lower operating speeds:
    // https://www.supermicro.com/manuals/motherboard/X14/MNL-2674.pdf
    requiredDimmRatedSpeed: 6400,
  },
  'server-ultra-2029u': {
    id: 'server-ultra-2029u',
    category: 'server',
    vendor: 'Supermicro',
    model: 'SYS-2029U-TN24R4T',
    partNumber: 'SYS-2029U-TN24R4T',
    description: 'Ultra SuperServer, X11DPU board, 24× 2.5" NVMe',
    heightUnits: 2,
    // Typical draw estimate (2x 1000 W nameplate PSUs); not from a sample BOM.
    powerWatts: 500,
    nodesPerChassis: 1,
    status: 'alpha',
    serverUsages: ['worker', 'storage'],
    availability: 'eol',
    socket: 'LGA-3647',
    cpuSockets: 2,
    dimmSlots: 24,
  },
  'server-superserver-tn20': {
    id: 'server-superserver-tn20',
    category: 'server',
    vendor: 'Supermicro',
    model: 'SYS-2029UZ-TN20R25M',
    partNumber: 'SYS-2029UZ-TN20R25M',
    description: 'Ultra SuperServer, X11DPU board, 20× 2.5" NVMe',
    heightUnits: 2,
    powerWatts: 700,
    nodesPerChassis: 1,
    status: 'stable',
    serverUsages: ['worker', 'storage'],
    availability: 'eol',
  },
  'server-superserver-tn12': {
    id: 'server-superserver-tn12',
    category: 'server',
    vendor: 'Supermicro',
    model: 'SYS-621C-TN12R',
    partNumber: 'SYS-621C-TN12R',
    description: 'SuperServer, X13DDW-A board, 12× 2.5" NVMe, double-width GPUs',
    heightUnits: 2,
    powerWatts: 800,
    nodesPerChassis: 1,
    status: 'stable',
    serverUsages: ['worker', 'storage'],
    gpuCapable: 2,
    gpuWidth: 'double',
    socket: 'LGA-4677',
    cpuSockets: 2,
    dimmSlots: 16,
  },
  'server-superserver-tr12p': {
    id: 'server-superserver-tr12p',
    category: 'server',
    vendor: 'Supermicro',
    model: 'SSG-5019D8-TR12P',
    partNumber: 'SSG-5019D8-TR12P',
    description: 'SuperStorage, X11SDV-8C-TP8F board, 12× 3.5" SATA',
    heightUnits: 1,
    powerWatts: 500,
    nodesPerChassis: 1,
    status: 'stable',
    serverUsages: ['worker', 'storage'],
    availability: 'eol',
  },
  'server-lenovo-sd530': {
    id: 'server-lenovo-sd530',
    category: 'server',
    vendor: 'Lenovo',
    model: 'SD530',
    // Machine type of the compute node. A complete order also needs the D2
    // enclosure (MT 7X20) that holds four of these — the catalog cannot
    // express chassis-plus-node yet, so this line counts nodes only.
    partNumber: '7X21',
    description: 'ThinkSystem compute node for the D2 enclosure',
    heightUnits: 2,
    powerWatts: 2000,
    nodesPerChassis: 4,
    status: 'alpha',
    availability: 'withdrawn',
    serverUsages: ['worker'],
  },
  // Gigabyte's Open Rack line is alpha in the metal-stack hardware list.
  // Model facts: https://www.gigabyte.com/Enterprise/Data-Center/TO25-S12-AA01
  // https://www.gigabyte.com/Enterprise/Data-Center/TO25-Z12-AA01-rev-1x
  // Each TO25-BT0 tray holds two separately ordered compute sleds.
  'server-gigabyte-to25-s12': {
    id: 'server-gigabyte-to25-s12',
    category: 'server',
    vendor: 'GIGABYTE',
    model: 'TO25-S12-AA01',
    partNumber: 'TO25-S12-AA01',
    description: 'ORv3 compute sled, MS13-HD0 board, 2× E1.S NVMe, SATA M.2, 48V DC',
    rackWidthInches: 21,
    heightUnits: 2,
    nodesPerChassis: 2,
    trayModelId: 'chassis-gigabyte-to25-bt0',
    bmcPerNode: true,
    // Planning estimate per populated tray, including fans, excluding GPUs.
    powerWatts: 800,
    status: 'alpha',
    serverUsages: ['worker', 'storage'],
    socket: 'LGA-4677',
    dimmSlots: 8,
    maxCpuTdpWatts: 250,
    // User manual §§3-7-3/4: 24 Gbit restrictions.
    // https://download.gigabyte.com/FileList/Manual/server_manual_e_TO25-S12-AA01_v1.pdf
    dimmCompatibilityNotes: {
      'mem-ddr5r-24g':
        '24 GB RDIMMs need CPU and BIOS qualification: the TO25-S12 manual limits 24 Gbit DRAM with 4th Gen Xeon to XCC processors and full eight-DIMM populations. Do not assume support from the socket or DDR5 type alone; confirm the selected CPU and DIMM combination with GIGABYTE.',
    },
    gpuCapable: 1,
    gpuWidth: 'double',
    driveBays: [
      { type: 'm2-sata', count: 1 },
      { type: 'e1s-9.5-nvme', count: 2 },
    ],
    defaultDrives: [
      { modelId: 'drive-m2-sata-480', perNode: 1 },
      { modelId: 'drive-e1s-1920', perNode: 1 },
    ],
  },
  'server-gigabyte-to25-z12': {
    id: 'server-gigabyte-to25-z12',
    category: 'server',
    vendor: 'GIGABYTE',
    model: 'TO25-Z12-AA01',
    partNumber: 'TO25-Z12-AA01',
    description: 'ORv3 compute sled, MZ13-HD0 board, AMD EPYC 9004/9005, 4× E1.S NVMe, 48V DC',
    rackWidthInches: 21,
    heightUnits: 2,
    nodesPerChassis: 2,
    trayModelId: 'chassis-gigabyte-to25-bt0',
    bmcPerNode: true,
    // Planning estimate per populated tray, including fans, excluding GPUs.
    powerWatts: 800,
    status: 'alpha',
    serverUsages: ['worker', 'storage'],
    socket: 'SP5',
    dimmSlots: 12,
    maxCpuTdpWatts: 240,
    // https://www.gigabyte.com/Enterprise/Data-Center/TO25-Z12-AA01-rev-3x
    cpuCompatibilityNotes: {
      'cpu-epyc-9015':
        'EPYC 9015 requires an EPYC 9005-qualified TO25-Z12 hardware revision and BIOS. Rev. 3.x lists EPYC 9005 support; confirm the exact barebone revision with GIGABYTE before ordering an older or unspecified sled.',
    },
    gpuCapable: 1,
    gpuWidth: 'double',
    // https://download.gigabyte.com/FileList/DataSheet/TO25-Z12_datasheet_v1.3.pdf
    driveBays: [
      { type: 'm2-nvme', count: 1, adapterModelId: 'adapter-gigabyte-cmtp192' },
      { type: 'e1s-9.5-nvme', count: 4 },
    ],
    defaultDrives: [
      { modelId: 'drive-m2-480', perNode: 1 },
      { modelId: 'drive-e1s-1920', perNode: 1 },
    ],
  },
  'adapter-gigabyte-cmtp192': {
    id: 'adapter-gigabyte-cmtp192',
    category: 'accessory',
    vendor: 'GIGABYTE',
    model: 'CMTP192',
    partNumber: '9CMTP192NR-00',
    description: 'Internal M.2 NVMe expansion card, PCIe Gen4 x4, 2280/22110',
  },
  'chassis-gigabyte-to25-bt0': {
    id: 'chassis-gigabyte-to25-bt0',
    category: 'chassis',
    vendor: 'GIGABYTE',
    model: 'TO25-BT0-AA01',
    partNumber: 'TO25-BT0-AA01',
    description: 'ORv3 compute tray, shared fans and bus bar connection',
    rackWidthInches: 21,
    heightUnits: 2,
    nodesPerChassis: 2,
  },
  // Gigabyte lists EIA conversion shelves as ORv3 rack options:
  // https://www.gigabyte.com/FileUpload/Global/WebPage/1052/OCP-ORV3-Solution.pdf
  // Adapter quantities use a height estimate. The exact
  // shelf/rail SKU depends on its height, depth and load, so no SKU is invented.
  'rack-adapter-19-to-21': {
    id: 'rack-adapter-19-to-21',
    category: 'chassis',
    model: '19″ to 21″ rack adapter kit',
    description:
      'EIA mounting kit for ORV3 (select shelf or rails for device height, depth and load)',
    rackWidthInches: 21,
  },
  // Rack and included bus bar: https://www.gigabyte.com/Enterprise/Data-Center/DOA3-ST0
  // 43 usable OU; the reinforced bar occupies the 23rd OU of the 44OU frame.
  // The published ordering number has a configuration wildcard, so use the
  // model until the supplier confirms an orderable configuration.
  'rack-gigabyte-doa3-st0': {
    id: 'rack-gigabyte-doa3-st0',
    category: 'rack',
    vendor: 'GIGABYTE',
    model: 'DOA3-ST0',
    description: 'ORV3 rack frame, integrated 48V DC bus bar',
    rackWidthInches: 21,
    heightUnits: 44,
    usableHeightUnits: 43,
  },
  // Gigabyte lists Delta's 21-inch 33 kW shelf as an option for DOA3-ST0.
  // Fully populated assembly: six 5.5 kW PSUs and a power management controller.
  // https://www.deltaww.com/en-US/products/power-solutions
  // https://www.gigabyte.com/FileUpload/Global/WebPage/1052/OCP-ORV3-Solution.pdf
  // Quote as an assembly, not a bare shelf; no separate PSU/controller lines.
  'power-orv3-shelf-33kw': {
    id: 'power-orv3-shelf-33kw',
    category: 'power',
    vendor: 'Delta',
    model: '33 kW ORV3 power shelf assembly',
    referenceOnly: 'Legacy fully populated assembly retained for existing price books',
    description: '48V DC power shelf, 6× 5.5 kW PSUs, power management controller',
    rackWidthInches: 21,
    heightUnits: 1,
    powerCapacityWatts: 33000,
  },
  // Keep the fully populated assembly above for existing price books. The
  // derived BOM now quotes the shelf/controller and fitted PSUs separately.
  // Delta's 33 kW shelf has six 5.5 kW PSU slots:
  // https://www.deltaww.com/en-US/products/power-solutions
  'power-orv3-shelf': {
    id: 'power-orv3-shelf',
    category: 'power',
    vendor: 'Delta',
    model: 'ORV3 power shelf with controller',
    description: '48V DC distribution, six PSU slots (PSUs and slot blanks ordered separately)',
    rackWidthInches: 21,
    heightUnits: 1,
    psuSlots: 6,
    psuModelId: 'power-orv3-psu-5500w',
    psuBlankModelId: 'power-orv3-psu-blank',
  },
  'power-orv3-psu-5500w': {
    id: 'power-orv3-psu-5500w',
    category: 'power',
    vendor: 'Delta',
    model: 'ORV3 5.5 kW PSU module',
    description: 'Hot-pluggable AC to 48V DC rectifier (confirm shelf-compatible ordering code)',
    powerCapacityWatts: 5500,
  },
  // Empty PSU slots need airflow blanks: OCP power shelf specification §5.8.
  // https://www.opencompute.org/documents/ocp-open-rack-v3-power-shelf-rev-1-0-1-pdf
  'power-orv3-psu-blank': {
    id: 'power-orv3-psu-blank',
    category: 'power',
    model: 'ORV3 PSU slot blank',
    description: 'Airflow blanking panel for an unpopulated rectifier bay',
  },
  'power-orv3-input-cable-set': {
    id: 'power-orv3-input-cable-set',
    category: 'power',
    model: 'ORV3 power shelf input cable set',
    description: 'Complete AC feed cable set per shelf (confirm site connectors and feed rating)',
    rackWidthInches: 21,
  },
  // Management servers are not provisioned by metal-stack, so the
  // compatibility list does not apply and any current 1U dual-socket server
  // will do. The X11-generation 6019U is kept for plans that already name
  // it; new plans get the X13 Hyper (see defaults.ts).
  'server-mgmt': {
    id: 'server-mgmt',
    category: 'server',
    vendor: 'Supermicro',
    model: 'SYS-6019U-TN4R4T',
    partNumber: 'SYS-6019U-TN4R4T',
    description: 'Ultra SuperServer, 4× 3.5" bays (not provisioned by metal-stack)',
    heightUnits: 1,
    powerWatts: 400,
    nodesPerChassis: 1,
    availability: 'eol',
    serverUsages: ['management'],
  },
  'server-mgmt-121h': {
    id: 'server-mgmt-121h',
    category: 'server',
    vendor: 'Supermicro',
    model: 'SYS-121H-TNR',
    partNumber: 'SYS-121H-TNR',
    description: 'Hyper SuperServer, X13DEM board, 8× 2.5" NVMe (not provisioned by metal-stack)',
    heightUnits: 1,
    powerWatts: 500,
    nodesPerChassis: 1,
    serverUsages: ['management'],
  },

  // --- Routers ---
  'router-internet': {
    id: 'router-internet',
    category: 'router',
    // Deliberately vendor-neutral: any 1U server with two dual-port 100G
    // NICs does the job, and the sample BOMs specify it this way.
    description: 'Internet router, 2× dual-port 100G QSFP28 (Intel E810-CQDA2)',
    heightUnits: 1,
    ports: [{ speed: '100G', count: 4 }],
    powerWatts: 400,
  },

  // --- NICs (official metal-stack compatibility list) ---
  // Intel's ordering codes drop the hyphen of the marketing model name.
  'nic-e810-xxvda2': {
    id: 'nic-e810-xxvda2',
    category: 'nic',
    vendor: 'Intel',
    model: 'E810-XXVDA2',
    partNumber: 'E810XXVDA2',
    description: 'Dual-port 2× 25G SFP28',
    status: 'stable',
    ports: [{ speed: '25G', count: 2 }],
  },
  'nic-e810-cqda2': {
    id: 'nic-e810-cqda2',
    category: 'nic',
    vendor: 'Intel',
    model: 'E810-CQDA2',
    // MM# 978322 (retail unit); OEM tray is E810CQDA2G2P5.
    partNumber: 'E810CQDA2',
    description: 'Dual-port 2× 100G QSFP28',
    status: 'stable',
    ports: [{ speed: '100G', count: 2 }],
  },
  'nic-xxv710-da2': {
    id: 'nic-xxv710-da2',
    category: 'nic',
    vendor: 'Intel',
    model: 'XXV710-DA2',
    partNumber: 'XXV710DA2',
    description: 'Dual-port 2× 25G SFP28',
    status: 'stable',
    ports: [{ speed: '25G', count: 2 }],
  },
  'nic-connectx5': {
    id: 'nic-connectx5',
    category: 'nic',
    vendor: 'Mellanox',
    model: 'MCX512A-ACAT',
    partNumber: 'MCX512A-ACAT',
    description: 'ConnectX-5, dual-port 2× 25G SFP28',
    status: 'stable',
    ports: [{ speed: '25G', count: 2 }],
  },
  'nic-connectx6lx': {
    id: 'nic-connectx6lx',
    category: 'nic',
    vendor: 'NVIDIA',
    model: 'MCX631102AN-ADAT',
    partNumber: 'MCX631102AN-ADAT',
    description: 'ConnectX-6 Lx, dual-port 2× 25G SFP28',
    status: 'stable',
    ports: [{ speed: '25G', count: 2 }],
  },
  'nic-aoc-mh25g': {
    id: 'nic-aoc-mh25g',
    category: 'nic',
    vendor: 'Supermicro',
    model: 'AOC-MH25G-m2S2T',
    partNumber: 'AOC-MH25G-m2S2T',
    // https://www.supermicro.com/en/products/accessories/addon/AOC-MH25G-m2S2T.php
    nicFormFactor: 'siom',
    description: 'ConnectX-4 Lx, 2× 25G SFP28, 2× 10G RJ45',
    status: 'stable',
    ports: [
      { speed: '25G', count: 2 },
      { speed: '10G', count: 2 },
    ],
  },
  'nic-aoc-s25g': {
    id: 'nic-aoc-s25g',
    category: 'nic',
    vendor: 'Supermicro',
    model: 'AOC-S25G-m2S',
    partNumber: 'AOC-S25G-m2S',
    description: 'ConnectX-4 Lx, dual-port 2× 25G SFP28',
    status: 'stable',
    ports: [{ speed: '25G', count: 2 }],
  },
  'nic-aoc-ctg-i2s': {
    id: 'nic-aoc-ctg-i2s',
    category: 'nic',
    vendor: 'Supermicro',
    model: 'AOC-CTG-i2S',
    partNumber: 'AOC-CTG-i2S',
    nicFormFactor: 'micro-lp',
    description: 'Dual-port 2× 10G SFP+',
    status: 'stable',
    ports: [{ speed: '10G', count: 2 }],
    referenceOnly:
      '10G server uplinks are not modeled; the X11 MicroCloud is planned at 25G like every other group',
  },

  // --- CPUs (representative public orderable parts) ---
  'cpu-epyc-4344p': {
    id: 'cpu-epyc-4344p',
    category: 'cpu',
    vendor: 'AMD',
    model: 'EPYC 4344P',
    partNumber: '100-000001479',
    description: '8 cores, 16 threads, 3.8 GHz base',
    cores: 8,
    threads: 16,
    powerWatts: 65,
    socket: 'AM5',
  },
  'cpu-xeon-e2488': {
    id: 'cpu-xeon-e2488',
    category: 'cpu',
    vendor: 'Intel',
    model: 'Xeon E-2488',
    partNumber: 'CM8071505024520',
    description: '8 cores, 16 threads, 3.2 GHz base',
    cores: 8,
    threads: 16,
    powerWatts: 95,
    socket: 'LGA-1700',
  },
  'cpu-xeon-4309y': {
    id: 'cpu-xeon-4309y',
    category: 'cpu',
    vendor: 'Intel',
    model: 'Xeon Silver 4309Y',
    partNumber: 'CD8068904658102',
    description: '8 cores, 16 threads, 2.8 GHz base',
    cores: 8,
    threads: 16,
    powerWatts: 105,
    socket: 'LGA-4189',
  },
  'cpu-xeon-5318y': {
    id: 'cpu-xeon-5318y',
    category: 'cpu',
    vendor: 'Intel',
    model: 'Xeon Gold 5318Y',
    partNumber: 'CD8068904656703',
    description: '24 cores, 48 threads, 2.1 GHz base',
    cores: 24,
    threads: 48,
    powerWatts: 165,
    socket: 'LGA-4189',
  },
  'cpu-xeon-4509y': {
    id: 'cpu-xeon-4509y',
    category: 'cpu',
    vendor: 'Intel',
    model: 'Xeon Silver 4509Y',
    partNumber: 'PK8071305554400',
    description: '8 cores, 16 threads, 2.6 GHz base',
    cores: 8,
    threads: 16,
    powerWatts: 125,
    socket: 'LGA-4677',
  },
  'cpu-xeon-6442y': {
    id: 'cpu-xeon-6442y',
    category: 'cpu',
    vendor: 'Intel',
    model: 'Xeon Gold 6442Y',
    partNumber: 'PK8071305120500',
    description: '24 cores, 48 threads, 2.6 GHz base',
    cores: 24,
    threads: 48,
    powerWatts: 225,
    socket: 'LGA-4677',
  },

  'cpu-xeon-6252': {
    id: 'cpu-xeon-6252',
    category: 'cpu',
    vendor: 'Intel',
    model: 'Xeon Gold 6252',
    partNumber: 'CD8069504194401',
    description: '24 cores, 48 threads, 2.1 GHz base',
    cores: 24,
    threads: 48,
    powerWatts: 150,
    socket: 'LGA-3647',
    availability: 'eol',
  },
  'cpu-xeon-4215r': {
    id: 'cpu-xeon-4215r',
    category: 'cpu',
    vendor: 'Intel',
    model: 'Xeon Silver 4215R',
    partNumber: 'CD8069504449200',
    description: '8 cores, 16 threads, 3.2 GHz base',
    cores: 8,
    threads: 16,
    powerWatts: 130,
    socket: 'LGA-3647',
    availability: 'eol',
  },
  'cpu-xeon-6342': {
    id: 'cpu-xeon-6342',
    category: 'cpu',
    vendor: 'Intel',
    model: 'Xeon Gold 6342',
    partNumber: 'CD8068904657701',
    description: '24 cores, 48 threads, 2.8 GHz base',
    cores: 24,
    threads: 48,
    powerWatts: 230,
    socket: 'LGA-4189',
  },
  'cpu-xeon-6334': {
    id: 'cpu-xeon-6334',
    category: 'cpu',
    vendor: 'Intel',
    model: 'Xeon Gold 6334',
    partNumber: 'CD8068904657601',
    description: '8 cores, 16 threads, 3.6 GHz base',
    cores: 8,
    threads: 16,
    powerWatts: 165,
    socket: 'LGA-4189',
  },
  'cpu-xeon-4516y': {
    id: 'cpu-xeon-4516y',
    category: 'cpu',
    vendor: 'Intel',
    model: 'Xeon Silver 4516Y+',
    partNumber: 'PK8072205559200',
    description: '24 cores, 48 threads, 2.2 GHz base',
    cores: 24,
    threads: 48,
    powerWatts: 185,
    socket: 'LGA-4677',
  },
  'cpu-xeon-6542y': {
    id: 'cpu-xeon-6542y',
    category: 'cpu',
    vendor: 'Intel',
    model: 'Xeon Gold 6542Y',
    partNumber: 'PK8072205559600',
    description: '24 cores, 48 threads, 2.9 GHz base',
    cores: 24,
    threads: 48,
    powerWatts: 250,
    socket: 'LGA-4677',
  },
  'cpu-xeon-6527p': {
    id: 'cpu-xeon-6527p',
    category: 'cpu',
    vendor: 'Intel',
    model: 'Xeon 6527P',
    partNumber: 'PK8072006348300',
    description: '24 cores, 48 threads, 3.0 GHz base',
    cores: 24,
    threads: 48,
    powerWatts: 255,
    socket: 'LGA-4710',
  },
  'cpu-xeon-6714p': {
    id: 'cpu-xeon-6714p',
    category: 'cpu',
    vendor: 'Intel',
    model: 'Xeon 6714P',
    partNumber: 'PK8072006399000',
    description: '8 cores, 16 threads, 4.0 GHz base',
    cores: 8,
    threads: 16,
    powerWatts: 165,
    socket: 'LGA-4710',
  },
  'cpu-epyc-4364p': {
    id: 'cpu-epyc-4364p',
    category: 'cpu',
    vendor: 'AMD',
    model: 'EPYC 4364P',
    partNumber: '100-000001477',
    description: '8 cores, 16 threads, 4.5 GHz base',
    cores: 8,
    threads: 16,
    powerWatts: 105,
    socket: 'AM5',
  },

  // https://www.amd.com/en/products/processors/server/epyc/9005-series/amd-epyc-9015.html
  'cpu-epyc-9015': {
    id: 'cpu-epyc-9015',
    category: 'cpu',
    vendor: 'AMD',
    model: 'EPYC 9015',
    partNumber: '100-000001553',
    description: '8 cores, 16 threads, 3.6 GHz base',
    cores: 8,
    threads: 16,
    powerWatts: 125,
    socket: 'SP5',
  },
  // https://www.amd.com/en/products/processors/server/epyc/4th-generation-9004-and-8004-series/amd-epyc-9254.html
  'cpu-epyc-9254': {
    id: 'cpu-epyc-9254',
    category: 'cpu',
    vendor: 'AMD',
    model: 'EPYC 9254',
    partNumber: '100-000000480',
    description: '24 cores, 48 threads, 2.9 GHz base',
    cores: 24,
    threads: 48,
    powerWatts: 200,
    socket: 'SP5',
  },

  // --- Memory (representative public orderable parts) ---
  'mem-ddr5u-16g': {
    id: 'mem-ddr5u-16g',
    category: 'memory',
    vendor: 'Micron',
    partNumber: 'MTC10C1084S1EC48BA1',
    description: '16 GB DDR5-4800 ECC UDIMM',
    dimmType: 'ddr5-ecc-udimm',
    dimmGiB: 16,
    dimmRatedSpeed: 4800,
  },
  'mem-ddr5u-32g': {
    id: 'mem-ddr5u-32g',
    category: 'memory',
    vendor: 'Micron',
    partNumber: 'MTC20C2085S1EC48BA1',
    description: '32 GB DDR5-4800 ECC UDIMM',
    dimmType: 'ddr5-ecc-udimm',
    dimmGiB: 32,
    dimmRatedSpeed: 4800,
  },
  'mem-ddr4r-16g': {
    id: 'mem-ddr4r-16g',
    category: 'memory',
    vendor: 'Micron',
    partNumber: 'MTA18ASF2G72PZ-3G2R',
    description: '16 GB DDR4-3200 RDIMM',
    dimmType: 'ddr4-rdimm',
    dimmGiB: 16,
    dimmRatedSpeed: 3200,
  },
  'mem-ddr4r-32g': {
    id: 'mem-ddr4r-32g',
    category: 'memory',
    vendor: 'Micron',
    partNumber: 'MTA36ASF4G72PZ-3G2R',
    description: '32 GB DDR4-3200 RDIMM',
    dimmType: 'ddr4-rdimm',
    dimmGiB: 32,
    dimmRatedSpeed: 3200,
  },
  'mem-ddr5r-16g': {
    id: 'mem-ddr5r-16g',
    category: 'memory',
    vendor: 'Micron',
    partNumber: 'MTC10F1084S1RC48BA1',
    description: '16 GB DDR5-4800 RDIMM',
    dimmType: 'ddr5-rdimm',
    dimmGiB: 16,
    dimmRatedSpeed: 4800,
  },
  'mem-ddr5r-32g': {
    id: 'mem-ddr5r-32g',
    category: 'memory',
    vendor: 'Micron',
    partNumber: 'MTC20F2085S1RC48BA1',
    description: '32 GB DDR5-4800 RDIMM',
    dimmType: 'ddr5-rdimm',
    dimmGiB: 32,
    dimmRatedSpeed: 4800,
  },

  'mem-ddr5r-24g': {
    id: 'mem-ddr5r-24g',
    category: 'memory',
    vendor: 'Micron',
    partNumber: 'MTC10F108YS1RC48BB1R',
    description: '24 GB DDR5-4800 RDIMM',
    dimmType: 'ddr5-rdimm',
    dimmGiB: 24,
    dimmRatedSpeed: 4800,
  },

  'mem-ddr5r-6400-16g': {
    id: 'mem-ddr5r-6400-16g',
    category: 'memory',
    vendor: 'Kingston',
    // https://www.kingston.com/datasheets/KSM64R52BS8-16MH.pdf
    partNumber: 'KSM64R52BS8-16MH',
    description: '16 GB DDR5-6400 RDIMM',
    dimmType: 'ddr5-rdimm',
    dimmGiB: 16,
    dimmRatedSpeed: 6400,
  },
  'mem-ddr5r-6400-32g': {
    id: 'mem-ddr5r-6400-32g',
    category: 'memory',
    vendor: 'Kingston',
    // https://www.kingston.com/datasheets/KSM64R52BD8-32HA.pdf
    partNumber: 'KSM64R52BD8-32HA',
    description: '32 GB DDR5-6400 RDIMM',
    dimmType: 'ddr5-rdimm',
    dimmGiB: 32,
    dimmRatedSpeed: 6400,
  },

  // --- Drives (representative public orderable parts) ---
  'drive-m2-480': {
    id: 'drive-m2-480',
    category: 'drive',
    vendor: 'Micron',
    model: '7450 PRO',
    partNumber: 'MTFDKBA480TFR-1BC1ZABYY',
    description: '480 GB M.2 NVMe',
    driveType: 'm2-nvme',
  },
  'drive-nvme-960': {
    id: 'drive-nvme-960',
    category: 'drive',
    vendor: 'Micron',
    model: '7450 PRO',
    partNumber: 'MTFDKCB960TFR-1BC1ZABYY',
    description: '960 GB 2.5" U.3 NVMe',
    driveType: 'u3-nvme',
  },

  // https://www.micron.com/products/storage/ssd/data-center-ssd/5400-sata-ssd/part-catalog
  'drive-m2-sata-480': {
    id: 'drive-m2-sata-480',
    category: 'drive',
    vendor: 'Micron',
    model: '5400 PRO',
    partNumber: 'MTFDDAV480TGA-1BC1ZTAYY',
    description: '480 GB M.2 SATA',
    driveType: 'm2-sata',
  },
  // https://www.kioxia.com/en-jp/business/ssd/data-center-ssd/xd7p.html
  'drive-e1s-1920': {
    id: 'drive-e1s-1920',
    category: 'drive',
    vendor: 'KIOXIA',
    model: 'XD7P',
    partNumber: 'KXDZ1RJJ1T92',
    description: '1.92 TB E1.S 9.5 mm NVMe',
    driveType: 'e1s-9.5-nvme',
  },
  'drive-e1s-3840': {
    id: 'drive-e1s-3840',
    category: 'drive',
    vendor: 'KIOXIA',
    model: 'XD7P',
    partNumber: 'KXDZ1RJJ3T84',
    description: '3.84 TB E1.S 9.5 mm NVMe',
    driveType: 'e1s-9.5-nvme',
  },

  // --- GPUs (official metal-stack compatibility list) ---
  // The list names "RTX 6000" without a generation; the Ada Generation is
  // the current product and is assumed here. No sample BOM orders GPUs, so
  // these are vendor-site figures only.
  'gpu-rtx-6000-ada': {
    id: 'gpu-rtx-6000-ada',
    category: 'gpu',
    vendor: 'NVIDIA',
    model: 'RTX 6000 Ada',
    partNumber: '900-5G133-2250-000',
    description: '48 GB GDDR6 ECC, PCIe 4.0 ×16, dual slot',
    powerWatts: 300,
    gpuWidth: 'double',
    status: 'stable',
  },
  'gpu-h100-pcie': {
    id: 'gpu-h100-pcie',
    category: 'gpu',
    vendor: 'NVIDIA',
    model: 'H100 PCIe',
    partNumber: '900-21010-0000-000',
    description: '80 GB HBM2e, PCIe 5.0 ×16, dual slot',
    powerWatts: 350,
    gpuWidth: 'double',
    status: 'stable',
  },

  // --- Transceivers ---
  // Edgecore original designations, as referenced by the sample BOMs (which
  // order BlueOptics equivalents against them: BO27Q856S1D for the 25G SR,
  // BO28L859S1D for the 100G SR4).
  'sfp-25g-sr': {
    id: 'sfp-25g-sr',
    category: 'transceiver',
    vendor: 'Edgecore',
    model: 'SFP28-25G-SR',
    partNumber: 'SFP28-25G-SR',
    description: '25GBASE-SR SFP28, LC duplex, 100 m on OM4',
  },
  'sfp-100g-sr4': {
    id: 'sfp-100g-sr4',
    category: 'transceiver',
    vendor: 'Edgecore',
    model: 'ET7402-SR4',
    partNumber: 'ET7402-SR4',
    description: '100GBASE-SR4 QSFP28, MPO-12, 100 m on OM4',
  },
  'sfp-10g-sr': {
    id: 'sfp-10g-sr',
    category: 'transceiver',
    vendor: 'Edgecore',
    model: 'ET5402-SR',
    partNumber: 'ET5402-SR',
    description: '10GBASE-SR SFP+, LC duplex, 300 m on OM4',
  },
  'sfp-rj45-1g': {
    id: 'sfp-rj45-1g',
    category: 'transceiver',
    vendor: 'Edgecore',
    model: 'ET4201-RJ45',
    partNumber: 'ET4201-RJ45',
    description: '1000BASE-T SFP, RJ45, 100 m on Cat5',
    referenceOnly: "the cabling model uses the switches' native RJ45 ports, not transceivers",
  },
  'sfp-rj45-10g': {
    id: 'sfp-rj45-10g',
    category: 'transceiver',
    vendor: 'Edgecore',
    model: 'ET5402-RJ45',
    partNumber: 'ET5402-RJ45',
    description: '10GBASE-T SFP+, RJ45, 30 m on Cat6A',
    referenceOnly: "the cabling model uses the switches' native RJ45 ports, not transceivers",
  },

  // --- Cables ---
  // The BlueOptics codes encode a length: SFP6262FU3MKB is the 3 m trunk,
  // SFP6262FU5MKB the 5 m one. The catalog has no length dimension yet, so
  // these pin the 5 m variant the sample BOMs order most.
  'cable-mtp-trunk': {
    id: 'cable-mtp-trunk',
    category: 'cable',
    vendor: 'BlueOptics',
    model: 'SFP6262FU5MKB',
    partNumber: 'SFP6262FU5MKB',
    description: 'MTP → MTP trunk, OM4, 5 m, 100G point-to-point',
  },
  'cable-mtp-breakout': {
    id: 'cable-mtp-breakout',
    category: 'cable',
    vendor: 'BlueOptics',
    model: 'SFP6141FU5MKB',
    partNumber: 'SFP6141FU5MKB',
    description: 'MTP → 4× LC duplex breakout, OM4, 5 m, 100G → 4× 25G',
  },
  'cable-lc-duplex': {
    id: 'cable-lc-duplex',
    category: 'cable',
    // Commodity: the sample BOMs specify it by spec and length, not SKU.
    description: 'LC duplex patch, OM4 50/125 µm, 10G / 25G point-to-point',
  },
  'cable-rj45': {
    id: 'cable-rj45',
    category: 'cable',
    // Commodity: no stable public SKU. The previous 'RJ45-1G' was invented.
    description: 'Cat6 patch, RJ45, 1G (OOB and management)',
  },

  // --- Licenses ---
  // One NOS support license per switch, picked by the partition's `nos` and
  // the switch's `licenseClass` (see nosLicenseId). Both sets are priced
  // side by side in the sample BOMs, which evaluated the two distributions
  // on the same hardware ("1x Leaf EdgeCore SONiC, 1x Leaf Broadcom SONiC").
  //
  // Edgecore's own distribution is closed to new customers: existing support
  // contracts run out with no renewal. Broadcom's is current, and Edgecore
  // sells and qualifies its switches for it.
  'lic-sonic-eb-100g': {
    id: 'lic-sonic-eb-100g',
    category: 'license',
    vendor: 'Broadcom',
    // The sample BOM writes this one without the trailing "Y" that the
    // other three carry; reproduced as ordered.
    model: 'S-SONIC-EB-100G-3',
    partNumber: 'S-SONIC-EB-100G-3',
    description: 'Enterprise SONiC support and maintenance, 3 years, 100G platform',
  },
  'lic-sonic-eb-10g': {
    id: 'lic-sonic-eb-10g',
    category: 'license',
    vendor: 'Broadcom',
    model: 'S-SONIC-EB-10G-3Y',
    partNumber: 'S-SONIC-EB-10G-3Y',
    description: 'Enterprise SONiC support and maintenance, 3 years, 10G platform',
  },
  // Ids kept as they were so existing price books stay keyed correctly.
  'lic-sonic-100g': {
    id: 'lic-sonic-100g',
    category: 'license',
    vendor: 'Edgecore',
    model: 'S-ECSONIC-40-100G-3Y',
    partNumber: 'S-ECSONIC-40-100G-3Y',
    description: 'Enterprise SONiC support and maintenance, 3 years, 40G/100G platform',
    availability: 'eol',
  },
  'lic-sonic-25g': {
    id: 'lic-sonic-25g',
    category: 'license',
    vendor: 'Edgecore',
    model: 'S-ECSONIC-10-25G-3Y',
    partNumber: 'S-ECSONIC-10-25G-3Y',
    description: 'Enterprise SONiC support and maintenance, 3 years, 10G/25G platform',
    availability: 'eol',
  },
}

/** The NOS choices a network can make.
 *
 *  None of the options is free of caveats, and the planner shows them at
 *  the point of choice rather than after the fact: Edgecore's distribution
 *  is the one the official metal-stack hardware list verifies, but it is
 *  end-of-life at the vendor; Broadcom's is current and qualified by
 *  Edgecore on this hardware, but does not appear in that list. AsterNOS
 *  and NVIDIA's SONiC each run only on their vendor's switches, and neither
 *  is on the list. Their support licenses have no verified part numbers
 *  yet, so they order none. */
export interface NosOption {
  id: Nos
  vendor: string
  name: string
  /** Whether the official metal-stack hardware list names this NOS. */
  verified: boolean
  /** Support license per platform tier; a tier without one orders none. */
  licenses: Partial<Record<LicenseClass, string>>
}

export const nosOptions: NosOption[] = [
  {
    id: 'broadcom-sonic',
    vendor: 'Broadcom',
    name: 'Enterprise SONiC',
    verified: false,
    licenses: { '100g': 'lic-sonic-eb-100g', '25g': 'lic-sonic-eb-10g' },
  },
  {
    id: 'edgecore-sonic',
    vendor: 'Edgecore',
    name: 'Enterprise SONiC',
    verified: true,
    licenses: { '100g': 'lic-sonic-100g', '25g': 'lic-sonic-25g' },
  },
  {
    id: 'asterfusion-asternos',
    vendor: 'Asterfusion',
    name: 'AsterNOS',
    verified: false,
    licenses: {},
  },
  {
    id: 'nvidia-sonic',
    vendor: 'NVIDIA',
    name: 'SONiC',
    verified: false,
    licenses: {},
  },
]

export function nosOption(nos: Nos): NosOption {
  return nosOptions.find((o) => o.id === nos) ?? nosOptions[0]
}

/** Support license a switch needs under a given NOS, or undefined when the
 *  model carries no license class (routers, servers), does not run that
 *  NOS (validation reports it) or the NOS has no license for its tier. */
export function nosLicenseId(nos: Nos, modelId: string): string | undefined {
  const licenseClass = catalog[modelId]?.licenseClass
  if (!licenseClass || !runsNos(modelId, nos)) return undefined
  return nosOption(nos).licenses[licenseClass]
}

/** Whether a switch model runs a NOS. */
export function runsNos(modelId: string, nos: Nos): boolean {
  return catalog[modelId]?.nosSupport?.includes(nos) ?? false
}

/** The NOS a network moves to when a switch model is picked for it: the
 *  current one when the model runs it, else the first the model runs. */
export function nosForSwitch(nos: Nos, modelId: string): Nos {
  const supported = catalog[modelId]?.nosSupport
  return !supported?.length || supported.includes(nos) ? nos : supported[0]
}

/** NOS options some switch for one of these roles runs, so a network is
 *  never offered a NOS it has no hardware for. */
export function nosOptionsForRoles(roles: SwitchRole[]): NosOption[] {
  const switches = roles.flatMap((role) => switchesForRole(role))
  return nosOptions.filter((option) => switches.some((item) => runsNos(item.id, option.id)))
}

/** "Broadcom Enterprise SONiC" — how the NOS is named in the UI and BOM. */
export function nosLabel(nos: Nos): string {
  const option = nosOption(nos)
  return `${option.vendor} ${option.name}`
}

/** Ids renamed or removed in newer catalog versions -> current replacement. */
export const legacyIdMap: Record<string, string> = {
  'server-microcloud': 'server-microcloud-x11',
  'server-bigtwin': 'server-bigtwin-x11',
  'server-lightbits': 'server-superserver-tn20',
  'switch-as5835': 'switch-as7726',
}

export function currentCatalogId(id: string): string {
  return legacyIdMap[id] ?? id
}

export function catalogItem(id: string): CatalogItem {
  const item = catalog[id]
  if (!item) throw new Error(`Unknown catalog id: ${id}`)
  return item
}

export function portCount(item: CatalogItem, speed: PortSpeed): number {
  return item.ports?.find((p) => p.speed === speed)?.count ?? 0
}

// Dropdown order: current hardware first, then eol, then withdrawn.
// Catalog order within each group (the sort is stable).
const availabilityRank: Record<Availability, number> = { current: 0, eol: 1, withdrawn: 2 }

function rankOf(item: CatalogItem): number {
  return availabilityRank[item.availability ?? 'current']
}

function byAvailability(a: CatalogItem, b: CatalogItem): number {
  return rankOf(a) - rankOf(b)
}

export function switchesForRole(role: SwitchRole): CatalogItem[] {
  return Object.values(catalog)
    .filter((i) => i.switchRoles?.includes(role))
    .sort(byAvailability)
}

export function serversForUsage(usage: ServerUsage, widthInches?: RackWidth): CatalogItem[] {
  return Object.values(catalog)
    .filter(
      (i) =>
        i.serverUsages?.includes(usage) && (widthInches === undefined || fitsRack(i, widthInches)),
    )
    .sort(byAvailability)
}

/** Whether a GPU card physically fits a server node's GPU bay: a
 *  double-width bay takes any card, a single-width bay only single-width
 *  cards. */
export function gpuFits(gpu: CatalogItem, server: CatalogItem): boolean {
  return server.gpuWidth === 'double' || gpu.gpuWidth === 'single'
}

/** GPU models offerable for a server model — empty unless it accepts any,
 *  and only cards that fit its GPU bay width. */
export function gpusForServer(serverModelId: string): CatalogItem[] {
  const server = catalog[serverModelId]
  if (!server?.gpuCapable) return []
  return Object.values(catalog)
    .filter((i) => i.category === 'gpu' && gpuFits(i, server))
    .sort(byAvailability)
}

/** "EPYC 4344P (8C/16T)" — how CPUs are named in dropdowns and summaries.
 *  Extra notes join the parenthesis: cpuLabel(cpu, 'preset'). */
export function cpuLabel(cpu: CatalogItem, ...notes: string[]): string {
  const extra = notes.length ? `, ${notes.join(', ')}` : ''
  return `${itemLabel(cpu.id)} (${cpu.cores}C/${cpu.threads}T${extra})`
}

export function uplinkPortSpeed(uplink: UplinkSpeed): PortSpeed {
  return uplink === '2x25G' ? '25G' : '100G'
}

export function nicFitsServer(nic: CatalogItem, server: CatalogItem): boolean {
  return !nic.nicFormFactor || (server.nicFormFactors?.includes(nic.nicFormFactor) ?? false)
}

export function nicsForServer(serverModelId: string, uplink: UplinkSpeed): CatalogItem[] {
  const server = catalog[serverModelId]
  if (!server || server.category !== 'server') return []
  const speed = uplinkPortSpeed(uplink)
  return Object.values(catalog)
    .filter(
      (item) =>
        item.category === 'nic' && portCount(item, speed) > 0 && nicFitsServer(item, server),
    )
    .sort(byAvailability)
}

export function defaultNicId(uplink: UplinkSpeed): string {
  return uplink === '2x25G' ? 'nic-e810-xxvda2' : 'nic-e810-cqda2'
}

/** Does not verify hardware revision or BIOS requirements. */
export function cpuFitsServer(cpu: CatalogItem, server: CatalogItem): boolean {
  return (
    cpu.category === 'cpu' &&
    server.category === 'server' &&
    !!server.socket &&
    cpu.socket === server.socket &&
    (!server.maxCpuTdpWatts ||
      (cpu.powerWatts !== undefined && cpu.powerWatts <= server.maxCpuTdpWatts))
  )
}

export function cpusForServer(serverModelId: string): CatalogItem[] {
  const server = catalog[serverModelId]
  if (!server?.socket) return []
  return Object.values(catalog)
    .filter((item) => cpuFitsServer(item, server))
    .sort(byAvailability)
}

/** Each installed CPU enables its own memory slots. Sources: X11DPT-B /
 * X11DPU (12 per CPU), X12DPT-B6 / X14DBT-B / X13DDW-A (8 per CPU).
 * X12 persistent-memory-only slots are excluded from dimmSlots.
 * https://www.supermicro.com/manuals/motherboard/X13/MNL-2434.pdf
 * https://www.supermicro.com/manuals/motherboard/X12/MNL-2317.pdf */
export function availableDimmSlots(serverModelId: string, cpuCount = 1): number | undefined {
  const server = catalog[serverModelId]
  if (!server?.dimmSlots) return undefined
  const sockets = server.cpuSockets ?? 1
  return (server.dimmSlots / sockets) * Math.min(cpuCount, sockets)
}

export function dimmsForServer(serverModelId: string): CatalogItem[] {
  const server = catalog[serverModelId]
  const socket = server?.socket
  if (!socket) return []
  const dimmType = dimmTypeForSocket[socket]
  return Object.values(catalog)
    .filter(
      (item) =>
        item.category === 'memory' &&
        item.dimmType === dimmType &&
        (!server.requiredDimmRatedSpeed || item.dimmRatedSpeed === server.requiredDimmRatedSpeed),
    )
    .sort(byAvailability)
}

/** The drives a node carries when a configuration names none: one M.2 boot
 *  drive and one data drive. */
export const defaultDrives: DriveConfig[] = [
  { modelId: 'drive-m2-480', perNode: 1 },
  { modelId: 'drive-nvme-960', perNode: 1 },
]

/** Check verified bay types where modeled; legacy servers retain their choices. */
export function driveFitsServer(drive: CatalogItem, serverModelId: string): boolean {
  const bays = catalog[serverModelId]?.driveBays
  return !bays || bays.some((bay) => bay.type === drive.driveType)
}

export function driveOptions(serverModelId?: string): CatalogItem[] {
  return Object.values(catalog)
    .filter(
      (item) =>
        item.category === 'drive' && (!serverModelId || driveFitsServer(item, serverModelId)),
    )
    .sort(byAvailability)
}

/** How a BOM line names its item: the model people say, else the ordering
 *  code, else the raw id. */
export function itemLabel(id: string): string {
  const item = catalog[id]
  return item?.model ?? item?.partNumber ?? id
}

/** ORv3 racks accept EIA gear with an adapter; the reverse is not possible. */
export function fitsRack(item: CatalogItem, widthInches: RackWidth): boolean {
  return (item.rackWidthInches ?? 19) <= widthInches
}

/** Planning estimate, not a verified rail-kit requirement: 1 adapter for
 * 1U equipment and 2 for chassis of 2U or taller. */
export function defaultRackAdapterCount(item: CatalogItem): number {
  return (item.heightUnits ?? 1) >= 2 ? 2 : 1
}

/** Mounting adapters for physical 19-inch devices in a 21-inch rack. Internal
 * components and native ORv3 trays do not need separate mounting kits. */
export function rackAdapterFor(item: CatalogItem, widthInches: RackWidth): string | undefined {
  return widthInches === 21 &&
    (item.rackWidthInches ?? 19) === 19 &&
    ['server', 'switch', 'router', 'chassis'].includes(item.category)
    ? 'rack-adapter-19-to-21'
    : undefined
}

/** Native height unit label for a rack. */
export function rackUnit(widthInches: RackWidth): 'U' | 'OU' {
  return widthInches === 21 ? 'OU' : 'U'
}

/** Reserve whole rack units, allowing for EIA conversion shelves in ORv3.
 * The shelf's own extra space is site-specific and must be reserved manually. */
export function heightInRack(modelId: string, widthInches: RackWidth): number {
  const item = catalog[modelId]
  const nativeWidth = item?.rackWidthInches ?? 19
  const height = item?.heightUnits ?? 1
  if (nativeWidth === widthInches) return height
  return Math.ceil((height * (nativeWidth === 21 ? 48 : 44.45)) / (widthInches === 21 ? 48 : 44.45))
}

export function drivesForServer(modelId: string): DriveConfig[] {
  return catalog[modelId]?.defaultDrives ?? defaultDrives
}
