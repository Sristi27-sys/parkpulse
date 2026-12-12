import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { HashRouter } from 'react-router';
import App from './App';
import { makeStore } from './app/store';
import './index.css';

const store = makeStore();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Provider store={store}>
      {/* Hash routing: GitHub Pages has no server-side rewrites for deep links. */}
      <HashRouter>
        <App />
      </HashRouter>
    </Provider>
  </StrictMode>,
);
