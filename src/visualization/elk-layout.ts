// ELK-based compound left-to-right layout

import ELK from 'elkjs/lib/elk.bundled.js';
import { ILayout } from './layout';
import { RenderGraph } from '../types/graph';
import { D3Node, D3Edge } from '../types/visualization';

/**
 * Find the lowest common ancestor container for two nodes.
 * Returns the LCA node id, or null if the LCA is the virtual ELK root.
 * ELK requires that an edge be owned by the container that is the LCA of its
 * endpoints; placing cross-subworkflow edges on a too-high ancestor (e.g. the
 * virtual root) causes ELK to return NaN dimensions for intermediate containers.
 */
function findLCA(srcId: string, tgtId: string, nodeMap: Map<string, D3Node>): string | null {
  // Collect all ancestors of src (inclusive)
  const srcAncestors = new Set<string>();
  let cur: string | null | undefined = srcId;
  while (cur) {
    srcAncestors.add(cur);
    cur = nodeMap.get(cur)?.parent;
  }
  // Walk tgt's ancestor chain until we hit one that is also an ancestor of src
  cur = nodeMap.get(tgtId)?.parent;
  while (cur) {
    if (srcAncestors.has(cur)) return cur;
    cur = nodeMap.get(cur)?.parent;
  }
  return null; // LCA is the virtual root
}

const TASK_RADIUS = 20;
const CONTAINER_PADDING_TOP = 50;   // extra top room for the container label
const CONTAINER_PADDING_SIDE = 24;
const NODE_GAP = 30;
const LAYER_GAP = 80;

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
        // Each container needs its own layoutOptions so ELK recurses correctly
        ...(isContainer ? {
          layoutOptions: {
            'elk.algorithm': 'layered',
            'elk.direction': 'RIGHT',
            'elk.spacing.nodeNode': String(NODE_GAP),
            'elk.layered.spacing.nodeNodeBetweenLayers': String(LAYER_GAP),
            'elk.padding': `[top=${CONTAINER_PADDING_TOP},left=${CONTAINER_PADDING_SIDE},bottom=${CONTAINER_PADDING_SIDE},right=${CONTAINER_PADDING_SIDE}]`,
          },
        } : {}),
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

    // Place each dependency edge on its LCA container's edges array.
    // ELK requires edges to live on the container that is the LCA of their
    // endpoints; placing cross-subworkflow edges on the virtual root causes ELK
    // to return NaN dimensions for intermediate containers.
    const rootEdges: any[] = [];

    for (const e of graph.edges.filter(e2 => e2.type === 'dependency')) {
      const srcId = typeof e.source === 'string' ? e.source : (e.source as any).id;
      const tgtId = typeof e.target === 'string' ? e.target : (e.target as any).id;
      const elkEdge = {
        id: `dep_${srcId}_${tgtId}`,
        sources: [srcId],
        targets: [tgtId],
      };
      const lca = findLCA(srcId, tgtId, nodeMap);
      if (lca) {
        elkNodeMap.get(lca)?.edges.push(elkEdge);
      } else {
        rootEdges.push(elkEdge);
      }
    }

    const elkGraph = {
      id: 'root',
      layoutOptions: {
        'elk.algorithm': 'layered',
        'elk.direction': 'RIGHT',
        'elk.layered.spacing.nodeNodeBetweenLayers': String(LAYER_GAP),
        'elk.spacing.nodeNode': String(NODE_GAP),
        'elk.padding': `[top=${CONTAINER_PADDING_TOP},left=${CONTAINER_PADDING_SIDE},bottom=${CONTAINER_PADDING_SIDE},right=${CONTAINER_PADDING_SIDE}]`,
      },
      children: rootElkNodes,
      edges: rootEdges,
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
