import { Request, Response, NextFunction } from 'express';
import http from 'http';
import https from 'https';

export interface ProxyOptions {
  cromwellUrl: string;
}

export function createProxyMiddleware(options: ProxyOptions) {
  const targetUrl = new URL(options.cromwellUrl);
  const isHttps = targetUrl.protocol === 'https:';
  const httpModule = isHttps ? https : http;

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.path.startsWith('/api/')) {
      return next();
    }

    const apiPath = req.path.substring(4);
    const targetPath = `/api/workflows/v1${apiPath}`;

    const proxyRequestOptions: http.RequestOptions = {
      hostname: targetUrl.hostname,
      port: targetUrl.port || (isHttps ? 443 :80),
      path: targetPath + (req.url.includes('?') ? req.url.substring(req.url.indexOf('?')) : ''),
      method: req.method,
      headers: {
        ...req.headers,
        host: targetUrl.host,
      },
    };

    const headers = proxyRequestOptions.headers as Record<string, unknown>;
    delete headers['content-length'];

    const proxyReq = httpModule.request(proxyRequestOptions, (proxyRes) => {
      res.status(proxyRes.statusCode || 500);
      
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

      Object.keys(proxyRes.headers).forEach(key => {
        if (key.toLowerCase() !== 'access-control-allow-origin' &&
            key.toLowerCase() !== 'access-control-allow-methods' &&
            key.toLowerCase() !== 'access-control-allow-headers') {
          res.setHeader(key, proxyRes.headers[key]!);
        }
      });

      proxyRes.pipe(res);
    });

    proxyReq.on('error', (error: Error) => {
      console.error(`Proxy error: ${error.message}`);
      res.status(502).json({
        error: 'Bad Gateway',
        message: `Failed to connect to Cromwell at ${options.cromwellUrl}`,
        details: error.message,
      });
    });

    if (req.body) {
      const bodyData = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
      proxyReq.write(bodyData);
    }

    proxyReq.end();
  };
}

export function handleCors(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }

  next();
}