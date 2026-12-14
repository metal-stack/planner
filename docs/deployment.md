# Deployment

Every push to `main` that passes CI is published to GitHub Pages at
[https://planner.metal-stack.io/](https://planner.metal-stack.io/) by the `deploy` job in
[`.github/workflows/ci.yml`](../.github/workflows/ci.yml). It is gated on `needs: build`, so only a
commit that passed lint, formatting, the notices check, the build and the tests is ever deployed.

The former address, https://metal-stack.github.io/planner/, redirects there. Plans saved in the
browser belong to the address they were saved under, so plans kept at the old address do not carry
over.

## Base path

The workflow builds with `BASE_PATH` set to the base path GitHub Pages reports through
`actions/configure-pages`: the root on the custom domain, `/<repo>/` on a project site without
one. Local builds keep the root default, and a fork deploys under its own name with no edit.

To reproduce a fork's project-site build locally, worth doing if an asset ever 404s under the
sub-path:

```sh
BASE_PATH=/planner/ npm run build
npx vite preview --base=/planner/   # http://localhost:4173/planner/
```

Pass the base to `preview` as well as to `build`: serving a sub-path build from the root is
exactly the mismatch that hides this class of bug.
