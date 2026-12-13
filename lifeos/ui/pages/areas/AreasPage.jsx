import React from 'react';
import { RecordTableView } from '../../widgets/record-views/RecordTableView.jsx';

export function AreasPage({ areas, onOpen, onAdd }) {
  return <RecordTableView kind="Area" records={{ Area: areas }} onOpen={onOpen} onAdd={onAdd} />;
}
