import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './skin.css'
import { SkinApp } from './App'
import { installGlobalButtonHaptics } from '@/lib/haptics'

installGlobalButtonHaptics()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SkinApp />
  </StrictMode>
)
