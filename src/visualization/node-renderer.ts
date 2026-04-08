// Node Renderer - Render D3 nodes for graph visualization

import * as d3 from 'd3';
import { GraphNode } from '../types/graph';
import { D3Node, StyleConfig, StateStyleMap } from '../types/visualization';

export class NodeRenderer {
  private container: d3.Selection<SVGGElement, unknown, null, undefined>;
  private stateStyles: StateStyleMap;
  private onNodeClick?: (node: GraphNode) => void;
  private onNodeHover?: (node: GraphNode | null) => void;
  
  constructor(
    container: SVGGElement,
    stateStyles?: Partial<StateStyleMap>
  ) {
    this.container = d3.select(container);
    
    // Default state styles
    this.stateStyles = {
      'Running': { color: '#3498db', scale: 1.0, depth: 0, pulse: true },
      'Done': { color: '#27ae60', scale: 1.0, depth: 0 },
      'Failed': { color: '#e74c3c', scale: 1.5, depth: 50, glow: 'rgba(231, 76, 60, 0.6)' },
      'RetryableFailure': { color: '#f39c12', scale: 1.2, depth: 25 },
      'PartialFailure': { color: '#e67e22', scale: 1.3, depth: 30, outline: true },
      'QueuedInCromwell': { color: '#95a5a6', scale: 1.0, depth: 0 },
      'NotStarted': { color: '#bdc3c7', scale: 1.0, depth: 0 },
      'Starting': { color: '#3498db', scale: 1.0, depth: 0 },
      'Unknown': { color: '#7f8c8d', scale: 1.0, depth: 0, dashArray: '5,5' },
      ...stateStyles
    };
  }
  
  /**
   * Render all nodes
   */
  render(nodes: D3Node[], dragBehavior?: any): void {
    // Remove existing nodes
    this.container.selectAll('.graph-node').remove();

    // Sort: containers (lower depth) first so they paint behind leaf nodes
    const sortedNodes = [...nodes].sort((a, b) => {
      if (a.depth !== b.depth) return a.depth - b.depth;
      return (a.type === 'task' ? 1 : 0) - (b.type === 'task' ? 1 : 0);
    });

    // Create node groups - use any to avoid D3 type complexity
    const nodeGroups: any = this.container
      .selectAll('.graph-node')
      .data(sortedNodes, (d: any) => d.id)
      .enter()
      .append('g')
      .attr('class', 'graph-node')
      .attr('transform', (d: D3Node) => `translate(${d.x ?? 0},${d.y ?? 0})`)
      .style('transform-style', 'preserve-3d')
      .style('transition', 'transform 0.3s ease');
    
    // Add drag behavior if provided
    if (dragBehavior) {
      nodeGroups.call(dragBehavior);
    }
    
    // Render each node type
    nodeGroups.each((d: D3Node, i: number, elements: any) => {
      this.renderNode(d3.select(elements[i]), d);
    });
    
    // Add click handlers
    nodeGroups.on('click', (_: any, d: D3Node) => {
      if (this.onNodeClick) {
        this.onNodeClick(d);
      }
    });
    
    // Add hover handlers
    nodeGroups
      .on('mouseenter', (_: any, d: D3Node) => {
        if (this.onNodeHover) {
          this.onNodeHover(d);
        }
        this.highlightNode(d.id);
      })
      .on('mouseleave', (_: any, d: D3Node) => {
        if (this.onNodeHover) {
          this.onNodeHover(null);
        }
        this.unhighlightNode(d.id);
      });

    // Raise task nodes to top of DOM so their hit areas always take priority
    // over the container background rects that would otherwise intercept events.
    this.container
      .selectAll<SVGGElement, D3Node>('.graph-node')
      .filter((d: D3Node) => d.type === 'task')
      .raise();
  }
  
