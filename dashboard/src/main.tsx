import React from 'react'
import { createRoot } from 'react-dom/client'
import 'galmuri/dist/galmuri.css'
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import App from './App'

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
