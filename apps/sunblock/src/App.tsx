import { MapShell, type LngLat } from '@cartolage/skeleton'

const PHOENIX_CENTER: LngLat = [-112.0740, 33.4484]

function App() {
  return (
    <MapShell center={PHOENIX_CENTER} zoom={10} theme="light" attributions={[]} />
  )
}

export default App
