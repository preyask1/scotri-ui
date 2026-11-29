// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { PlatformMapRoute } from './PlatformMapRoute'
import { isPlatformMapPath } from './platformMapPath'
import { AuthRoot } from './auth/AuthRoot'
import { loadRuntimeConfig } from './auth/config'
import { applyBrand } from './brand'
import { ThemeProvider } from './theme/ThemeContext'
import { installRichCopy } from './clipboard'
import { ErrorBoundary } from './components/ErrorBoundary'

// Selecting text in a reply and copying it keeps tables and formatting in Outlook, Word and Excel.
installRichCopy()

// The name and logo come from /config.json: they are set before the first render, so no component shows another name first.
void loadRuntimeConfig().then((config) => {
  applyBrand(config)
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      {/* anything a view's own boundary doesn't catch (the sidebar, a dialog, auth) gets a way out, not a blank page */}
      <ErrorBoundary root>
        <ThemeProvider>
          <AuthRoot mode={config.mode}>
            {isPlatformMapPath(window.location.pathname) ? <PlatformMapRoute /> : <App />}
          </AuthRoot>
        </ThemeProvider>
      </ErrorBoundary>
    </StrictMode>,
  )
})
