import type { ToolDefinition } from './types.js';
import { ToolTagTool } from '../pages/tools/ToolTagTool.js';
import { PortOccupancyTool } from '../pages/tools/PortOccupancyTool.js';
import { GlobeIcon, RadarIcon } from '../components/tools/ToolIcons.js';

/**
 * Tool registry. Add new small tools here: create the tool component,
 * register its metadata + icon, and add its i18n strings to en.json / zh.json.
 */
export const toolRegistry: ToolDefinition[] = [
  {
    id: 'tooltag',
    titleKey: 'tools.tooltag.title',
    descriptionKey: 'tools.tooltag.description',
    icon: GlobeIcon,
    component: ToolTagTool,
  },
  {
    id: 'port',
    titleKey: 'tools.port.title',
    descriptionKey: 'tools.port.description',
    icon: RadarIcon,
    component: PortOccupancyTool,
  },
];

export function getToolById(id: string | null | undefined): ToolDefinition {
  return toolRegistry.find((tool) => tool.id === id) ?? toolRegistry[0];
}
