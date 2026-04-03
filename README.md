# Cromwell Workflow Visualizer

Interactive D3.js visualization for Cromwell workflow execution with 3D CSS effects for failed tasks.

## Features

- **WDL Parsing**: Recursively parse WDL files to build call graph hierarchy
- **Real-time Monitoring**: Poll Cromwell API for live workflow execution state
- **D3.js Visualization**: Force-directed graph with hierarchical layout
- **State Filtering**: Filter nodes by Running, Failed, Done states
- **Scatter Support**: Collapsible scatter groups with progress bars
- **3D Effects**: CSS transforms for failed tasks (scale + depth)
- **Failure Propagation**: Failed states bubble up the call graph
- **Responsive**: Zoom/pan controls for navigation

## Installation

```bash
npm install cromwell-workflow-visualizer
```

## Requirements

- Node.js >= 18.0.0
- Python 3.10+ (for WDL parsing)
- miniwdl Python package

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
    
    // Filter by state
    viz.filterByStates(['Running', 'Failed']);
    
    // Focus on specific node
    viz.focusNode('GatkGenotyping');
  </script>
</body>
</html>
```

### Node.js Usage

```typescript
import { visualize } from 'cromwell-workflow-visualizer';

const viz = visualize({
  container: document.getElementById('graph'),
  cromwellUrl: 'http://localhost:8000',
  workflowId: 'workflow-uuid',
  wdlFile: '/path/to/workflow.wdl',
  wdlBaseUrl: '/path/to/wdl/directory',
  
  // Display options
  showUnexecuted: false,
  collapsedScatter: true,
  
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
| `pollInterval` | number | `5000` | Polling interval in milliseconds |
| `autoPoll` | boolean | `true` | Start polling automatically |
| `nodeStateStyles` | object | `{}` | Custom styles per state |
| `onNodeClick` | function | Optional | Node click callback |
| `onNodeHover` | function | Optional | Node hover callback |
| `onStateChange` | function | Optional | Workflow state change callback |
| `onError` | function | Optional | Error callback |

### Instance Methods

#### `render(graph)`

Render a graph.

```typescript
viz.render(graph);
```

#### `update(graph)`

Update with new graph data.

```typescript
viz.update(newGraph);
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

## Development Server

Start the development server:

```bash
npm run dev
```

With custom options:

```bash
npm run dev -- --port=3001 --cromwell=http://your-cromwell:8000 --wdl=/path/to/wdl
```

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `CROMWELL_URL` | `http://localhost:8000` | Cromwell server URL |
| `WDL_DIR` | `./examples/wdl` | WDL file directory |
| `PORT` | `3000` | Server port |

## Architecture

```
cromwell-workflow-visualizer/
├── src/
│   ├── index.ts                    # Public API
│   ├── parser/
│   │   ├── wdl-parser.ts           # WDL parsing (calls Python)
│   │   └── call-graph-builder.ts    # Build graph from WDL AST
│   ├── api/
│   │   ├── cromwell-client.ts      # Cromwell HTTP client
│   │   ├── poll-manager.ts         # Polling lifecycle
│   │   └── errors.ts               # Custom errors
│   ├── core/
│   │   └── graph-merger.ts         # Merge WDL + Cromwell state
│   ├── visualization/
│   │   ├── force-layout.ts         # D3 force simulation
│   │   ├── node-renderer.ts        # Node rendering
│   │   ├── edge-renderer.ts        # Edge rendering
│   │   └── visualization.ts        # Main component
│   ├── server/
│   │   ├── dev-server.ts           # Express server
│   │   ├── proxy.ts                 # Cromwell API proxy
│   │   └── wdl-server.ts            # WDL file server
│   └── types/
│       ├── wdl.ts                  # WDL AST types
│       ├── cromwell.ts             # Cromwell API types
│       ├── graph.ts                 # Internal graph types
│       └── visualization.ts         # D3 types
├── scripts/
│   └── wdl_parser.py               # Python WDL parser (miniwdl)
├── static/
│   ├── index.html                 # Entry HTML
│   ├── styles.css                 # Basic styles
│   └── visualization.css          # Graph styles
└── test/
    ├── parser/
    │   ├── wdl-parser.test.ts
    │   ├── call-graph-builder.test.ts
    │   └── integration.test.ts
    └── fixtures/
        ├── sample-workflow.wdl
        └── complex-workflow.wdl
```

## WDL Parser

The visualization uses [miniwdl](https://github.com/chanzuckerberg/miniwdl) to parse WDL files. The parser:

1. Resolves `import` statements recursively
2. Extracts `workflow`, `task`, `call`, `scatter`, and `if` blocks
3. Builds a hierarchical call graph
4. Outputs JSON AST

### Parser API

```typescript
import { WdlParser } from 'cromwell-workflow-visualizer';

const result = await WdlParser.parseFile('/path/to/workflow.wdl', '/base/dir');
console.log(result.workflows);
console.log(result.tasks);
console.log(result.imports);
```

## Cromwell API

Supported endpoints:

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/workflows/v1/{id}/status` | GET | Get workflow status |
| `/api/workflows/v1/{id}/metadata` | GET | Get full metadata |
| `/api/workflows/v1/query` | GET/POST | Query workflows |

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
```

## Building

```bash
# Build UMD and ESM bundles
npm run build

# Build output:
# - dist/cromwell-visualizer.umd.js
# - dist/cromwell-visualizer.esm.js
```

## Examples

### EmpiricalFullPipeline (Reads2Map)

```bash
# Start dev server with Reads2Map WDL files
npm run dev -- --wdl=/path/to/Reads2Map

# Open browser
open http://localhost:3000?workflow=your-workflow-id
```

## Troubleshooting

### WDL Parsing Errors

```bash
# Ensure miniwdl is installed
pip show miniwdl

# Test parser manually
python scripts/wdl_parser.py /path/to/workflow.wdl
```

### CORS Issues

The development server proxies `/api/*` requests to Cromwell, avoiding CORS.

For production, configure your reverse proxy:

```nginx
location /api/ {
  proxy_pass http://cromwell:8000/api/;
}
```

### Python Module Not Found

If you see `ModuleNotFoundError: No module named 'WDL'`:

```bash
# Install miniwdl
pip install miniwdl

# Or set PYTHONPATH
export PYTHONPATH=/home/user/.local/lib/python3.10/site-packages
```

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Run tests: `npm test`
5. Run lint: `npm run lint`
6. Submit a pull request

## License

MIT

## Acknowledgments

- [miniwdl](https://github.com/chanzuckerberg/miniwdl) - WDL parsing
- [D3.js](https://d3js.org/) - Force-directed graph visualization
- [Cromwell](https://cromwell.readthedocs.io/) - Workflow execution engine