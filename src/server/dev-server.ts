import express, { Express, Request, Response } from 'express';
import cors from 'cors';
import livereload from 'livereload';
import connectLivereload from 'connect-livereload';
import path from 'path';
import fs from 'fs';
import { createProxyMiddleware } from './proxy';
import { createWdlMiddleware, createWdlParseHandler } from './wdl-server';

export interface ServerOptions {
  port?: number;
  hostname?: string;     // Hostname browsers use to reach this server (default: localhost)
  cromwellUrl?: string;
  wdlDir?: string;
  wdlFile?: string;       // URL path exposed to browser, e.g. /wdl/EmpiricalFullPipeline.wdl
  workflowId?: string;
  staticDir?: string;
}

export interface Server {
  app: Express;
  close: () => void;
  url: string;
}

export async function startServer(options: ServerOptions = {}): Promise<Server> {
  const {
    port = 3000,
    hostname = 'localhost',
    cromwellUrl = 'http://localhost:8000',
    wdlDir,
    wdlFile,
    workflowId,
    staticDir = './static'
  } = options;

  const app = express();

  // Watch dist/ for changes and push reload to connected browsers
  // The livereload server listens on all interfaces so remote browsers can reach it.
  // The injected script src uses the same hostname the browser uses for the dev server.
  const lrServer = livereload.createServer({ delay: 200 });
  lrServer.watch(path.resolve('./dist'));
  app.use(connectLivereload({ src: `http://${hostname}:35729/livereload.js` }));

  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // Expose server-side config to the browser (cromwellUrl, wdlFile, workflowId)
  app.get('/config', (_req: Request, res: Response) => {
    res.json({ cromwellUrl, wdlFile: wdlFile ?? null, workflowId: workflowId ?? null });
  });

  app.use('/api', createProxyMiddleware({ cromwellUrl }));

  if (wdlDir) {
    // /wdl/parse must be registered before the generic /wdl file-server middleware
    app.get('/wdl/parse', createWdlParseHandler(wdlDir));
    app.use('/wdl', createWdlMiddleware(wdlDir));
  }

  const d3Dist = path.resolve('./node_modules/d3/dist');
  if (!fs.existsSync(d3Dist)) {
    console.warn(`Warning: D3 not found at ${d3Dist} — run npm install`);
  }
  app.use('/vendor/d3', express.static(d3Dist));
  app.use(express.static(staticDir));
  app.use(express.static(path.resolve('./dist')));

  return new Promise((resolve) => {
    const server = app.listen(port, () => {
      console.log(`Development server running at http://${hostname}:${port}`);
      console.log(`Proxying API requests to ${cromwellUrl}`);
      if (wdlDir) {
        console.log(`Serving WDL files from ${wdlDir}`);
      }
      if (workflowId) {
        console.log(`Default workflow: ${workflowId}`);
      }
      resolve({
        app,
        close: () => server.close(),
        url: `http://localhost:${port}`
      });
    });
  });
}

if (require.main === module) {
  const args = process.argv.slice(2);

  // CLI args take priority over environment variables
  const portArg     = args.find(arg => arg.startsWith('--port='));
  const hostnameArg = args.find(arg => arg.startsWith('--hostname='));
  const cromwellArg = args.find(arg => arg.startsWith('--cromwell='));
  const wdlArg      = args.find(arg => arg.startsWith('--wdl='));
  const workflowArg = args.find(arg => arg.startsWith('--workflow='));

  const rawWdlPath = wdlArg
    ? wdlArg.split('=')[1]
    : process.env['WDL_PATH'];

  // --wdl / WDL_PATH accepts either a directory or a single .wdl file
  let wdlDir: string | undefined;
  let wdlFile: string | undefined;
  if (rawWdlPath) {
    if (fs.existsSync(rawWdlPath) && fs.statSync(rawWdlPath).isFile()) {
      wdlDir  = path.dirname(rawWdlPath);
      wdlFile = `/wdl/${path.basename(rawWdlPath)}`;
    } else {
      wdlDir = rawWdlPath;
    }
  }

  const options: ServerOptions = {
    port:        portArg     ? parseInt(portArg.split('=')[1], 10)  : parseInt(process.env['PORT'] ?? '3000', 10),
    hostname:    hostnameArg ? hostnameArg.split('=')[1]            : (process.env['DEV_HOSTNAME'] ?? 'localhost'),
    cromwellUrl: cromwellArg ? cromwellArg.split('=')[1]            : (process.env['CROMWELL_URL'] ?? 'http://localhost:8000'),
    workflowId:  workflowArg ? workflowArg.split('=')[1]            : process.env['WORKFLOW_ID'],
    wdlDir,
    wdlFile,
  };

  startServer(options).catch((error) => {
    console.error('Failed to start server:', error);
    process.exit(1);
  });
}
