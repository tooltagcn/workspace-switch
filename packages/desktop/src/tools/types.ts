import type { ComponentType } from 'react';

export interface ToolDefinition {
  id: string;
  titleKey: string;
  descriptionKey: string;
  icon: ComponentType<{ className?: string }>;
  component: ComponentType;
}
