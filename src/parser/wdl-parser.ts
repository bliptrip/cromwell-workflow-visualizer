// WDL Parser Wrapper - Calls Python miniwdl parser

import { exec } from 'child_process';
import { promisify } from 'util';
import * as path from 'path';

// Python executable with miniwdl installed
const PYTHON_PATH = 'python3';
const PYTHONPATH = '/home/maule2/.local/lib/python3.10/site-packages';

export interface ParseResult {
  file: string;
  base_dir: string;
  version: string;
  imports: Array<{
    uri: string;
    namespace: string;
    pos?: string;
  }>;
  workflows: Array<{
    name: string;
    calls: Array<{
      name: string;
      task: string;
      alias: string;
      inputs: Record<string, string>;
      after: string[];
      dependencies?: string[];
      scatter_index?: string | null;
      scatter_expr?: string;
      conditional?: string | null;
      condition_expr?: string;
    }>;
    inputs: Array<{
      name: string;
      type: string;
      optional: boolean;
      default?: string | null;
    }>;
    outputs: Array<{
      name: string;
      type: string;
      expression?: string | null;
    }>;
    scatter: any[];
    conditionals: any[];
  }>;
  tasks: Array<{
    name: string;
    inputs: any[];
    outputs: any[];
    runtime: Record<string, string>;
  }>;
  resolved_imports?: any[];
  error?: string;
  traceback?: string;
}

export class WdlParser {
  /**
   * Parse a WDL file and extract call graph structure
   * 
   * @param wdlPath Path to WDL file
   * @param baseDir Optional base directory for resolving imports (defaults to WDL file parent)
   * @returns Parsed WDL document structure
   */
  static async parseFile(wdlPath: string, baseDir?: string): Promise<ParseResult> {
    const execAsync = promisify(exec);
    const PARSER_SCRIPT = path.join(__dirname, '../../scripts/wdl_parser.py');
    const absolutePath = path.resolve(wdlPath);
    const absoluteBaseDir = baseDir ? path.resolve(baseDir) : path.dirname(absolutePath);
    
    const args = [PARSER_SCRIPT, absolutePath];
    if (baseDir) {
      args.push(absoluteBaseDir);
    }
    
    const env = {
      ...process.env,
      PYTHONPATH: PYTHONPATH,
    };
    
    try {
      const { stdout, stderr } = await execAsync(
        `${PYTHON_PATH} ${args.map(a => `"${a}"`).join(' ')}`,
        { env, maxBuffer: 50 * 1024 * 1024 } // 50MB buffer for large WDL files
      );
      
      if (stderr && stderr.includes('Error')) {
        console.error('Parser stderr:', stderr);
      }
      
      const result: ParseResult = JSON.parse(stdout);
      
      if (result.error) {
        throw new Error(`WDL parsing error: ${result.error}\n${result.traceback || ''}`);
      }
      
      return result;
    } catch (error: any) {
      if (error.message?.includes('JSON')) {
        throw new Error(`Failed to parse WDL parser output: ${error.message}`);
      }
      throw error;
    }
  }
  
  /**
   * Parse WDL file synchronously (for cases where async is not possible)
   * Note: This will block the event loop
   */
  static parseFileSync(wdlPath: string, baseDir?: string): ParseResult {
    const PARSER_SCRIPT = path.join(__dirname, '../../scripts/wdl_parser.py');
    const absolutePath = path.resolve(wdlPath);
    const absoluteBaseDir = baseDir ? path.resolve(baseDir) : path.dirname(absolutePath);
    
    const { execSync } = require('child_process');
    
    const args = [PARSER_SCRIPT, absolutePath];
    if (baseDir) {
      args.push(absoluteBaseDir);
    }
    
    const env = {
      ...process.env,
      PYTHONPATH: PYTHONPATH,
    };
    
    try {
      const stdout = execSync(
        `${PYTHON_PATH} ${args.map((a: string) => `"${a}"`).join(' ')}`,
        { env, encoding: 'utf-8', maxBuffer: 50 * 1024 * 1024 }
      );
      
      const result: ParseResult = JSON.parse(stdout);
      
      if (result.error) {
        throw new Error(`WDL parsing error: ${result.error}\n${result.traceback || ''}`);
      }
      
      return result;
    } catch (error: any) {
      if (error.message?.includes('JSON')) {
        throw new Error(`Failed to parse WDL parser output: ${error.message}`);
      }
      throw error;
    }
  }
  
  /**
   * Parse WDL content from string (creates temp file, parses, then deletes)
   * Useful for parsing WDL from HTTP sources
   */
  static async parseString(wdlContent: string, baseDir?: string): Promise<ParseResult> {
    const fs = require('fs').promises;
    const os = require('os');
    
    const tempFile = path.join(os.tmpdir(), `wdl_temp_${Date.now()}.wdl`);
    
    try {
      await fs.writeFile(tempFile, wdlContent, 'utf-8');
      const result = await this.parseFile(tempFile, baseDir);
      return result;
    } finally {
      await fs.unlink(tempFile).catch(() => {}); // Ignore errors if file doesn't exist
    }
  }
}