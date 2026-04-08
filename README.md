# Cromwell Workflow Visualizer

Interactive D3.js visualization for Cromwell workflow execution with hierarchical layout options and rich node metadata.

## Features

- **WDL Parsing**: Recursively parse WDL files to build call graph hierarchy
- **Real-time Monitoring**: Poll Cromwell API for live workflow execution state
- **Dual Layout Engines**:
  - Force-directed layout (default) with drag-and-drop interactivity
  - ELK-based hierarchical left-to-right layout with container groups
- **Rich Node Tooltips**: Click nodes to inspect workflow ID, Cromwell metadata links, execution status, and runtime parameters
- **3D CSS Effects**: CSS transforms for failed/failing tasks (scale + depth)
- **Failure Propagation**: Failed states bubble up the call graph
- **Scatter Support**: Collapsible scatter groups with progress bars
- **State Filtering**: Filter nodes by Running, Failed, Done states
- **Interactive Dev Server**: Live reload, configuration endpoint, and remote browser support
- **Zoom & Pan**: Responsive navigation controls
- **Error Handling**: Robust error callbacks and UI feedback

## Installation

```bash
npm install cromwell-workflow-visualizer
```

## Requirements

- Node.js >= 18.0.0
- Python 3.10+ (for WDL parsing, optional in browser via server)
- miniwdl Python package (if running WDL parser locally)

### Installing miniwdl

```bash
pip install miniwdl
```

## Quick Start

### Browser Usage

```html
<!DOCTYPE html>
<html>
<head>
  <title>Workflow Visualizer</title>
  <link rel="stylesheet" href="cromwell-visualizer.css">
</head>
<body>
  <div id="graph-container" style="width: 100%; height: 100vh;"></div>

  <script src="cromwell-visualizer.umd.js"></script>
  <script>
    const viz = CromwellWorkflowVisualizer.visualize({
      container: document.getElementById('graph-container'),
      cromwellUrl: 'http://localhost:8000',
      workflowId: '550e8400-e29b-41d4-a716-446655440000',
      wdlFile: '/wdl/EmpiricalFullPipeline.wdl',
      pollInterval: 5000,
      autoPoll: true
    });

    // Switch to ELK layout with ?layout=elk URL parameter
    // Or programmatically via visualization.layout = 'elk'

    // Filter by state
    viz.filterByStates(['Running', 'Failed']);

    // Focus on specific node
    viz.focusNode('GatkGenotyping');

    // Click nodes to inspect details in tooltip
  </script>
</body>
</html>
```

### Node.js Usage

```typescript
import { visualize, WdlParser } from 'cromwell-workflow-visualizer';

// WDL parsing
const wdlResult = await WdlParser.parseFile('/path/to/workflow.wdl', '/base/dir');
console.log(wdlResult.workflows);
console.log(wdlResult.tasks);
console.log(wdlResult.imports);

// Interactive visualization
const viz = visualize({
  container: document.getElementById('graph'),
  cromwellUrl: 'http://localhost:8000',
  workflowId: 'workflow-uuid',
  wdlFile: '/path/to/workflow.wdl',
  wdlBaseUrl: '/path/to/wdl/directory',

  // Display options
  showUnexecuted: false,
  collapsedScatter: true,

  // Layout options
  layout: 'force' | 'elk',  // Default: 'force'

  // Polling options
  pollInterval: 5000,      // milliseconds
  autoPoll: true,

  // Styling
  nodeStateStyles: {
    Running: { color: '#3498db', pulse: true },
    Done: { color: '#27ae60' },
    Failed: { color: '#e74c3c', scale: 1.5, depth: 50 },
    RetryableFailure: { color: '#f39c12', scale: 1.2, depth: 25 }
  },

  // Event callbacks
  onNodeClick: (node) => console.log('Clicked:', node.id),
  onNodeHover: (node) => console.log('Hover:', node?.id),
  onStateChange: (state) => console.log('State:', state),
  onError: (error) => console.error('Error:', error)
});
```

## API Reference

### `visualize(options)`

