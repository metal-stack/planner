# Features

A metal-stack installation ties a lot of numbers together: racks, ports, power, bandwidth,
addresses and part numbers all move as soon as one of them does. The planner keeps them
consistent: you edit the plan, everything else follows from it and is checked against the
official metal-stack hardware compatibility list. Every BOM quantity says how it was derived, so
an order can be reviewed rather than trusted.

## Plan editor

A plan holds one or more partitions (metal-stack failure domains). Each partition has:

- a **central rack** with internet routers, exits, spines, optional superspines, management
  spines and management servers, plus the external networks that attach at the routers;
- any number of **compute racks**. A compute rack is either a single rack or a _rack group_:
  three physical racks sharing the middle rack's leaf pair and management leaf. Every physical
  rack gets its own number by default (a group takes three), and names stay editable.

A side panel shows node and rack tallies, the validation issues and a topology thumbnail, all
updated as you type.

## Rack formats and ORV3 power

Each rack or rack group can be switched between 19-inch EIA (U) and 21-inch ORV3 (OU) under
Advanced. Partition defaults seed new racks and set the central rack's format; existing saved
plans default to 19-inch racks.

- Selecting an ORV3 node switches its rack or rack group to ORV3. If the rack already holds
  19-inch servers, a confirmation warns about the format change and the mounting adapters it
  adds to the BOM; cancelling keeps the plan unchanged. 21-inch nodes in 19-inch racks remain
  incompatible.
- ORV3 racks accept 19-inch equipment: the BOM estimates one mounting adapter kit per 1U chassis
  or device and two for 2U and taller, counted per physical chassis (partially filled ones
  included). Choose shelves or rails to match each device's height, depth and load.
- Gigabyte TO25-S12 and TO25-Z12 sleds use separately counted TO25-BT0 two-node trays, with one
  BMC link per sled.
- Every physical ORV3 rack (all three members of a rack group, central racks and on-prem
  control-plane racks included) gets one GIGABYTE DOA3-ST0 frame with its integrated 48V bus
  bar.
- Delta power shelves have six slots for 5.5 kW PSU modules and a power management controller.
  Each feed gets `ceil(estimated equipment watts / 5500)` PSU modules for N+N redundancy, with
  `ceil(modules per feed / 6)` shelves per feed. The BOM lists shelves, fitted PSU modules,
  blanking panels for empty slots and one AC input cable set per shelf. A 3 kW load, for
  example, gets two shelves with one PSU each and ten blanks. Empty racks get a frame but no
  shelves.
- The load comes from the rack elevation's server, GPU and switch estimates, including partial
  trays and each rack group's actual distribution. The rack power budget is a separate limit:
  changing it affects validation, not shelf quantities.
- Rack diagrams show each power shelf as a 1OU slot labeled by feed A or B, above switches and
  servers; the bus bar is in the BOM but not drawn. Used height includes the shelves. The
  reference frame provides 43OU, and validation flags anything taller. Allow separately for
  space the mounting hardware needs.
- Shared rack infrastructure belongs to the Production BOM scope. Supplier-specific ordering
  codes remain blank pending confirmation, and battery backup is excluded. Confirm bus bar
  capacity, shelf configuration, site feeds and AC distribution for 19-inch devices with the
  supplier. TO25 power values are planning estimates; SP5 CPU/RAM parts for the Z12 and the TO25
  E1.S/boot-drive options are not modeled yet, and the planner flags those omissions instead of
  adding incompatible parts.

