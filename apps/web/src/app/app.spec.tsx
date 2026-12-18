import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import App from './app';

describe('App', () => {
  it('renders the PITWALL web lap analyzer by default with Le Mans demo data', () => {
    const { getAllByText, getByText } = render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );
    expect(getByText(/Import Session JSON/i)).toBeTruthy();
    expect(getAllByText(/Ferrari 499P/i).length).toBeGreaterThan(0);
    expect(getByText('Track Map')).toBeTruthy();
  });

  it('handles /s/:id shared route gracefully when cloud env vars are not configured', () => {
    const env = (import.meta as ImportMeta & { env: Record<string, unknown> }).env;
    const prevApi = env.VITE_EXPORT_API_URL;
    const prevUrl = env.VITE_SUPABASE_URL;
    const prevKey = env.VITE_SUPABASE_ANON_KEY;
    env.VITE_EXPORT_API_URL = '';
    env.VITE_SUPABASE_URL = '';
    env.VITE_SUPABASE_ANON_KEY = '';

    try {
      const { getByText } = render(
        <MemoryRouter initialEntries={['/s/k7m4p9x2qf']}>
          <App />
        </MemoryRouter>,
      );
      expect(getByText(/CLOUD SHARING NOT CONFIGURED/i)).toBeTruthy();
      expect(getByText(/Open Local Analyzer/i)).toBeTruthy();
    } finally {
      env.VITE_EXPORT_API_URL = prevApi;
      env.VITE_SUPABASE_URL = prevUrl;
      env.VITE_SUPABASE_ANON_KEY = prevKey;
    }
  });
});