  /**
   * Render a single node
   */
  private renderNode(container: any, node: D3Node): void {
    const style = this.stateStyles[node.state] || this.stateStyles['Unknown'];
    
    // Apply styles based on node type
    switch (node.type) {
      case 'workflow':
        this.renderWorkflowNode(container, node, style);
        break;
      case 'subworkflow':
        this.renderSubworkflowNode(container, node, style);
        break;
      case 'task':
        this.renderTaskNode(container, node, style);
        break;
      default:
        this.renderTaskNode(container, node, style);
    }
  }
  
  /**
   * Render workflow node (larger, rounded rectangle).
   * When node.width/height are set by ELKLayout the node renders as a translucent
   * container box; otherwise it renders as a solid fixed-size box (ForceLayout).
   */
  private renderWorkflowNode(
    container: any,
    node: D3Node,
    style: StyleConfig
  ): void {
    const isContainer = node.width !== undefined;
    const width = node.width ?? 160;
    const height = node.height ?? 60;

    container.append('rect')
      .attr('class', 'node-background')
      .attr('width', width)
      .attr('height', height)
      .attr('x', -width / 2)
      .attr('y', -height / 2)
      .attr('rx', 8)
      .attr('ry', 8)
      .attr('fill', style.color)
      .attr('fill-opacity', isContainer ? 0.08 : 1.0)
      .attr('stroke', isContainer ? style.color : this.getStrokeColor(style))
      .attr('stroke-width', isContainer ? 2 : this.getStrokeWidth(style))
      .attr('stroke-dasharray', isContainer ? '6,3' : null)
      .style('filter', isContainer ? 'none' : this.getFilter(style))
      // Container interior must not steal pointer events from child task nodes;
      // the label text above still receives events for container hover/click.
      .style('pointer-events', isContainer ? 'none' : null)
      .append('title').text(`${node.name}\n${node.id}\nState: ${node.state}`);

    container.append('text')
      .attr('class', 'node-label')
      .attr('text-anchor', 'middle')
      .attr('y', isContainer ? -height / 2 + 14 : 0)
      .attr('dy', isContainer ? 0 : '0.35em')
      .text(node.name)
      .style('font-weight', 'bold')
      .style('font-size', isContainer ? '11px' : '14px')
      .style('fill', isContainer ? style.color : 'white');

    this.renderStateBadge(container, node, style);
    this.apply3DStyle(container, style);
  }
  
  /**
   * Render subworkflow node (rounded rectangle).
   * When node.width/height are set by ELKLayout renders as a translucent container.
   */
  private renderSubworkflowNode(
    container: any,
    node: D3Node,
    style: StyleConfig
  ): void {
    const isContainer = node.width !== undefined;
    const width = node.width ?? 140;
    const height = node.height ?? 50;

    container.append('rect')
      .attr('class', 'node-background')
      .attr('width', width)
      .attr('height', height)
      .attr('x', -width / 2)
      .attr('y', -height / 2)
      .attr('rx', 6)
      .attr('ry', 6)
      .attr('fill', style.color)
      .attr('fill-opacity', isContainer ? 0.08 : 1.0)
      .attr('stroke', isContainer ? style.color : this.getStrokeColor(style))
      .attr('stroke-width', isContainer ? 2 : this.getStrokeWidth(style))
      .attr('stroke-dasharray', isContainer ? '6,3' : null)
      .style('filter', isContainer ? 'none' : this.getFilter(style))
      .style('pointer-events', isContainer ? 'none' : null)
      .append('title').text(`${node.name}\n${node.id}\nState: ${node.state}`);

    container.append('text')
      .attr('class', 'node-label')
      .attr('text-anchor', 'middle')
      .attr('y', isContainer ? -height / 2 + 14 : 0)
      .attr('dy', isContainer ? 0 : '0.35em')
      .text(node.name)
      .style('font-size', isContainer ? '11px' : '12px')
      .style('fill', isContainer ? style.color : 'white');

    this.renderStateBadge(container, node, style);
    if (node.scatter) {
      this.renderScatterProgress(container, node, style, isContainer ? height / 2 - 20 : height / 2 + 8);
    }
    this.apply3DStyle(container, style);
  }
  
