# Cromwell Workflow Visualizer - Implementation Plan

## Project Overview

Interactive JavaScript/TypeScript library to visualize Cromwell workflow execution state with:
- Recursive WDL parsing to build call graph hierarchy
- Real-time Cromwell API polling for live execution state
- D3.js force-directed graph visualization
- State-based filtering (Running, Failed, Done, etc.)
- Collapsible scatter groups with progress bars
- 3D CSS transforms for failed tasks
- Failure state propagation up the call stack

---

## Technical Requirements

### Architecture
- **Repository**: Standalone npm package (`cromwell-workflow-visualizer`)
- **Language**: TypeScript (ES2020+)
- **Visualization**: D3.js v7 with force-directed graph
- **Styling**: CSS transforms for 3D effects
- **Server**: Express dev server with CORS proxy
- **Testing**: Jest with MSW for API mocking

### Key Dependencies
```json
{
  "dependencies": {
    "d3": "^7.8.5"
  },
  "devDependencies": {
    "typescript": "^5.3.0",
    "rollup": "^4.9.0",
    "express": "^4.18.2",
    "cors": "^2.8.5",
    "jest": "^29.7.0",
    "@types/d3": "^7.4.3"
  }
}
```

---

## File Structure

```
cromwell-workflow-visualizer/
├── package.json
├── tsconfig.json
├── rollup.config.js
├── src/
│   ├── index.ts                        # Public API export
│   ├── parser/
│   │   ├── wdl-scanner.ts              # WDL tokenizer
│   │   ├── wdl-parser.ts               # Parser → AST
│   │   ├── wdl-ast.ts                  # AST type definitions
│   │   ├── import-resolver.ts          # Resolve import statements
│   │   └── call-graph-builder.ts       # AST → CallGraph
│   ├── api/
│   │   ├── cromwell-client.ts          # HTTP client for Cromwell
│   │   ├── poll-manager.ts             # Auto-polling logic
│   │   └── metadata-parser.ts          # Parse Cromwell metadata
│   ├── core/
│   │   ├── graph-merger.ts             # Merge WDL + Cromwell state
│   │   ├── scatter-expander.ts         # Handle scatter groups
│   │   └── state-propagation.ts        # Propagate failures up stack
│   ├── visualization/
│   │   ├── force-layout.ts             # D3 force simulation
│   │   ├── node-renderer.ts            # SVG node rendering
│   │   ├── edge-renderer.ts            # SVG edge rendering
│   │   ├── state-styler.ts             # Map state → visual properties
│   │   ├── 3d-effects.ts               # CSS transform animations
│   │   ├── scatter-group.ts            # Progress bar rendering
│   │   └── zoom-handler.ts             # D3 zoom integration
│   ├── ui/
│   │   ├── controls-panel.ts           # Filter/refresh controls
│   │   ├── node-tooltip.ts             # Hover tooltip
│   │   ├── side-panel.ts               # Node details panel
│   │   └── legend.ts                   # State color legend
│   ├── server/
│   │   ├── dev-server.ts               # Express server
│   │   ├── wdl-server.ts               # Serve WDL files
│   │   └── proxy.ts                    # CORS proxy for Cromwell
│   └── types/
│       ├── wdl.ts                      # WDL types
│       ├── cromwell.ts                 # Cromwell API types
│       ├── graph.ts                    # Internal graph types
│       └── visualization.ts            # D3-related types
├── static/
│   ├── index.html                      # Dev server template
│   └── styles.css                      # Base styles
├── examples/
│   └── empirical-pipeline.html         # Reads2Map example
├── test/
│   ├── parser/
│   │   └── wdl-parser.test.ts
│   ├── api/
│   │   └── cromwell-client.test.ts
│   ├── core/
│   │   └── graph-merger.test.ts
│   └── fixtures/
│       └── sample-workflow.wdl
├── dist/
│   ├── cromwell-visualizer.umd.js
│   └── cromwell-visualizer.esm.js
└── README.md
```

---

## Implementation Phases

### Phase 1: WDL Parser (3-4 days)
**Files**: `wdl-scanner.ts`, `wdl-parser.ts`, `wdl-ast.ts`

**Tasks**:
1. Implement WDL tokenizer (keywords, identifiers, strings, brackets)
2. Build recursive descent parser for workflow/task declarations
3. Handle nested structures: `workflow`, `task`, `call`, `scatter`, `if`
4. Generate AST with import statements
5. Extract call hierarchy with parent-child relationships

