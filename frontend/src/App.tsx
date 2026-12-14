import { createBrowserRouter, RouterProvider } from 'react-router';
import { ToastProvider } from './components/Toast';
import { routes } from './routes/router';

const router = createBrowserRouter(routes);

export function App() {
  return (
    <ToastProvider>
      <RouterProvider router={router} />
    </ToastProvider>
  );
}
