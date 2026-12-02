export type FixtureCustomer = {
  id: string
  tradeName: string
  contact: string
  zone: string
  city: string
  phone: string
  address: string
  lat: number
  lng: number
}

export type FixtureVisit = {
  id: string
  customerId: string
  when: string
  outcome: string
  note: string
}

export type FixtureOrder = {
  id: string
  code: string
  customerId: string
  status: string
  units: number
}

export const fixtureNotice = 'Datos ficticios'

export const fixtureSeller = {
  name: 'Andrea Quispe',
  roleLabel: 'Vendedor de prueba',
  zone: 'Corredor norte de demostración',
}

export const fixtureCustomers: FixtureCustomer[] = [
  {
    id: 'demo-norte',
    tradeName: 'Lubricentro Demo Norte',
    contact: 'Luis Ejemplo',
    zone: 'Norte',
    city: 'Quito',
    phone: '0990000001',
    address: 'Calle Ficticia 120 y Pasaje de Prueba',
    lat: -0.12,
    lng: -78.47,
  },
  {
    id: 'demo-sur',
    tradeName: 'Taller Ficticio El Sur',
    contact: 'Marta Demostración',
    zone: 'Sur',
    city: 'Quito',
    phone: '0990000002',
    address: 'Avenida de Muestra 48',
    lat: -0.28,
    lng: -78.52,
  },
  {
    id: 'demo-este',
    tradeName: 'Casa de Aceite Ejemplo',
    contact: 'Pedro Inventado',
    zone: 'Este',
    city: 'Tumbaco',
    phone: '0990000003',
    address: 'Vía Inventada km 4',
    lat: -0.21,
    lng: -78.4,
  },
]

export const fixtureVisits: FixtureVisit[] = [
  {
    id: 'visita-1',
    customerId: 'demo-norte',
    when: 'Ayer, 09:40',
    outcome: 'Con interés',
    note: 'Pidió volver con la lista de viscosidades. Texto de demostración.',
  },
  {
    id: 'visita-2',
    customerId: 'demo-este',
    when: 'Lunes, 16:10',
    outcome: 'No encontrado',
    note: 'El local de ejemplo estaba cerrado.',
  },
]

export const fixtureOrders: FixtureOrder[] = [
  {
    id: 'pedido-1',
    code: 'PED-DEMO-01',
    customerId: 'demo-norte',
    status: 'Borrador',
    units: 12,
  },
  {
    id: 'pedido-2',
    code: 'PED-DEMO-02',
    customerId: 'demo-sur',
    status: 'Confirmado',
    units: 4,
  },
]

export const fixtureStops = [
  { customerId: 'demo-norte', slot: '09:30', label: 'Primera parada de ejemplo' },
  { customerId: 'demo-este', slot: '11:15', label: 'Segunda parada de ejemplo' },
]

export function findFixtureCustomer(id: string | undefined) {
  if (!id) return undefined
  return fixtureCustomers.find((customer) => customer.id === id)
}
