import { RouterProvider } from 'react-router-dom'
import { AuthProvider } from '../hooks/useAuth.tsx'
import { BreakProvider } from '../hooks/useBreak.tsx'
import { ThemeProvider } from '../theme/ThemeProvider.tsx'
import { GpsProvider } from '../hooks/useGps.tsx'
import { TrackingProvider } from '../hooks/useTracking.tsx'
import { router } from './router.tsx'

export function App() {
  return (
    <ThemeProvider>
      <GpsProvider>
        <AuthProvider>
          <BreakProvider>
            <TrackingProvider>
              <RouterProvider router={router} />
            </TrackingProvider>
          </BreakProvider>
        </AuthProvider>
      </GpsProvider>
    </ThemeProvider>
  )
}