**Output**:
```typescript
interface WdlAst {
  workflows: WorkflowDecl[];
  tasks: TaskDecl[];
  imports: ImportStmt[];
}

interface WorkflowDecl {
  name: string;
  calls: CallStmt[];
  scatter: ScatterStmt[];
  conditionals: IfStmt[];
}
```

---

### Phase 2: Import Resolution (2 days)
**Files**: `import-resolver.ts`, `call-graph-builder.ts`

**Tasks**:
1. Resolve `import` statements via HTTP or file://
2. Fetch imported WDL files recursively
3. Build import dependency graph
4. Merge imported workflows into unified call graph
5. Handle circular import detection

**Output**:
```typescript
interface CallGraph {
  nodes: CallNode[];
  imports: Map<string, string>;
}

interface CallNode {
  id: string;                  // Fully qualified name
  name: string;
  type: 'task' | 'subworkflow';
  parent: string | null;
  children: string[];
  scatter?: boolean;
  condition?: string;
  source: ImportSource;        // Which WDL file defined this
}
```

---

### Phase 3: Cromwell API Client (1-2 days)
**Files**: `cromwell-client.ts`, `poll-manager.ts`, `metadata-parser.ts`

**Tasks**:
1. Implement HTTP client with fetch
2. Add query parameters: `expandSubWorkflows=true`
3. Parse metadata response into typed structures
4. Implement auto-polling with configurable interval
5. Add pause/resume/reconnect logic

**API Endpoints**:
```
GET /api/workflows/v1/{id}/status
GET /api/workflows/v1/{id}/metadata?expandSubWorkflows=true
```

**Output**:
```typescript
interface CromwellMetadata {
  id: string;
  status: WorkflowState;
  calls: Record<string, CallAttempt[]>;
  start: string;
  end?: string;
  failures?: Failure[];
}

type WorkflowState = 
  | 'Submitted'
  | 'Running'
  | 'Succeeded'
  | 'Failed'
  | 'Aborted'
  | 'On Hold';
```

---

### Phase 4: Graph Merger (2-3 days)
**Files**: `graph-merger.ts`, `scatter-expander.ts`, `state-propagation.ts`

**Tasks**:
1. Match WDL call nodes to Cromwell calls by name
2. Expand scattered tasks into individual shards
3. Calculate aggregate state for scatter groups
4. Propagate failure states up the call stack
5. Handle conditional execution branches

**Algorithms**:

**Scatter Expansion**:
```typescript
interface ScatterProgress {
  total: number;
  done: number;
  running: number;
  failed: number;
  queued: number;
}

function expandScatter(node: CallNode, attempts: CallAttempt[]): ScatterGroup {
  const shards = attempts.map((attempt, i) => ({
    id: `${node.id}.${i}`,
    shardIndex: attempt.shardIndex,
    state: attempt.executionStatus
  }));
  
  const progress = {
    total: shards.length,
    done: shards.filter(s => s.state === 'Done').length,
    running: shards.filter(s => s.state === 'Running').length,
    failed: shards.filter(s => s.state === 'Failed').length,
    queued: shards.filter(s => s.state === 'QueuedInCromwell').length
  };
  
  return { shards, progress, collapsed: true };
}
```

**State Propagation**:
```typescript
function propagateStates(nodes: GraphNode[]): void {
  const sorted = topologicalSort(nodes).reverse();  // Bottom-up
  
  for (const node of sorted) {
    if (node.type === 'task') continue;
    
    const children = node.children.map(id => nodes.find(n => n.id === id));
    const states = children.map(c => c.state);
    
    if (states.includes('Failed')) {
      node.state = 'PartialFailure';
      node.failureCount = children.filter(c => c.state === 'Failed').length;
      node.failedChildren = children.filter(c => c.state === 'Failed').map(c => c.id);
    } else if (states.every(s => s === 'Done')) {
      node.state = 'Done';
    } else if (states.includes('Running')) {
      node.state = 'Running';
    }
  }
}
```

---

### Phase 5: D3.js Visualization (3-4 days)
**Files**: `force-layout.ts`, `node-renderer.ts`, `edge-renderer.ts`

**Tasks**:
1. Create SVG container with zoom/pan support
2. Implement force-directed simulation
3. Render nodes as SVG groups (rectangles for tasks, rounded for workflows)
4. Draw edges as curved paths between parent-child nodes
5. Add hierarchical layout constraints

