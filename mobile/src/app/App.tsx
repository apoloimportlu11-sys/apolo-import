import { RouterProvider } from 'react-router-dom'
import { AuthProvider } from '../hooks/useAuth.tsx'
import { ThemeProvider } from '../theme/ThemeProvider.tsx'
import { router } from './router.tsx'

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </ThemeProvider>
  )
}
