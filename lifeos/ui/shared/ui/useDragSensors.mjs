import { KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core';
export const TOUCH_DRAG_DELAY = 300;
export const TOUCH_DRAG_TOLERANCE = 8;

export function useDragSensors(distance = 5, keyboard = true, longPressSensor = TouchSensor) {
  const keyboardSensor = useSensor(KeyboardSensor);
  return useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance } }),
    useSensor(longPressSensor, {
      activationConstraint: { delay: TOUCH_DRAG_DELAY, tolerance: TOUCH_DRAG_TOLERANCE },
    }),
    keyboard ? keyboardSensor : null,
  );
}
