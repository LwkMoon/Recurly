import { Route, Routes } from 'react-router-dom'
import { Shell } from './components/Shell'
import { Logo } from './components/Logo'
import { DrawerProvider } from './components/SubscriptionForm'
import { LinkButton, StateBlock } from './components/ui'
import { useMe } from './lib/queries'
import Login from './pages/Login'
import Overview from './pages/Overview'
import Subscriptions from './pages/Subscriptions'
import Detail from './pages/Detail'
import Calendar from './pages/Calendar'
import Checkpoint from './pages/Checkpoint'
import Decisions from './pages/Decisions'
import Simulate from './pages/Simulate'
import DependencyMap from './pages/DependencyMap'
import Review from './pages/Review'
import Passports from './pages/Passports'
import Settings from './pages/Settings'

export default function App() {
  const me = useMe()

  if (me.isLoading) {
    return (
      <div className="boot">
        <Logo size={34} />
      </div>
    )
  }
  if (!me.data) return <Login />

  return (
    <DrawerProvider>
    <Shell email={me.data.email}>
      <Routes>
        <Route path="/" element={<Overview />} />
        <Route path="/subscriptions" element={<Subscriptions />} />
        <Route path="/subscriptions/:id" element={<Detail />} />
        <Route path="/subscriptions/:id/checkpoint" element={<Checkpoint />} />
        <Route path="/subscriptions/:id/simulate" element={<Simulate />} />
        <Route path="/calendar" element={<Calendar />} />
        <Route path="/decisions" element={<Decisions />} />
        <Route path="/dependencies" element={<DependencyMap />} />
        <Route path="/review" element={<Review />} />
        <Route path="/passports" element={<Passports />} />
        <Route path="/settings" element={<Settings />} />
        <Route
          path="*"
          element={
            <StateBlock kind="map" title="Nothing at this address" action={<LinkButton to="/" variant="primary">Go to overview</LinkButton>}>
              The page may have moved, or the subscription may have been deleted.
            </StateBlock>
          }
        />
      </Routes>
    </Shell>
    </DrawerProvider>
  )
}