Creates a new visualization instance.

#### Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `container` | HTMLElement | Required | DOM element to render the graph |
| `cromwellUrl` | string | `"http://localhost:8000"` | Cromwell server URL |
| `workflowId` | string | Required | Workflow UUID to visualize |
| `wdlFile` | string | Optional | Path to WDL file for structure |
| `wdlBaseUrl` | string | Optional | Base directory for WDL imports |
| `showUnexecuted` | boolean | `false` | Show nodes not yet executed |
| `collapsedScatter` | boolean | `true` | Collapse scatter groups by default |
| `layout` | string | `'force'` | Layout engine ('force' or 'elk') |
| `pollInterval` | number | `5000` | Polling interval in milliseconds |
| `autoPoll` | boolean | `true` | Start polling automatically |
| `nodeStateStyles` | object | `{}` | Custom styles per state |
| `onNodeClick` | function | Optional | Node click callback |
| `onNodeHover` | function | Optional | Node hover callback |
| `onStateChange` | function | Optional | Workflow state change callback |
| `onError` | function | Optional | Error callback |

### Instance Methods

#### `render(graph | options)`

Render or update a graph.

```typescript
// Render from scratch
viz.render(graph);

// Update with new data (sync force layout)
viz.update(newGraph);

// Async update for ELK layout
await viz.update(newGraph);
```

#### `filterByStates(states)`

Filter nodes by execution state.

```typescript
viz.filterByStates(['Running', 'Failed']);
```

#### `clearFilters()`

Clear all filters and show all nodes.

```typescript
viz.clearFilters();
```

#### `focusNode(nodeId)`

Zoom and center on a specific node.

```typescript
viz.focusNode('GatkGenotyping');
```

#### `expandScatter(nodeId)` / `collapseScatter(nodeId)`

Expand or collapse a scatter group.

```typescript
viz.expandScatter('GenerateBarcodes');
viz.collapseScatter('GenerateBarcodes');
```

#### `startPolling(interval?)` / `stopPolling()`

Control polling manually.

```typescript
viz.startPolling(10000); // Poll every 10 seconds
viz.stopPolling();
```

#### `refresh()`

Fetch latest state from Cromwell.

```typescript
await viz.refresh();
```

#### `resize()`

Handle container resize.

```typescript
window.addEventListener('resize', () => viz.resize());
```

#### `destroy()`

Clean up and remove visualization.

```typescript
viz.destroy();
```

#### `switchLayout(layoutName: 'force' | 'elk')`

Switch between force-directed and ELK layouts at runtime.

```typescript
viz.switchLayout('elk');
```

## Development Server

### Starting the Server

```bash
# Start with defaults
npm run server

# Start with custom Cromwell and WDL
npm run server -- --cromwell=http://your-cromwell:8000 --wdl=/path/to/wdl

# Start in watch mode
npm run dev
```

### Server Features

- **Live Reload**: Browser auto-refreshes on dist/ changes (supports remote hosts)
- **Configuration Endpoint**: GET /config returns workflowId, wdlFile, cromwellUrl, etc.
- **WDL Parse Handler**: GET /wdl/parse parses WDL server-side via miniwdl (avoids browser shell)
- **D3 Bundle**: Serves D3 from /vendor/d3
- **Multiple Layouts**: Switch via ?layout=elk URL parameter or programmatically
- **Environment Variables**:
  - `PORT` (default: `3000`) - Server port
  - `CROMWELL_URL` (default: `http://localhost:8000`) - Cromwell server
  - `WDL_DIR` (default: `./examples/wdl`) - WDL file directory
  - `WORKFLOW_ID` - Optional workflow ID
  - `DEV_HOSTNAME` - Override livereload hostname for remote browsers

### Usage with EmpiricalFullPipeline

```bash
npm run dev -- --wdl=/path/to/Reads2Map

# Open browser
open http://localhost:3000?workflow=your-workflow-id

# Try ELK layout
open http://localhost:3000?workflow=your-workflow-id&layout=elk
```

## Architecture

