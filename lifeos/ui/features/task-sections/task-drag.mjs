import { usesNativeActionMenu } from '../../shared/ui/NativeActionMenu.jsx';
export {
  useDragSensors as useTaskDragSensors,
  TOUCH_DRAG_DELAY,
  TOUCH_DRAG_TOLERANCE,
} from '../../shared/ui/useDragSensors.mjs';
export function usesTouchTaskDrag() {
  return (
    usesNativeActionMenu() ||
    (typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches))
  );
}

export { touchTaskDragProps } from './task-drag-surface.mjs';