  /**
   * Render task node (circle)
   */
  private renderTaskNode(
    container: any,
    node: D3Node,
    style: StyleConfig
  ): void {
    const radius = node.radius ?? 20;
    
    container.append('circle')
      .attr('class', 'node-background')
      .attr('r', radius)
      .attr('fill', style.color)
      .attr('stroke', this.getStrokeColor(style))
      .attr('stroke-width', this.getStrokeWidth(style))
      .attr('stroke-dasharray', style.dashArray ?? null)
      .style('filter', this.getFilter(style))
      .append('title').text(`${node.name}\n${node.id}\nState: ${node.state}`);

    container.append('text')
      .attr('class', 'node-label')
      .attr('text-anchor', 'middle')
      .attr('dy', '0.35em')
      .text(this.truncateLabel(node.name, radius))
      .style('font-size', `${Math.max(8, radius / 2)}px`)
      .style('fill', 'white');
    
    this.renderStateBadge(container, node, style, radius);
    this.apply3DStyle(container, style);
    
    // Render scatter progress if applicable
    if (node.scatter) {
      this.renderScatterProgress(container, node, style);
    }
  }
  
  /**
   * Render scatter progress bar
   */
  private renderScatterProgress(
    container: any,
    node: D3Node,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _style: StyleConfig,
    yOffset?: number
  ): void {
    if (!node.scatter || !node.scatter.progress) return;

    const progress = node.scatter.progress;
    const barWidth = 40;
    const barHeight = 6;
    const barY = yOffset ?? (node.radius ?? 20) + 8;
    
    const progressGroup = container.append('g')
      .attr('class', 'scatter-progress')
      .attr('transform', `translate(${-barWidth / 2}, ${barY})`);
    
    // Background bar
    progressGroup.append('rect')
      .attr('width', barWidth)
      .attr('height', barHeight)
      .attr('fill', '#95a5a6');
    
    // Done (green)
    const doneWidth = (progress.done / progress.total) * barWidth;
    progressGroup.append('rect')
      .attr('width', doneWidth)
      .attr('height', barHeight)
      .attr('fill', '#27ae60');
    
    // Running (blue)
    const runningWidth = (progress.running / progress.total) * barWidth;
    progressGroup.append('rect')
      .attr('x', doneWidth)
      .attr('width', runningWidth)
      .attr('height', barHeight)
      .attr('fill', '#3498db');
    
    // Failed (red)
    const failedWidth = (progress.failed / progress.total) * barWidth;
    progressGroup.append('rect')
      .attr('x', doneWidth + runningWidth)
      .attr('width', failedWidth)
      .attr('height', barHeight)
      .attr('fill', '#e74c3c');
    
    // Text
    container.append('text')
      .attr('class', 'scatter-progress-text')
      .attr('text-anchor', 'middle')
      .attr('y', barY + barHeight + 10)
      .style('font-size', '8px')
      .style('fill', '#555')
      .text(`${progress.done}/${progress.total}`);
  }
  
  /**
   * Render state badge
   */
  private renderStateBadge(
    container: any,
    node: D3Node,
    style: StyleConfig,
    radius?: number
  ): void {
    // Only show badge for non-Done states
    if (node.state === 'Done') return;
    
    const badgeRadius = 8;
    const badgeX = (radius ?? 25) + 5;
    const badgeY = -(radius ?? 25) - 5;
    
    // Badge circle
    container.append('circle')
      .attr('class', 'state-badge')
      .attr('cx', badgeX)
      .attr('cy', badgeY)
      .attr('r', badgeRadius)
      .attr('fill', style.color)
      .attr('stroke', 'white')
      .attr('stroke-width', 2);
    
    // Badge icon/letter
    const badgeIcon = this.getStateBadgeIcon(node.state);
    container.append('text')
      .attr('class', 'state-badge-icon')
      .attr('x', badgeX)
      .attr('y', badgeY + 3)
      .attr('text-anchor', 'middle')
      .style('font-size', '10px')
      .style('font-weight', 'bold')
      .style('fill', 'white')
      .text(badgeIcon);
  }
  
