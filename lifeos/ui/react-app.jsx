import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.jsx';
import { normalizeRoute } from './app/navigation.mjs';

const initialRoute = normalizeRoute(location.hash);
if (location.hash && location.hash !== '#page' && location.hash !== '#' + initialRoute) {
  history.replaceState(null, '', '#' + initialRoute);
}
createRoot(document.getElementById('page')).render(<App />);
