import { Request, Response } from 'express';
import { promises as fs } from 'fs';
import path from 'path';

export function createWdlMiddleware(wdlDir: string) {
  const resolvedWdlDir = path.resolve(wdlDir);

  return async (req: Request, res: Response): Promise<void> => {
    const requestPath = req.params[0] || req.path.substring(1);
    
    if (!requestPath) {
      res.status(400).json({ error: 'No file path provided' });
      return;
    }

    const filePath = path.resolve(resolvedWdlDir, requestPath);

    if (!filePath.startsWith(resolvedWdlDir)) {
      res.status(403).json({ error: 'Access denied: path traversal attempt detected' });
      return;
    }

    if (!filePath.endsWith('.wdl')) {
      res.status(400).json({ error: 'Only .wdl files are allowed' });
      return;
    }

    try {
      await fs.access(filePath);
    } catch {
      res.status(404).json({ error: `File not found: ${requestPath}` });
      return;
    }

    try {
      const content = await fs.readFile(filePath, 'utf-8');
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.send(content);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: 'Failed to read file', message });
    }
  };
}