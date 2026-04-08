// Edge Renderer - Render D3 edges for graph visualization

import * as d3 from 'd3';
import { D3Node, D3Edge } from '../types/visualization';

export class EdgeRenderer {
  private container: d3.Selection<SVGGElement, unknown, null, undefined>;
  private edgeType: 'straight' | 'curved' | 'step';
  
  constructor(
    container: SVGGElement,
    edgeType: 'straight' | 'curved' | 'step' = 'curved'
  ) {
    this.container = d3.select(container);
    this.edgeType = edgeType;
  }
  
  /**
   * Render all edges
   */
  render(edges: D3Edge[]): void {
    // Remove existing edges
    this.container.selectAll('.graph-edge').remove();
    
    // Create edge groups
    const edgeGroups = this.container
      .selectAll<SVGPathElement, D3Edge>('.graph-edge')
      .data(edges, d => `${(d.source as D3Node).id}-${(d.target as D3Node).id}`)
      .enter()
      .append('g')
      .attr('class', 'graph-edge');
    
    // Render each edge
    edgeGroups.append('path')
      .attr('class', 'edge-path')
      .attr('d', d => this.generatePath(d))
      .attr('fill', 'none')
      .attr('stroke', this.getEdgeColor)
      .attr('stroke-width', 1.5)
      .attr('stroke-opacity', 0.6)
      .attr('marker-end', 'url(#arrowhead)');
  }
  
  /**
   * Update edge positions
   */
  updatePositions(edges: D3Edge[]): void {
    this.container
      .selectAll<SVGPathElement, D3Edge>('.edge-path')
      .data(edges, d => `${(d.source as D3Node).id}-${(d.target as D3Node).id}`)
      .attr('d', d => this.generatePath(d));
  }
  
  /**
   * Effective connection radius for a node.
   * Container nodes (workflow/subworkflow) use half their shorter dimension;
   * task nodes use their radius directly.
   */
  private effectiveRadius(node: D3Node): number {
    if (node.width !== undefined && node.height !== undefined) {
      return Math.min(node.width, node.height) / 2;
    }
    return node.radius ?? 20;
  }

  /**
   * Generate path string based on edge type
   */
  private generatePath(edge: D3Edge): string {
    const source = edge.source as D3Node;
    const target = edge.target as D3Node;

    const x1 = source.x ?? 0;
    const y1 = source.y ?? 0;
    const x2 = target.x ?? 0;
    const y2 = target.y ?? 0;
    const r1 = this.effectiveRadius(source);
    const r2 = this.effectiveRadius(target);

    switch (this.edgeType) {
      case 'curved':
        return this.generateCurvedPath(x1, y1, x2, y2, r1, r2);
      case 'step':
        return this.generateStepPath(x1, y1, x2, y2, r1, r2);
      case 'straight':
      default:
        return this.generateStraightPath(x1, y1, x2, y2, r1, r2);
    }
  }
  
  /**
   * Generate straight path with node offset
   */
  private generateStraightPath(
    x1: number, y1: number,
    x2: number, y2: number,
    r1: number = 20, r2: number = 20
  ): string {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const startX = x1 + Math.cos(angle) * (r1 + 5);
    const startY = y1 + Math.sin(angle) * (r1 + 5);
    const endX = x2 - Math.cos(angle) * (r2 + 5);
    const endY = y2 - Math.sin(angle) * (r2 + 5);
    
    return `M ${startX},${startY} L ${endX},${endY}`;
  }
  
  /**
   * Generate curved path
   */
  private generateCurvedPath(
    x1: number, y1: number,
    x2: number, y2: number,
    r1: number = 20, r2: number = 20
  ): string {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const startX = x1 + Math.cos(angle) * (r1 + 5);
    const startY = y1 + Math.sin(angle) * (r1 + 5);
    const endX = x2 - Math.cos(angle) * (r2 + 5);
    const endY = y2 - Math.sin(angle) * (r2 + 5);
    
    // Calculate control points for curved path
    const midX = (startX + endX) / 2;
    const midY = (startY + endY) / 2;
    const dx = endX - startX;
    const dy = endY - startY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    
    // Curve factor based on distance
    const curveFactor = Math.min(0.3, 0.1 + dist * 0.0005);
    const cx1 = midX - dy * curveFactor;
    const cy1 = midY + dx * curveFactor;
    
    return `M ${startX},${startY} Q ${cx1},${cy1} ${endX},${endY}`;
  }
  
  /**
   * Generate step path (orthogonal)
   */
  private generateStepPath(
    x1: number, y1: number,
    x2: number, y2: number,
    r1: number = 20, r2: number = 20
  ): string {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const startX = x1 + Math.cos(angle) * (r1 + 5);
    const startY = y1 + Math.sin(angle) * (r1 + 5);
    const endX = x2 - Math.cos(angle) * (r2 + 5);
    const endY = y2 - Math.sin(angle) * (r2 + 5);
    
    // Step path: horizontal then vertical
    const midX = (startX + endX) / 2;
    
    return `M ${startX},${startY} H ${midX} V ${endY} H ${endX}`;
  }
  
  /**
   * Get edge color based on target state
   */
  private getEdgeColor(edge: D3Edge): string {
    const target = edge.target as D3Node;
    
    switch (target.state) {
      case 'Failed':
      case 'PartialFailure':
        return '#e74c3c';
      case 'Running':
        return '#3498db';
      case 'Done':
        return '#27ae60';
      default:
        return '#95a5a6';
    }
  }
  
  /**
   * Highlight edges connected to a node
   */
  highlightConnected(nodeId: string): void {
    this.container
      .selectAll<SVGPathElement, D3Edge>('.graph-edge')
      .filter(d => {
        const source = d.source as D3Node;
        const target = d.target as D3Node;
        return source.id === nodeId || target.id === nodeId;
      })
      .classed('highlighted', true)
      .attr('stroke-width', 2.5)
      .attr('stroke-opacity', 1);
  }
  
  /**
   * Unhighlight all edges
   */
  unhighlightAll(): void {
    this.container
      .selectAll<SVGPathElement, D3Edge>('.graph-edge')
      .classed('highlighted', false)
      .attr('stroke-width', 1.5)
      .attr('stroke-opacity', 0.6);
  }
  
  /**
   * Create arrowhead marker
   */
  static createArrowMarker(defs: d3.Selection<SVGDefsElement, unknown, null, undefined>): void {
    defs.append('marker')
      .attr('id', 'arrowhead')
      .attr('viewBox', '-10 -5 10 10')
      .attr('refX', 0)
      .attr('refY', 0)
      .attr('markerWidth', 6)
      .attr('markerHeight', 6)
      .attr('orient', 'auto')
      .append('path')
      .attr('d', 'M -10,-5 L 0,0 L -10,5 Z')
      .attr('fill', '#95a5a6');
  }
  
  /**
   * Set edge type
   */
  setEdgeType(type: 'straight' | 'curved' | 'step'): void {
    this.edgeType = type;
  }
}