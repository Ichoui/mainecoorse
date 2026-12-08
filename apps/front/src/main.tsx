import { StrictMode } from 'react';
import * as ReactDOM from 'react-dom/client';
import { initializeApp } from 'firebase/app';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';

import App from './app/app';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { Articles } from '@app/articles/articles';
import { Calendar } from '@app/calendar/calendar';
import { Recettes } from '@app/recettes/recettes';
import { Courses } from '@app/courses/courses';
import { EditArticle } from '@app/articles/editArticle';
import { Notes } from '@app/notes/notes';
import { EditRecette } from '@app/recettes/editRecette';

const emulatorHost = import.meta.env.DEV && import.meta.env.VITE_FIRESTORE_EMULATOR_HOST;
const firebaseApp = initializeApp({
  apiKey: 'AIzaSyBZEBaWhHJw0klSitaLtNpANQUnsYSWG3M',
  authDomain: 'mainecoorse.firebaseapp.com',
  projectId: emulatorHost ? 'demo-mainecoorse' : 'mainecoorse',
  storageBucket: 'mainecoorse.appspot.com',
  messagingSenderId: '298528650719',
  appId: '1:298528650719:web:8c4333145d259444aa006a',
});

if (emulatorHost) {
  const { hostname, port } = new URL(`http://${emulatorHost}`);
  connectFirestoreEmulator(getFirestore(firebaseApp), hostname, Number(port));
}

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement);

if (import.meta.hot) {
  import.meta.hot.on('vite:beforeUpdate', () => console.clear());
}

// https://github.com/remix-run/react-router/tree/dev/examples
const router = createBrowserRouter([
  {
    path: '/',
    element: <App />,
    children: [
      {
        path: '/',
        element: <Navigate to='/articles' replace />,
      },
      {
        path: 'articles',
        Component: Articles,
      },
      {
        path: 'calendar',
        Component: Calendar,
      },
      {
        path: 'recettes',
        Component: Recettes,
      },
      {
        path: 'courses',
        Component: Courses,
      },
      {
        path: 'notes',
        Component: Notes,
      },
      {
        path: 'article/:articleId',
        Component: EditArticle,
      },
      {
        path: 'recette/:recetteId',
        Component: EditRecette,
      },
    ],
  },
]);

root.render(
  <StrictMode>
    <RouterProvider router={router}></RouterProvider>
  </StrictMode>,
);