Hardware references: [GIGABYTE rack specifications](https://www.gigabyte.com/Enterprise/Data-Center/DOA3-ST0)
and [Delta power solutions](https://www.deltaww.com/en-US/products/power-solutions).

## CPU sockets and RAM

Modeled dual-socket servers offer one or two identical CPUs, for the whole group or an individual
chassis position. The BOM counts the CPUs, and RAM validation checks the DIMM slots enabled by the
installed CPUs and at least one DIMM per CPU. Total RAM stays unchanged when the CPU count
changes; existing plans keep one CPU per node.

## Validation

- Port budgets of leaves, spines, exits, management leaves and management spines, including the
  4×25G breakout math for 25G server uplinks.
- Rack height and power budget.
- Fabric oversubscription: every rack shows its leaf → spine ratio, and a partition can require a
  non-blocking 1:1 fabric.
- Management network redundancy and the official metal-stack hardware compatibility list.
  Dropdowns only offer hardware supported for the role.

Every issue points at the section that can fix it.

## Topology view

The fabric per partition, switchable between the production network (default), the management
network and the central rack alone. Wheel to zoom, drag to pan, hover a device to highlight its
links, click a rack to jump to its editor section. Server uplinks and BMC links are counted in the
BOM but intentionally not drawn.

## Rack view

Height-unit elevations of every physical rack with an estimated power draw against the rack's
budget. A rack group's three racks are drawn in one box, showing how its chassis spread evenly
across them. Click a rack to edit it.

## Bill of materials

Switches with their SONiC licenses, internet routers, servers (chassis derived from node counts),
NICs, spares, and the complete cabling: server uplinks with breakout math, 100G fabric and router
links, copper OOB and management links, and the fiber uplinks of the management leaves. Grouped by
category, scoped to the whole plan or one partition and to the production or management network,
with an optional "derived from" column that explains every quantity. On screen and as CSV or XLSX.

An optional **price book** (kept in the browser, separate from the plan, importable and
exportable as JSON) turns the BOM into a cost estimate with line totals, category subtotals and a
grand total.

## IP address plan

IPv4 and IPv6 (dual-stack) ranges: public internet ranges, the project CIDR with one super network
per partition, and the Kubernetes pod and service ranges of shoot and seed clusters. The tab
derives the limits (partitions, project networks, workers and pods per cluster, services,
tenants), allocates a super network to every partition, shows an example cluster, and sizes each
partition's infrastructure ranges (underlay loopbacks, PXE, management and transfer networks) from
its switches and servers. Overlapping or misaligned ranges are reported like any other issue, and
the address plan exports as CSV.

## Templates and plan files

| Template         | Contents                                                                                                  |
| ---------------- | --------------------------------------------------------------------------------------------------------- |
| PoC              | One partition, non-redundant management network, one rack with 8 workers on a leaf pair.                  |
| Production       | One partition, redundant management network, two rack groups with 112 workers each and 3 storage servers. |
| Three partitions | Three partitions, each like _Production_.                                                                 |

Every change is undoable. **Export JSON** saves a plan file and **Import JSON** loads one; plan
files carry a format version, so files written by an older planner are migrated on import.

## Demo mode

**Demo** in the header plays a guided build of the Production template, about 85 seconds long:
an animated cursor names the plan, sets up the management network, adds two rack groups with
their workers and storage servers and switches the control plane to on-prem nodes, with a
caption explaining each concept. It then tours the topology, the rack elevations, the IP plan
and the BOM.

- Your plan is put aside while the demo runs and comes back when it ends, unless you choose
  **Keep this plan**, which takes over the demo's result as one undoable edit. Nothing the demo
  does is stored or enters the undo history.
- Pause and resume with the button or Space, restart, play at 2×, or stop with Esc. A click
  anywhere on the page pauses the demo; the plan cannot be edited under a running demo.
- **Loop** starts over after the end. For an unattended event screen, open the planner with
  `?demo` (for example `https://planner.metal-stack.io/?demo`): the demo starts at once and
  loops.

## Screenshots

The screenshots show the **Production** template; the IP plan uses _Three partitions_ with the
compact pod-range preset.

![Plan editor](screenshots/plan.png)
![Topology](screenshots/topology.png)
![Rack elevations](screenshots/racks.png)
![IP address plan](screenshots/ips.png)
![BOM](screenshots/bom.png)
