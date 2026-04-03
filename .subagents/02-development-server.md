# Subagent Task: Implement Development Server

## Overview
Implement an Express.js development server that serves the visualizer and proxies API requests to Cromwell. This enables local development with CORS workarounds.

## Target Files
Create the following files:
- `src/server/dev-server.ts` - Main Express server
- `src/server/proxy.ts` - Cromwell API proxy middleware
- `src/server/wdl-server.ts` - WDL file serving
- `src/server/index.ts` - Barrel export
- `static/index.html` - Basic HTML entry point
- `static/styles.css` - Basic styles

## Context
This server enables developers to run the visualizer locally while connecting to a Cromwell instance. It handles:
1. Serving static HTML/JS/CSS files
2. Proxying `/api/*` requests to Cromwell (avoiding CORS issues)
3. Serving WDL files from a user-specified directory

## Requirements

### Server Options Interface

```typescript
export interface ServerOptions {
  port?: number;           // default: 3000
  cromwellUrl?: string;    // default: 'http://localhost:8000'
  wdlDir?: string;         // directory containing WDL files
  staticDir?: string;      // default: './static'
}

export interface Server {
  app: Express.Application;
  close: () => void;
  url: string;             // e.g., 'http://localhost:3000'
}
```

### Dev Server (`dev-server.ts`)

```typescript
import express from 'express';
import { ServerOptions, Server } from './types';

export function startServer(options?: ServerOptions): Promise<Server>;
```

**Implementation:**
1. Create Express app
2. Enable CORS for all routes
3. Serve static files from `staticDir`
4. Mount API proxy at `/api/*`
5. Mount WDL server at `/wdl/*`
6. Add health check endpoint at `/health`
7. Start listening on specified port

### API Proxy (`proxy.ts`)

```typescript
import { Request, Response, NextFunction } from 'express';

export function createProxyMiddleware(cromwellUrl: string): 
  (req: Request, res: Response, next: NextFunction) => void;
```

**Implementation:**
1. Intercept requests to `/api/*`
2. Forward to Cromwell server at `cromwellUrl`
3. Handle streaming responses
4. Forward response headers and body
5. Set appropriate CORS headers

**Example:**
```typescript
// Request to /api/workflows/v1/123/status
// Proxies to http://localhost:8000/api/workflows/v1/123/status
```

### WDL Server (`wdl-server.ts`)

```typescript
import { Request, Response } from 'express';

export function createWdlMiddleware(wdlDir: string): 
  (req: Request, res: Response) => void;
```

**Implementation:**
1. Serve files from `wdlDir` directory
2. Handle path traversal attacks (security)
3. Support directory listing with `?list` query param
4. Return 404 for non-.wdl files
5. Set `Content-Type: text/plain` or `application/wdl`

**Example:**
```typescript
// Request to /wdl/pipelines/Main.wdl
// Serves file from /path/to/wdlDir/pipelines/Main.wdl
```

### HTML Entry Point (`static/index.html`)

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Cromwell Workflow Visualizer</title>
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <div id="app">
    <div id="controls">
      <!-- Filter controls, polling controls -->
    </div>
    <div id="graph-container">
      <!-- D3.js graph will be rendered here -->
    </div>
    <div id="node-details">
      <!-- Node details panel -->
    </div>
  </div>
  
  <!-- Main bundle -->
  <script src="/cromwell-visualizer.umd.js"></script>
  <script>
    // Initialize visualizer
    const viz = CromwellWorkflowVisualizer.visualize({
      container: document.getElementById('graph-container'),
      cromwellUrl: '/api',  // Use proxy
      workflowId: new URLSearchParams(window.location.search).get('workflow')
    });
  </script>
</body>
</html>
```

### Basic Styles (`static/styles.css`)

```css
* {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, sans-serif;
  background: #f5f5f5;
}

#app {
  display: flex;
  flex-direction: column;
  height: 100vh;
}

