import PlayerPage from './pages/PlayerPage'
import HostPage from './pages/HostPage'
import './App.css'

export default function App() {
  return window.location.pathname.startsWith('/host') ? <HostPage /> : <PlayerPage />
}
