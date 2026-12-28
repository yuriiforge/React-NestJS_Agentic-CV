import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { ApiError } from './api/client'
import { AccessGate } from './components/AccessGate'
import { Layout } from './components/Layout'
import './index.css'
import { AboutPage } from './pages/AboutPage'
import { ActivityPage } from './pages/ActivityPage'
import { ApplicationPage } from './pages/ApplicationPage'
import { ApplyPage } from './pages/ApplyPage'
import { NewPositionPage } from './pages/NewPositionPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { PositionPage } from './pages/PositionPage'
import { PositionsPage } from './pages/PositionsPage'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5_000,
      // A 4xx won't change by asking again; network blips and 5xx get one retry.
      retry: (count, error) =>
        count < 1 &&
        !(
          error instanceof ApiError &&
          error.status >= 400 &&
          error.status < 500
        ),
    },
  },
})

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <PositionsPage /> },
      { path: '/positions/new', element: <NewPositionPage /> },
      { path: '/positions/:positionId', element: <PositionPage /> },
      { path: '/positions/:positionId/apply', element: <ApplyPage /> },
      { path: '/applications/:applicationId', element: <ApplicationPage /> },
      { path: '/activity', element: <ActivityPage /> },
      { path: '/about', element: <AboutPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AccessGate>
        <RouterProvider router={router} />
      </AccessGate>
    </QueryClientProvider>
  </StrictMode>,
)