#controls {
  padding: 16px;
  background: white;
  border-bottom: 1px solid #ddd;
}

#graph-container {
  flex: 1;
  position: relative;
  overflow: hidden;
}

#node-details {
  position: absolute;
  right: 16px;
  top: 80px;
  width: 300px;
  background: white;
  border-radius: 4px;
  box-shadow: 0 2px 8px rgba(0,0,0,0.15);
  padding: 16px;
  max-height: 80vh;
  overflow-y: auto;
}
```

## Express Server Setup

```typescript
import express from 'express';
import cors from 'cors';
import { createProxyMiddleware } from './proxy';
import { createWdlMiddleware } from './wdl-server';

export async function startServer(options: ServerOptions = {}): Promise<Server> {
  const {
    port = 3000,
    cromwellUrl = 'http://localhost:8000',
    wdlDir,
    staticDir = './static'
  } = options;
  
  const app = express();
  
  // Enable CORS
  app.use(cors());
  
  // Parse JSON bodies
  app.use(express.json());
  
  // Health check
  app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });
  
  // API proxy
  app.use('/api', createProxyMiddleware(cromwellUrl));
  
  // WDL file server
  if (wdlDir) {
    app.use('/wdl', createWdlMiddleware(wdlDir));
  }
  
  // Static files
  app.use(express.static(staticDir));
  
  // Start server
  return new Promise((resolve) => {
    const server = app.listen(port, () => {
      console.log(`Server running at http://localhost:${port}`);
      console.log(`Proxying /api/* to ${cromwellUrl}`);
      if (wdlDir) {
        console.log(`Serving WDL files from ${wdlDir} at /wdl/*`);
      }
      resolve({
        app,
        close: () => server.close(),
        url: `http://localhost:${port}`
      });
    });
  });
}
```

## Security Considerations

1. **Path Traversal Prevention:** Validate paths in WDL server
   ```typescript
   const safePath = path.normalize(req.path).replace(/^(\.\.(\/|$))+/, '');
   ```

2. **CORS:** Use `cors` middleware with appropriate options
   ```typescript
   app.use(cors({ origin: '*' })); // Or restrict to specific origins
   ```

3. **Rate Limiting:** (Optional) Add rate limiting for production use

## Error Handling

```typescript
// Global error handler
app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
  console.error('Server error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// 404 handler
app.use((req: Request, res: Response) => {
  res.status(404).json({ error: 'Not found' });
});
```

## NPM Scripts

Add to `package.json`:
```json
{
  "scripts": {
    "dev": "ts-node src/server/dev-server.ts",
    "dev:proxy": "CROMWELL_URL=http://localhost:8000 npm run dev",
    "serve": "node dist/server/dev-server.js"
  }
}
```

## Environment Variables

```bash
CROMWELL_URL=http://localhost:8000
WDL_DIR=/path/to/wdl/files
PORT=3000
```

## Example Usage

```typescript
import { startServer } from './server';

async function main() {
  const server = await startServer({
    port: 3000,
    cromwellUrl: process.env.CROMWELL_URL || 'http://localhost:8000',
    wdlDir: process.env.WDL_DIR || './examples/wdl'
  });
  
  console.log(`Server running at ${server.url}`);
}

main().catch(console.error);
```

## Testing Notes

Tests should verify:
1. Server starts on specified port
2. Static files are served correctly
3. API requests are proxied properly
4. WDL files are served with correct security
5. CORS headers are set
6. Health check returns expected response

## Dependencies

Add to `package.json`:
```json
{
  "dependencies": {
    "express": "^4.18.2",
    "cors": "^2.8.5"
  },
  "devDependencies": {
    "@types/express": "^4.17.21",
    "@types/cors": "^2.8.17"
  }
}
```

## Deliverables
1. All TypeScript files implemented
2. No TypeScript errors
3. Server starts successfully
4. API proxy works correctly
5. Static files served
6. WDL files served (if directory specified)