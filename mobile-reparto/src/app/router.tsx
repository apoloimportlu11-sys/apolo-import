import { createBrowserRouter } from 'react-router-dom'
import { AppShell } from '../components/layout/AppShell.tsx'
import { RequireAuth } from '../components/layout/RequireAuth.tsx'
import { LoginPage } from '../features/auth/LoginPage.tsx'
import { DeliveryPage } from '../features/delivery/DeliveryPage.tsx'
import { DeliveryStopPage } from '../features/delivery/DeliveryStopPage.tsx'
import { MapPage } from '../features/map/MapPage.tsx'
import { NavigatePage } from '../features/map/NavigatePage.tsx'
import { ProfilePage } from '../features/profile/ProfilePage.tsx'

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: <RequireAuth />,
    children: [
      {
        path: '/',
        element: <AppShell />,
        children: [
          { index: true, element: <DeliveryPage /> },
          { path: 'parada/:stopId', element: <DeliveryStopPage /> },
          { path: 'mapa', element: <MapPage /> },
          { path: 'mapa/navegar', element: <NavigatePage /> },
          { path: 'perfil', element: <ProfilePage /> },
        ],
      },
    ],
  },
])
