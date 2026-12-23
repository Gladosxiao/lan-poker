import PlayerPage from './pages/PlayerPage'
import HostPage from './pages/HostPage'
import ProjectorPage from './pages/ProjectorPage'
import './App.css'
import './effects.css'
import './audio.css'

export default function App() {
  if (window.location.pathname.startsWith('/host')) return <HostPage />
  if (window.location.pathname.startsWith('/projector')) return <ProjectorPage />
  return <PlayerPage />
}
