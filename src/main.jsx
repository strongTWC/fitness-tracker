import { createRoot } from 'react-dom/client'
import React from 'react'
import App from './App.jsx'
import { captureInviteLink } from './lib/groupInviteLink'
import { ProfileProvider } from './lib/ProfileProvider.jsx'
import './base.css'
import './styles.css'
import './profile-activity.css'
import './combo-copy.css'
import './guide-carousel.css'
import './guide-polish.css'
import './guide-carousel.js'
import './gym-guide-photos.css'
import './guide-detail.css'
import './card-depth.css'
import './fit-polish-preview.css'
import './dark-neon.css'
import './theme-consistency.css'
import './guide-detail.js'

const initialInvite = captureInviteLink()

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ProfileProvider>
      <App initialInvite={initialInvite} />
    </ProfileProvider>
  </React.StrictMode>,
)
