import React, { Children } from 'react';
import { createPortal } from 'react-dom';

const mobileFirst = ['schedule', 'priority', 'labels', 'date'];
const desktopFirst = ['project', 'schedule', 'date', 'priority', 'duration'];

// Render in reading order so Tab and assistive technology follow the visible controls.
export function TaskToolbar({ mobile, desktop, host, children }) {
  if (!mobile && !desktop) return <div className="quick-add-toolbar">{children}</div>;

  const order = mobile ? mobileFirst : desktopFirst;
  const items = Children.toArray(children);
  const primary = order.map((id) => items.find((item) => item.props.id === id));
  const other = items.filter((item) => !order.includes(item.props.id));

  if (mobile) {
    // The mobile scroll strip lives in the submit row. Option panels stay in the sheet.
    return (
      host &&
      createPortal(
        <div className="quick-add-toolbar">
          {primary}
          {other}
        </div>,
        host,
      )
    );
  }
  return (
    <div className="quick-add-toolbar">
      <div className="quick-add-group">{primary}</div>
      <div className="quick-add-group">{other}</div>
    </div>
  );
}