  /**
   * Get icon for state badge
   */
  private getStateBadgeIcon(state: string): string {
    switch (state) {
      case 'Running': return '▶';
      case 'Failed': return '!';
      case 'RetryableFailure': return '⟳';
      case 'PartialFailure': return '⚠';
      case 'QueuedInCromwell': return '⏳';
      default: return '?';
    }
  }
  
  /**
   * Apply 3D CSS transforms
   */
  private apply3DStyle(
    container: any,
    style: StyleConfig
  ): void {
    const scale = style.scale ?? 1.0;
    const depth = style.depth ?? 0;
    
    if (scale !== 1.0 || depth > 0) {
      container
        .style('transform', `scale(${scale})`)
        .style('transform-origin', 'center')
        .style('z-index', Math.floor(depth));
      
      if (style.glow) {
        container.style('filter', `drop-shadow(0 0 ${depth / 2}px ${style.glow})`);
      }
    }
    
    if (style.pulse) {
      container.classed('pulse', true);
    }
    
    if (style.dashArray) {
      container.select('.node-background')
        .attr('stroke-dasharray', style.dashArray);
    }
    
    if (style.outline && !style.glow) {
      container.select('.node-background')
        .style('filter', 'drop-shadow(0 0 5px rgba(0,0,0,0.3))');
    }
  }
  
  /**
   * Get stroke color based on style
   */
  private getStrokeColor(style: StyleConfig): string {
    if (style.outline) return '#fff';
    return '#333';
  }
  
  /**
   * Get stroke width based on style
   */
  private getStrokeWidth(style: StyleConfig): number {
    if (style.outline) return 3;
    if (style.depth && style.depth > 0) return 2;
    return 1.5;
  }
  
  /**
   * Get CSS filter based on style
   */
  private getFilter(style: StyleConfig): string {
    if (style.glow) {
      return `drop-shadow(0 0 ${(style.depth ?? 0) / 2}px ${style.glow})`;
    }
    if (style.pulse) {
      return 'drop-shadow(0 2px 4px rgba(0,0,0,0.2))';
    }
    return 'none';
  }
  
  /**
   * Truncate label to fit inside a circle of the given radius.
   * Rough estimate: ~6px per character at font-size 10px.
   */
  private truncateLabel(label: string, radius: number): string {
    const maxChars = Math.max(3, Math.floor((radius * 2) / 6));
    if (label.length <= maxChars) return label;
    return label.substring(0, maxChars - 1) + '…';
  }
  
  /**
   * Highlight a node
   */
  highlightNode(nodeId: string): void {
    this.container
      .selectAll<SVGGElement, D3Node>('.graph-node')
      .filter((d: D3Node) => d.id === nodeId)
      .classed('highlighted', true)
      .raise();
  }
  
  /**
   * Unhighlight a node
   */
  unhighlightNode(nodeId: string): void {
    this.container
      .selectAll<SVGGElement, D3Node>('.graph-node')
      .filter((d: D3Node) => d.id === nodeId)
      .classed('highlighted', false);
  }
  
  /**
   * Update node positions
   */
  updatePositions(nodes: D3Node[]): void {
    this.container
      .selectAll<SVGGElement, D3Node>('.graph-node')
      .data(nodes, d => d.id)
      .attr('transform', d => `translate(${d.x ?? 0},${d.y ?? 0})`);
  }
  
  /**
   * Set click handler
   */
  onClick(handler: (node: GraphNode) => void): void {
    this.onNodeClick = handler;
  }
  
  /**
   * Set hover handler
   */
  onHover(handler: (node: GraphNode | null) => void): void {
    this.onNodeHover = handler;
  }
}