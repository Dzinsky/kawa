import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { initSync } from './sync'
import App from './App'

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
void initSync()

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js')
}
// Poproś przeglądarkę, żeby nie czyściła danych aplikacji
navigator.storage?.persist?.()
