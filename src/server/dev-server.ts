import express, { Express, Request, Response } from 'express';
import cors from 'cors';
import { createProxyMiddleware } from './proxy';
import { createWdlMiddleware } from './wdl-server';

export interface ServerOptions {
  port?: number;
  cromwellUrl?: string;
  wdlDir?: string;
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
    cromwellUrl = 'http://localhost:8000',
    wdlDir,
    staticDir = './static'
  } = options;

  const app = express();

  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.use('/api', createProxyMiddleware({ cromwellUrl }));

  if (wdlDir) {
    app.use('/wdl', createWdlMiddleware(wdlDir));
  }

  app.use(express.static(staticDir));

  return new Promise((resolve) => {
    const server = app.listen(port, () => {
      console.log(`Development server running at http://localhost:${port}`);
      console.log(`Proxying API requests to ${cromwellUrl}`);
      if (wdlDir) {
        console.log(`Serving WDL files from ${wdlDir}`);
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
  const portArg = args.find(arg => arg.startsWith('--port='));
  const cromwellArg = args.find(arg => arg.startsWith('--cromwell='));
  const wdlArg = args.find(arg => arg.startsWith('--wdl='));

  const options: ServerOptions = {
    port: portArg ? parseInt(portArg.split('=')[1], 10) : 3000,
    cromwellUrl: cromwellArg ? cromwellArg.split('=')[1] : 'http://localhost:8000',
    wdlDir: wdlArg ? wdlArg.split('=')[1] : undefined,
  };

  startServer(options).catch((error) => {
    console.error('Failed to start server:', error);
    process.exit(1);
  });
}