```
cromwell-workflow-visualizer/
├── src/
│   ├── index.ts                    # Public API (visualize, WdlParser)
│   ├── parser/
│   │   ├── wdl-parser.ts           # WDL parsing (Python shelling)
│   │   ├── wdl-scanner.ts          # WDL AST scanner
│   │   └── call-graph-builder.ts    # Build internal graph types
│   ├── api/
│   │   ├── cromwell-client.ts      # Cromwell HTTP client
│   │   ├── poll-manager.ts         # Polling lifecycle
│   │   ├── errors.ts               # Custom errors
│   │   └── index.ts                # API exports
│   ├── core/
│   │   ├── graph-merger.ts         # Merge WDL + Cromwell state
│   │   └── index.ts                # Core exports
│   ├── visualization/
│   │   ├── layout.ts               # ILayout interface
│   │   ├── force-layout.ts         # D3 force-directed layout
│   │   ├── elk-layout.ts           # ELK hierarchical layout (NEW)
│   │   ├── node-renderer.ts        # Node rendering (with tooltips)
│   │   ├── edge-renderer.ts        # Edge rendering
│   │   ├── visualization.ts        # Main visualization controller
│   │   └── index.ts                # Visualization exports
│   ├── server/
│   │   ├── dev-server.ts           # Express dev server (NEW features)
│   │   ├── wdl-server.ts           # WDL file and parse handler
│   │   ├── proxy.ts                 # Cromwell API proxy
│   │   └── index.ts                # Server exports
│   └── types/
│       ├── wdl.ts                  # WDL AST types
│       ├── cromwell.ts             # Cromwell API types
│       ├── graph.ts                 # Internal graph types
│       ├── visualization.ts         # D3 types
│       └── index.ts                # Type exports
├── scripts/
│   └── wdl_parser.py               # Python WDL parser (miniwdl)
├── static/
│   ├── index.html                 # Entry HTML (with tooltip handlers)
│   ├── styles.css                 # Basic styles
│   ├── visualization.css          # Graph and tooltip styles
└── test/
    ├── parser/
    │   ├── wdl-parser.test.ts
    │   ├── call-graph-builder.test.ts
    │   └── integration.test.ts
    └── fixtures/
        └── sample-workflow.wdl
```

## Layout Engines

### Force Layout (Default)
- D3.js force simulation
- Draggable nodes
- Animated transitions
- Best for large, complex graphs

### ELK Layout (Hierarchical)
- ELK.js for compound left-to-right layout
- Container groups for workflows and subworkflows
- Dependency-driven ranking
- Absolute coordinate accumulation
- Grid fallback on API errors
- Translucent dashed container boxes
- Depth-sorted rendering (containers behind tasks)

#### Edge Ownership and LCA

ELK's compound graph model requires every edge to be "owned" by the Lowest
Common Ancestor (LCA) of its two endpoints — the deepest container that
encloses both. For example, an edge from `SubworkflowA.TaskX` to
`SubworkflowB.TaskY` must be declared on their shared parent `Workflow`, not
on either subworkflow or the virtual ELK root.

Declaring an edge on the wrong container causes ELK to return `NaN` dimensions
for the intermediate containers it crosses, breaking the entire layout. The
implementation walks each edge's endpoint parent chains to find the LCA before
building the ELK input graph.

Switch between layouts:
- URL parameter: `?layout=elk` in browser
- Programmatically: `viz.switchLayout('elk')`

## WDL Parser