**Force Configuration**:
```typescript
const simulation = d3.forceSimulation(nodes)
  .force("link", d3.forceLink(edges)
    .id(d => d.id)
    .distance(d => d.depth * 50))
  .force("charge", d3.forceManyBody()
    .strength(-300))
  .force("center", d3.forceCenter(width / 2, height / 2))
  .force("collision", d3.forceCollide()
    .radius(d => d.radius + 10));
```

---

### Phase 6: State Styling & 3D Effects (2 days)
**Files**: `state-styler.ts`, `3d-effects.ts`, `scatter-group.ts`

**Tasks**:
1. Map execution states to colors
2. Apply node sizing based on type/depth
3. Implement CSS3 transforms for 3D depth
4. Add failure effects (pulse, glow, scale)
5. Render progress bars for scatter groups

**State Styling Map**:
```typescript
const stateStyles: Record<ExecutionState, StyleConfig> = {
  'Running': {
    color: '#3498db',
    scale: 1.0,
    depth: 0,
    pulse: true
  },
  'Done': {
    color: '#27ae60',
    scale: 1.0,
    depth: 0
  },
  'Failed': {
    color: '#e74c3c',
    scale: 1.5,
    depth: 50,                              // translateZ value
    glow: 'rgba(231, 76, 60, 0.6)'
  },
  'RetryableFailure': {
    color: '#f39c12',
    scale: 1.2,
    depth: 25
  },
  'QueuedInCromwell': {
    color: '#95a5a6',
    scale: 1.0,
    depth: 0
  },
  'PartialFailure': {
    color: '#e67e22',
    scale: 1.3,
    depth: 30,
    outline: true
  }
};
```

**3D Transform Implementation**:
```css
.graph-node {
  transform-style: preserve-3d;
  transition: transform 0.3s ease;
}

.graph-node.failed {
  transform: scale(1.5) translateZ(50px);
  filter: drop-shadow(0 0 20px rgba(231, 76, 60, 0.6));
  z-index: 100;
}

.graph-node.partial-failure {
  transform: scale(1.3) translateZ(30px);
  filter: drop-shadow(0 0 15px rgba(230, 126, 34, 0.5));
  z-index: 50;
}
```

**Scatter Progress Bar**:
```typescript
function renderScatterProgress(group: ScatterGroup): SVGGElement {
  const g = createSVGElement('g');
  const progress = group.progress;
  const totalWidth = 130;
  const barHeight = 8;
  
  // Background
  g.append('rect')
    .attr('width', totalWidth)
    .attr('height', barHeight)
    .attr('fill', '#95a5a6');
  
  // Done (green)
  const doneWidth = (progress.done / progress.total) * totalWidth;
  g.append('rect')
    .attr('width', doneWidth)
    .attr('fill', '#27ae60');
  
  // Running (blue)
  const runningWidth = (progress.running / progress.total) * totalWidth;
  g.append('rect')
    .attr('x', doneWidth)
    .attr('width', runningWidth)
    .attr('fill', '#3498db');
  
  // Failed (red)
  const failedWidth = (progress.failed / progress.total) * totalWidth;
  g.append('rect')
    .attr('x', doneWidth + runningWidth)
    .attr('width', failedWidth)
    .attr('fill', '#e74c3c');
  
  return g;
}
```

---

### Phase 7: UI Controls (1-2 days)
**Files**: `controls-panel.ts`, `node-tooltip.ts`, `side-panel.ts`, `legend.ts`

**Tasks**:
1. Create filter dropdown (All / Running / Failed / Done)
2. Add auto-polling controls (interval slider, pause/resume)
3. Implement node hover tooltips (task name, state, duration)
4. Build side panel for selected node details
5. Add state color legend

**UI Components**:
```typescript
interface ControlsPanel {
  onFilterChange: (states: ExecutionState[]) => void;
  onPollIntervalChange: (ms: number) => void;
  onPauseResume: () => void;
}

interface NodeTooltip {
  show(node: GraphNode, x: number, y: number): void;
  hide(): void;
}

interface SidePanel {
  display(node: GraphNode): void;
  clear(): void;
}
```

---

### Phase 8: Development Server (1 day)
**Files**: `dev-server.ts`, `wdl-server.ts`, `proxy.ts`

**Tasks**:
1. Create Express server on port 3000
2. Serve WDL files from `/wdl/**` endpoint
3. Proxy Cromwell API requests to avoid CORS
4. Add webpack hot reload for development
5. Create example HTML page

