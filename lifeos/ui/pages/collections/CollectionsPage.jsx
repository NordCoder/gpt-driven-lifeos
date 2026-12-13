import React from 'react';
import { DirectoryList } from '../../widgets/record-views/DirectoryList.jsx';

export function CollectionsPage({ collections, onOpen, onAdd }) {
  return <DirectoryList kind="Collection" items={collections} onOpen={onOpen} onAdd={onAdd} />;
}
