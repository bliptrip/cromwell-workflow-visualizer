import { Request, Response } from 'express';
import { promises as fs } from 'fs';
import path from 'path';
import { WdlParser } from '../parser/wdl-parser';
import { ParseResult } from '../parser/wdl-parser';

interface ParseCacheEntry {
  result: ParseResult;
  mtimeMs: number;
}

// In-process cache keyed by absolute file path; invalidated when the file changes on disk
const parseCache = new Map<string, ParseCacheEntry>();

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

/**
 * Parse a WDL file server-side (via Python/miniwdl) and return JSON.
 * Endpoint: GET /wdl/parse?file=relative/path.wdl[&baseDir=path]
 */
export function createWdlParseHandler(wdlDir: string) {
  const resolvedWdlDir = path.resolve(wdlDir);

  return async (req: Request, res: Response): Promise<void> => {
    const file = req.query['file'] as string | undefined;
    if (!file) {
      res.status(400).json({ error: 'file query parameter required' });
      return;
    }

    // Strip leading /wdl/ prefix so callers can pass the same path they use for raw WDL fetches
    const relative = file.startsWith('/wdl/') ? file.slice(5) : file;
    const absolutePath = path.resolve(resolvedWdlDir, relative);

    if (!absolutePath.startsWith(resolvedWdlDir)) {
      res.status(403).json({ error: 'Access denied: path traversal attempt detected' });
      return;
    }

    const baseDir = req.query['baseDir'] as string | undefined;

    try {
      const stat = await fs.stat(absolutePath);
      const cached = parseCache.get(absolutePath);
      if (cached && cached.mtimeMs === stat.mtimeMs) {
        console.log(`[wdl/parse] cache hit for ${absolutePath}`);
        res.json(cached.result);
        return;
      }

      console.log(`[wdl/parse] parsing ${absolutePath} (baseDir: ${baseDir ?? resolvedWdlDir})`);
      const result = await WdlParser.parseFile(absolutePath, baseDir ?? resolvedWdlDir);
      parseCache.set(absolutePath, { result, mtimeMs: stat.mtimeMs });
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error(`[wdl/parse] error:`, message);
      res.status(500).json({ error: 'Failed to parse WDL', message });
    }
  };
}