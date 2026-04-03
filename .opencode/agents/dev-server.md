---
description: Implement Express development server for workflow visualizer
mode: subagent
model: ollama/glm-4.7-flash
temperature: 0.1
permission:
  write: allow
  edit: allow
  bash: ask
  webfetch: deny
---

# Task: Implement Development Server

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

### WDL Server (`wdl-server.ts`)

```typescript
import { Request, Response } from 'express';

export function createWdlMiddleware(wdlDir: string): 
  (req: Request, res: Response) => void;
```

**Implementation:**
1. Serve files from `wdlDir` directory
2. Handle path traversal attacks (security)
3. Return 404 for non-.wdl files
4. Set `Content-Type: text/plain` or `application/wdl`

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
    <div id="controls"></div>
    <div id="graph-container"></div>
    <div id="node-details"></div>
  </div>
  <script src="/cromwell-visualizer.umd.js"></script>
</body>
</html>
```

### Basic Styles (`static/styles.css`)

```css
* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  background: #f5f5f5;
}
#app { display: flex; flex-direction: column; height: 100vh; }
#graph-container { flex: 1; position: relative; overflow: hidden; }
#node-details {
  position: absolute;
  right: 16px;
  top: 80px;
  width: 300px;
  background: white;
  border-radius: 4px;
  box-shadow: 0 2px 8px rgba(0,0,0,0.15);
  padding: 16px;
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
  
  app.use(cors());
  app.use(express.json());
  
  app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });
  
  app.use('/api', createProxyMiddleware(cromwellUrl));
  
  if (wdlDir) {
    app.use('/wdl', createWdlMiddleware(wdlDir));
  }
  
  app.use(express.static(staticDir));
  
  return new Promise((resolve) => {
    const server = app.listen(port, () => {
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
2. **CORS:** Use `cors` middleware with appropriate options
3. **Rate Limiting:** (Optional) Add rate limiting for production use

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