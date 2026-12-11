import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './theme.css'
import './index.css'
import "@chatscope/chat-ui-kit-styles/dist/default/styles.min.css";
import "katex/dist/katex.min.css";
import "mathlive/fonts.css";
import "mathlive/static.css";
// After the chatscope styles: overrides their scroller rules on touch screens.
import { installNativeTouchScroll } from "./utils/nativeTouchScroll";
import React from 'react'
import AppRouter from './router/Router.tsx';
import AppProviders from './i18n/AppProviders.tsx';
import PwaInstallPrompt from './components/PwaInstallPrompt';

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch((error) => {
      console.error("Service worker registration failed:", error);
    });
  });
}

installNativeTouchScroll();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProviders>
      <PwaInstallPrompt />
      <AppRouter />
    </AppProviders>
  </StrictMode>,
)
