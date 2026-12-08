import { RouterProvider } from 'react-router-dom'
import { AuthProvider } from '../hooks/useAuth.tsx'
import { ThemeProvider } from '../theme/ThemeProvider.tsx'
import { GpsProvider } from '../hooks/useGps.tsx'
import { TrackingProvider } from '../hooks/useTracking.tsx'
import { router } from './router.tsx'

export function App() {
  return (
    <ThemeProvider>
      <GpsProvider>
        <AuthProvider>
          <TrackingProvider>
            <RouterProvider router={router} />
          </TrackingProvider>
        </AuthProvider>
      </GpsProvider>
    </ThemeProvider>
  )
}
