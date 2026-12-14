import { createBrowserRouter } from 'react-router-dom'
import { AppShell } from '../components/layout/AppShell.tsx'
import { RequireAuth } from '../components/layout/RequireAuth.tsx'
import { LoginPage } from '../features/auth/LoginPage.tsx'
import { CustomerProfilePage } from '../features/customers/CustomerProfilePage.tsx'
import { CustomersPage } from '../features/customers/CustomersPage.tsx'
import { NewCustomerPage } from '../features/customers/NewCustomerPage.tsx'
import { DashboardPage } from '../features/dashboard/DashboardPage.tsx'
import { MapPage } from '../features/map/MapPage.tsx'
import { NavigatePage } from '../features/map/NavigatePage.tsx'
import { OrderFormPage } from '../features/orders/OrderFormPage.tsx'
import { OrdersPage } from '../features/orders/OrdersPage.tsx'
import { ProfilePage } from '../features/profile/ProfilePage.tsx'
import { VisitFormPage } from '../features/visits/VisitFormPage.tsx'
import { VisitsPage } from '../features/visits/VisitsPage.tsx'
import { TrailPage } from '../features/trail/TrailPage.tsx'
import { DeliveryPage } from '../features/delivery/DeliveryPage.tsx'

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: <RequireAuth />,
    children: [
      {
        path: '/',
        element: <AppShell />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'mapa', element: <MapPage /> },
          { path: 'mapa/navegar', element: <NavigatePage /> },
          { path: 'clientes', element: <CustomersPage /> },
          { path: 'clientes/nuevo', element: <NewCustomerPage /> },
          { path: 'clientes/:customerId', element: <CustomerProfilePage /> },
          { path: 'visitas', element: <VisitsPage /> },
          { path: 'visitas/nueva', element: <VisitFormPage /> },
          { path: 'pedidos', element: <OrdersPage /> },
          { path: 'pedidos/nuevo', element: <OrderFormPage /> },
          { path: 'historial', element: <VisitsPage /> },
          { path: 'reparto', element: <DeliveryPage /> },
          { path: 'recorrido', element: <TrailPage /> },
          { path: 'perfil', element: <ProfilePage /> },
        ],
      },
    ],
  },
])
