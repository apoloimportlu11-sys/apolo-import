import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App.tsx'
import { initPhotoRestore } from './services/photos.ts'
import './styles/global.css'

// Si Android cierra la app mientras está abierta la cámara, recupera la foto al volver.
initPhotoRestore()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