The visualization uses [miniwdl](https://github.com/chanzuckerberg/miniwdl) to parse WDL files.

### Parser API

```typescript
import { WdlParser } from 'cromwell-workflow-visualizer';

const result = await WdlParser.parseFile('/path/to/workflow.wdl', '/base/dir');
console.log(result.workflows);  // Array of workflow names
console.log(result.tasks);      // Array of task objects
console.log(result.imports);    // Array of imported file paths
console.log(result.dependencies); // Implicit edge dependencies (ELK)
```

**Note**: For best performance with large WDL files, use the server-side parse handler:
```http
GET /wdl/parse?path=/path/to/workflow.wdl&base=/base/dir
```

## Cromwell API

Supported endpoints:
- `/api/workflows/v1/{id}/status` — Get workflow status
- `/api/workflows/v1/{id}/metadata` — Get full metadata with task execution details
- `/api/workflows/v1/{id}/subworkflows/expandSubWorkflows` — Expand subworkflow metadata trees
- `/api/workflows/v1/{id}/subworkflows/{subId}` — Fetch specific subworkflow metadata

## Testing

```bash
# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

# Run tests with coverage
npm run test:coverage

# Type check
npm run typecheck

# Lint
npm run lint

# Run a single test file
npm test -- test/parser/wdl-parser.test.ts

# Run tests matching a pattern
npm test -- --testNamePattern="should parse simple workflow"
```

## Building

```bash
# Build UMD and ESM bundles
npm run build

# Watch for changes during development
npm run watch
```

Build output:
- `dist/cromwell-visualizer.umd.js` — Browser-compatible bundle
- `dist/cromwell-visualizer.esm.js` — ESM module for bundlers
- `dist/index.d.ts` — TypeScript definitions

## Examples

### EmpiricalFullPipeline

```bash
# Start dev server with Reads2Map WDL files
npm run dev -- --wdl=/path/to/Reads2Map

# Open in browser
open http://localhost:3000?workflow=your-workflow-id

# Try hierarchical ELK layout
open http://localhost:3000?workflow=your-workflow-id&layout=elk
```

## Troubleshooting

### WDL Parsing Errors

```bash
# Ensure miniwdl is installed
pip show miniwdl

# Test parser manually
python scripts/wdl_parser.py /path/to/workflow.wdl

# Use server-side parse handler (recommended for large files)
curl http://localhost:3000/wdl/parse?path=/path/to/workflow.wdl&base=/base/dir
```

### CORS Issues

The development server proxies `/api/*` requests to Cromwell, avoiding CORS.

For production, configure your reverse proxy:
```nginx
# Express route configuration in dev-server.ts
app.use('/api/', proxy.forward('http://cromwell:8000/api/'));

# Nginx example
location /api/ {
  proxy_pass http://cromwell:8000/api/;
}
```

### Python Module Not Found

If you see `ModuleNotFoundError: No module named 'WDL'`:

```bash
# Install miniwdl
pip install miniwdl

# Or use Python PATH
export PYTHONPATH=/home/user/.local/lib/python3.10/site-packages
```

### ELK Layout API Errors

ELK layout falls back to a grid-based arrangement if the ELK server encounters errors. Check ELK version and ensure it's properly installed via `npm install elkjs`.

### Live Reload Not Working Remotely

The server injects livereload with `connect-livereload` configured with the `DEV_HOSTNAME` from CLI args or environment variables. Verify your hostname matches with `--hostname=your-ip`.

## Development Notes

### Adding New Layout Engines

1. Implement the `ILayout` interface in `src/visualization/layout.ts`
2. Add layout class in a new file or alongside existing layouts
3. Export from `src/visualization/index.ts`
4. Register in `src/visualization/visualization.ts`

### Extending Tooltip Content

Add new info rows in `static/index.html` template or update tooltip generation in `src/visualization/node-renderer.ts`.

### Modifying Graph Visuals

Styling is primarily in static CSS in `static/visualization.css`. Colors and transformations can be customized via the `nodeStateStyles` option in `visualize()`.

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Run tests: `npm test`
5. Run typecheck: `npm run typecheck`
6. Run lint: `npm run lint`
7. Build bundles: `npm run build`
8. Submit a pull request

## License

MIT

## Acknowledgments

- [miniwdl](https://github.com/chanzuckerberg/miniwdl) — WDL parsing
- [D3.js](https://d3js.org/) — Force-directed graph visualization
- [ELK.js](https://eclipse.dev/elk/) — Hierarchical graph layout
- [Cromwell](https://cromwell.readthedocs.io/) — Workflow execution engine