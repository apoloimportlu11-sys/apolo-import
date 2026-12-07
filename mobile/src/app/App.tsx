import { RouterProvider } from 'react-router-dom'
import { AuthProvider } from '../hooks/useAuth.tsx'
import { ThemeProvider } from '../theme/ThemeProvider.tsx'
import { GpsProvider } from '../hooks/useGps.tsx'
import { router } from './router.tsx'

export function App() {
  return (
    <ThemeProvider>
      <GpsProvider>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </GpsProvider>
    </ThemeProvider>
  )
}