**Express Configuration**:
```typescript
import express from 'express';
import cors from 'cors';

const app = express();

// Serve WDL files
app.use('/wdl', express.static('./examples/wdl'));

// Proxy Cromwell API
app.use('/api', createProxyMiddleware({
  target: process.env.CROMWELL_URL || 'http://localhost:8000',
  changeOrigin: true
}));

// Serve static files
app.use(express.static('./static'));

app.listen(3000, () => {
  console.log('Dev server running on http://localhost:3000');
});
```

---

### Phase 9: Testing (2-3 days)
**Files**: `test/**/*.test.ts`

**Tasks**:
1. Test WDL parser with valid/invalid syntax
2. Test import resolution with circular dependencies
3. Test graph merger with mock Cromwell metadata
4. Test scatter expansion logic
5. Test state propagation algorithm
6. Add visual regression tests (optional)

---

### Phase 10: Documentation (1 day)
**Files**: `README.md`, `examples/`

**Tasks**:
1. Write comprehensive README with API docs
2. Create usage examples
3. Add JSDoc comments to all public APIs
4. Document configuration options
5. Add troubleshooting guide

---

## Public API

### Main Entry Point
```typescript
import { visualize } from 'cromwell-workflow-visualizer';

const viz = visualize({
  container: document.getElementById('graph'),
  cromwellUrl: 'http://localhost:8000',
  workflowId: '550e8400-e29b-41d4-a716-446655440000',
  
  // WDL source
  wdlFile: '/wdl/EmpiricalFullPipeline.wdl',
  wdlBaseUrl: 'http://localhost:3000/wdl',  // Optional: for remote WDL
  
  // Display options
  showUnexecuted: false,
  collapsedScatter: true,
  
  // Polling
  pollInterval: 5000,        // milliseconds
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
  onStateChange: (state) => console.log('State updated'),
  onError: (error) => console.error('Error:', error)
});
```

### Control Methods
```typescript
// Polling control
viz.pausePolling();
viz.resumePolling();
viz.setPollInterval(10000);

// Filtering
viz.filterByState(['Running', 'Failed']);
viz.clearFilters();

// Navigation
viz.focusNode('GatkGenotyping');
viz.resetZoom();

// Scatter control
viz.expandScatter('GenerateBarcodes');
viz.collapseScatter('GenerateBarcodes');
viz.expandAllScatters();
viz.collapseAllScatters();

// Lifecycle
viz.destroy();  // Clean up DOM and event listeners
```

---

## NPM Scripts

```json
{
  "scripts": {
    "build": "rollup -c",
    "dev": "ts-node src/server/dev-server.ts --port 3000 --wdl-dir ./examples/wdl",
    "dev:proxy": "ts-node src/server/dev-server.ts --port 3000 --cromwell-url http://localhost:8000",
    "test": "jest",
    "test:watch": "jest --watch",
    "typecheck": "tsc --noEmit",
    "lint": "eslint src --ext .ts"
  }
}
```

---

## Estimated Timeline

| Phase | Duration | Dependencies |
|-------|----------|--------------|
| 1. WDL Parser | 3-4 days | None |
| 2. Import Resolution | 2 days | Phase 1 |
| 3. Cromwell Client | 1-2 days | None |
| 4. Graph Merger | 2-3 days | Phases 1-3 |
| 5. D3 Visualization | 3-4 days | Phase 4 |
| 6. State Styling | 2 days | Phase 5 |
| 7. UI Controls | 1-2 days | Phase 6 |
| 8. Dev Server | 1 day | None (parallel) |
| 9. Testing | 2-3 days | Phases 1-7 |
| 10. Documentation | 1 day | Phases 1-9 |

**Total Human Estimate: 14-19 days**

**Total AI Estimate: 4-8 hours** (continuous implementation)

---

## Risk Mitigation

1. **WDL Parser Complexity**: Use existing WDL parsing libraries if available, otherwise implement lexer + recursive descent parser
2. **Cromwell API Changes**: Version API endpoints and add response validation
3. **Large Workflow Performance**: Implement virtual scrolling and lazy rendering for nodes
4. **CORS Issues**: Development server includes proxy to avoid cross-origin requests
5. **3D Transform Browser Support**: Feature detection with fallback to 2D rendering

---

## Success Criteria

1. Parse EmpiricalFullPipeline.wdl recursively with all imports
2. Display live execution state from Cromwell API
3. Filter nodes by Running/Failed states
4. Expand/collapse scatter groups with progress bars
5. Show 3D depth effect for failed tasks
6. Propagate failure states up the call graph
7. Auto-poll with pause/resume controls
8. Serve WDL files via dev server
9. Pass all unit tests
10. Document public API with examples