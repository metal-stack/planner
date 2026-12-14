# Architecture

The planner is a client-only single-page app (React, Vite, TypeScript). It has no backend and
makes no network requests.

## One plan, everything derived

The whole app operates on a single `Plan` document, described by Zod schemas in
`src/model/plan.ts`; the TypeScript types are inferred from them. Everything else is derived from
the plan and never stored:

| Module                       | Derives                                                 |
| ---------------------------- | ------------------------------------------------------- |
| `src/derive/bom.ts`          | BOM lines, quantities and the reason for each           |
| `src/derive/topology.ts`     | the topology graph (nodes and links)                    |
| `src/derive/controlPlane.ts` | where the control plane's hardware lands                |
| `src/derive/rackLayout.ts`   | rack elevations and the rack-group spread               |
| `src/derive/bandwidth.ts`    | fabric oversubscription ratios                          |
| `src/derive/validate.ts`     | validation issues                                       |
| `src/derive/nodes.ts`        | node tallies per rack, partition and plan               |
| `src/derive/ip/`             | CIDR arithmetic, the IP address plan and its validation |

## Hardware catalog

Hardware facts live in `src/model/catalog.ts`, never in derivation code: part numbers, port
counts, height units, nodes per chassis, typical power draw, vendor lifecycle and metal-stack
compatibility. The compatibility data mirrors the official
[hardware list](https://docs.metal-stack.io/docs/hardware).

## State and persistence

State lives in a Zustand store with undo history (Zundo) and localStorage persistence
(`src/store/planStore.ts`). JSON import and rehydration both run through `migrateRawPlan()`
(`src/model/migrate.ts`) and are validated against the schema; `SCHEMA_VERSION` is the plan file
format version. The price book is stored separately and is never part of a plan.

## Views

Views under `src/views/` only render. The topology diagram and the rack elevations are plain SVG:
the derivation decides what exists and how it connects, the view decides positions and colors.

[`CLAUDE.md`](../CLAUDE.md) documents the conventions and domain rules in more depth.
