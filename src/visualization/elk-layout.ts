// ELK-based compound left-to-right layout

import ELK from 'elkjs/lib/elk.bundled.js';
import { ILayout } from './layout';
import { RenderGraph } from '../types/graph';
import { D3Node, D3Edge } from '../types/visualization';

const TASK_RADIUS = 20;
const CONTAINER_PADDING = 40;
const NODE_GAP = 20;
const LAYER_GAP = 60;

export class ELKLayout implements ILayout {
  private nodes: D3Node[] = [];
  private edges: D3Edge[] = [];
  private tickCallback: (() => void) | null = null;
  // elkjs constructor returns an ELK instance; typed as any to avoid strict import issues
  private elk: any = new (ELK as any)();

  async initialize(
    graph: RenderGraph,
    _params?: Record<string, unknown>,
    _existingPositions?: Map<string, { x: number; y: number }>
  ): Promise<void> {
    // Deep-copy nodes so we don't mutate the original RenderGraph
    this.nodes = graph.nodes.map(n => ({ ...n } as D3Node));

    const nodeMap = new Map<string, D3Node>();
    for (const n of this.nodes) nodeMap.set(n.id, n);

    // Build ELK node objects indexed by id
    const elkNodeMap = new Map<string, any>();
    for (const n of this.nodes) {
      const isContainer = n.type !== 'task';
      elkNodeMap.set(n.id, {
        id: n.id,
        // Containers: let ELK compute size from children; tasks: fixed bounding box
        ...(isContainer ? {} : { width: TASK_RADIUS * 2, height: TASK_RADIUS * 2 }),
        children: [],
        edges: [],
      });
    }

    // Nest children inside parent containers
    const rootElkNodes: any[] = [];
    for (const n of this.nodes) {
      const elkNode = elkNodeMap.get(n.id)!;
      if (n.parent && elkNodeMap.has(n.parent)) {
        elkNodeMap.get(n.parent)!.children.push(elkNode);
      } else if (!n.parent) {
        rootElkNodes.push(elkNode);
      }
    }

    // Only dependency edges drive LR rank ordering; parent-child is expressed via nesting
    const depEdges = graph.edges
      .filter(e => e.type === 'dependency')
      .map(e => ({
        id: `dep_${e.source}_${e.target}`,
        sources: [typeof e.source === 'string' ? e.source : (e.source as any).id],
        targets: [typeof e.target === 'string' ? e.target : (e.target as any).id],
      }));

    const elkGraph = {
      id: 'root',
      layoutOptions: {
        'elk.algorithm': 'layered',
        'elk.direction': 'RIGHT',
        'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
        'elk.layered.spacing.nodeNodeBetweenLayers': String(LAYER_GAP),
        'elk.spacing.nodeNode': String(NODE_GAP),
        'elk.padding': `[top=${CONTAINER_PADDING},left=${CONTAINER_PADDING},bottom=${CONTAINER_PADDING},right=${CONTAINER_PADDING}]`,
      },
      children: rootElkNodes,
      edges: depEdges,
    };

    try {
      const result = await this.elk.layout(elkGraph);
      // ELK coordinates are relative to parent container — accumulate offsets
      this.applyElkPositions(result, nodeMap, 0, 0);
    } catch (err) {
      console.warn('[ELKLayout] layout failed, using grid fallback:', err);
      this.applyGridFallback();
    }

    // Build D3 edge array with resolved node references (dependency edges only)
    this.edges = graph.edges
      .filter(e => e.type === 'dependency')
      .map(e => {
        const srcId = typeof e.source === 'string' ? e.source : (e.source as any).id;
        const tgtId = typeof e.target === 'string' ? e.target : (e.target as any).id;
        return {
          source: nodeMap.get(srcId) ?? srcId,
          target: nodeMap.get(tgtId) ?? tgtId,
        } as D3Edge;
      });

    this.tickCallback?.();
  }

  private applyElkPositions(
    elkNode: any,
    nodeMap: Map<string, D3Node>,
    parentAbsX: number,
    parentAbsY: number
  ): void {
    const absX = parentAbsX + (elkNode.x ?? 0);
    const absY = parentAbsY + (elkNode.y ?? 0);

    const node = nodeMap.get(elkNode.id);
    if (node) {
      const w = elkNode.width ?? TASK_RADIUS * 2;
      const h = elkNode.height ?? TASK_RADIUS * 2;
      // Store center coordinates (consistent with ForceLayout convention)
      node.x = absX + w / 2;
      node.y = absY + h / 2;
      // Set width/height only on containers so NodeRenderer can draw them as bounding boxes
      if (node.type !== 'task') {
        node.width = w;
        node.height = h;
      }
    }

    for (const child of (elkNode.children ?? [])) {
      this.applyElkPositions(child, nodeMap, absX, absY);
    }
  }

  private applyGridFallback(): void {
    const cols = Math.ceil(Math.sqrt(this.nodes.length));
    this.nodes.forEach((n, i) => {
      n.x = (i % cols) * 150 + 75;
      n.y = Math.floor(i / cols) * 100 + 50;
    });
  }

  onTick(callback: () => void): void {
    this.tickCallback = callback;
  }

  getNodes(): D3Node[] {
    return this.nodes;
  }

  getEdges(): D3Edge[] {
    return this.edges;
  }

  getNodePositions(): Map<string, { x: number; y: number }> {
    const m = new Map<string, { x: number; y: number }>();
    for (const n of this.nodes) {
      if (n.x !== undefined && n.y !== undefined) {
        m.set(n.id, { x: n.x, y: n.y });
      }
    }
    return m;
  }

  stop(): void {
    // No-op: ELK layout is one-shot, not a running simulation
  }

  createDragBehavior(): null {
    // Static layout — drag not supported
    return null;
  }
}
