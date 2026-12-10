import { KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core';
import { usesNativeActionMenu } from '../../shared/ui/NativeActionMenu.jsx';

export const TOUCH_DRAG_DELAY = 300;
export const TOUCH_DRAG_TOLERANCE = 8;

export function usesTouchTaskDrag() {
  return (
    usesNativeActionMenu() ||
    (typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches))
  );
}

export function useTaskDragSensors(distance = 5) {
  return useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: TOUCH_DRAG_DELAY, tolerance: TOUCH_DRAG_TOLERANCE },
    }),
    useSensor(KeyboardSensor),
  );
}

export { touchTaskDragProps } from './task-drag-surface.mjs';
