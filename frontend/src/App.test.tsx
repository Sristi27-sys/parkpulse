import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import App from './App';
import { makeStore } from './app/store';
import { demoBackend } from './demo/demoBackend';

describe('App', () => {
  afterEach(() => {
    demoBackend.stop();
    vi.unstubAllGlobals();
  });

  it('falls back to demo data with a clear badge when the live API does not answer', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    render(
      <Provider store={makeStore()}>
        <MemoryRouter>
          <App />
        </MemoryRouter>
      </Provider>,
    );

    expect(await screen.findByText(/Demo data – live API is waking up/)).toBeInTheDocument();
    expect(screen.getByLabelText('Connection: Demo')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Live floor map' })).toBeInTheDocument();
    // Seed data from src/demo/seed.json fills the summary.
    expect(await screen.findByRole('tab', { name: 'Level 1' })).toBeInTheDocument();
    expect(Number((await screen.findByLabelText('Free spaces')).textContent)).toBeGreaterThan(0);
  });
});
