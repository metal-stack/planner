<p align="center">
  <img src="src/assets/metal-stack-logo.svg" width="72" alt="" />
</p>

<h1 align="center">metal-stack planner</h1>

<p align="center">
  Plan a <a href="https://metal-stack.io">metal-stack</a> installation in the browser:<br />
  configure the production and management networks, see the resulting topology and rack elevations,<br />
  and get an orderable hardware bill of materials.
</p>

<p align="center">
  <strong><a href="https://planner.metal-stack.io/">Open the planner</a></strong>
</p>

---

> **Alpha.** The hardware catalog, the derivation rules and the plan file format are still
> moving. Review the numbers before ordering from them.

The planner runs entirely in your browser. Plans are kept in localStorage and can be exported as
JSON files; there is no backend, no account and no network request.

## Features

You edit one plan; everything else is derived from it and recomputed as you type.

- **Plan editor:** partitions with a central rack, compute racks or three-rack groups, server
  groups, the management network and external networks.
- **Validation:** port, height, power and bandwidth budgets, checked against the official
  metal-stack hardware compatibility list. Every issue links to the section that fixes it.
- **Topology and rack views:** the fabric per partition and an elevation of every physical rack
  with its estimated power draw.
- **Bill of materials:** switches, licenses, servers, NICs, cabling and spares, each quantity
  explained. On screen, as CSV or as XLSX, optionally priced.
- **IP address plan:** dual-stack ranges per partition, derived limits and infrastructure
  subnets, exportable as CSV.
- **Templates, undo/redo and JSON import/export.**
- **Demo mode:** the Demo button builds the Production template step by step with captions,
  then tours the views; your own plan comes back afterwards. Open the planner with `?demo`
  to loop it on an event screen.

See [docs/features.md](docs/features.md) for the details.

![Plan editor](docs/screenshots/plan.png)

| Topology                                   | Rack elevations                                |
| ------------------------------------------ | ---------------------------------------------- |
| ![Topology](docs/screenshots/topology.png) | ![Rack elevations](docs/screenshots/racks.png) |

| IP address plan                              | Bill of materials                |
| -------------------------------------------- | -------------------------------- |
| ![IP address plan](docs/screenshots/ips.png) | ![BOM](docs/screenshots/bom.png) |

## Getting started

Use the hosted version at **[planner.metal-stack.io](https://planner.metal-stack.io/)**, or run
it locally:

```sh
npm install
npm run dev        # http://localhost:5173
```

Pick a starting point from **Templates** on the Plan tab: _PoC_ (one rack with 8 workers),
_Production_ (two rack groups with 112 workers each and 3 storage servers) or _Three partitions_.

## Documentation

- [Features](docs/features.md): what the planner models and how it derives its numbers
- [Architecture](docs/architecture.md): the plan document and the derivation modules
- [Development](docs/development.md): commands, tests, dependencies and advisories
- [Deployment](docs/deployment.md): GitHub Pages and base paths

Contributions follow the
[metal-stack contributing guide](https://docs.metal-stack.io/stable/development/contributing/).

## License

[MIT](LICENSE), Copyright (c) 2026 The metal-stack Authors. Third-party license notices for the
bundled code are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
