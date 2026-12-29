import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'
import { getBrowserUserId } from './lib/browser-user-id'

if (globalThis.crypto?.randomUUID) getBrowserUserId();
createRoot(document.getElementById("root")!).render(<App />);
