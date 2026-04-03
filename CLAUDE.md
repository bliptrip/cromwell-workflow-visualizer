# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What This Project Is

A TypeScript npm library that visualizes Cromwell workflow execution as an interactive D3.js force-directed graph. It parses WDL files (via Python miniwdl), polls the Cromwell REST API for live execution state, merges the two, and renders nodes with state-based styling including 3D CSS effects for failed tasks.

## Prerequisites

- Node.js >= 18.0.0
- Python 3.10+ with `miniwdl` installed (`pip install miniwdl`)

## Commands

```bash
npm run build          # Build UMD + ESM bundles to dist/
npm test               # Run Jest test suite
npm run test:watch     # Jest in watch mode
npm run test:coverage  # Jest with coverage report
npm run typecheck      # TypeScript type check (no emit)
npm run lint           # ESLint on src/**/*.ts
npm run dev            # Start Express dev server (default port 3000)
```

**Run a single test file:**
```bash
npm test -- test/parser/wdl-parser.test.ts
```

**Run tests matching a name pattern:**
```bash
npm test -- --testNamePattern="should parse simple workflow"
```

**Dev server with options:**
```bash
npm run dev -- --port=3001 --cromwell=http://your-cromwell:8000 --wdl=/path/to/wdl
```

**Test the Python WDL parser manually:**
```bash
python scripts/wdl_parser.py /path/to/workflow.wdl
```

## Architecture

Data flows through four stages:

1. **Parse** (`src/parser/`) — `WdlParser` shells out to `scripts/wdl_parser.py` (Python/miniwdl), which recursively resolves WDL imports and outputs a JSON AST. `CallGraphBuilder` converts that AST into the internal `CallGraph` type.

2. **Fetch** (`src/api/`) — `CromwellClient` calls the Cromwell REST API (`/api/workflows/v1/{id}/metadata`). `PollManager` wraps it in a polling loop.

3. **Merge** (`src/core/graph-merger.ts`) — `GraphMerger` overlays live Cromwell execution state onto the static WDL call graph, propagating failure states up through the hierarchy.

4. **Render** (`src/visualization/`) — `Visualization` orchestrates `ForceLayout` (D3 force simulation config), `NodeRenderer`, and `EdgeRenderer` to produce an SVG in the target DOM container. Failed nodes get 3D CSS transforms (scale + depth).

The public entry point is `src/index.ts`, which exports `visualize()` and `WdlParser`.

## Build Output

Rollup produces two bundles; D3 is kept external (not bundled):
- `dist/cromwell-visualizer.umd.js` — for direct browser use
- `dist/cromwell-visualizer.esm.js` — for module bundlers

## Type Organization

`src/types/` has four files that define the shape of data at each stage:
- `wdl.ts` — WDL AST types from miniwdl output
- `cromwell.ts` — Cromwell API response types
- `graph.ts` — Internal `GraphNode` / `CallGraph` types (post-merge)
- `visualization.ts` — D3 simulation and rendering types

## Dev Server

`src/server/` is an Express server used only for local development. It serves static files from `static/`, proxies `/api/*` to Cromwell (avoiding CORS), and serves WDL files. Not included in the library bundle.

## Testing

Tests live in `test/` and mirror `src/` structure. Fixtures are in `test/fixtures/` (two `.wdl` files). Tests run in a Node environment (not jsdom). Coverage is collected from `src/**/*.ts`.
