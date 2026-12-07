import React, { useEffect, useState } from 'react';
import { localDate } from '../../config.mjs';

export function SidebarDate() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="sidebar-date">
      <span>{now.toLocaleDateString(undefined, { weekday: 'long' })}</span>
      <time dateTime={localDate(now.toISOString())}>
        {now.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}
      </time>
    </div>
  );
}
