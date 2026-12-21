import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import * as analysis from '@pitwall/analysis';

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
    const spy = vi.spyOn(analysis, 'getShareConfigFromEnv').mockReturnValue(null);

    try {
      const { getByText } = render(
        <MemoryRouter initialEntries={['/s/k7m4p9x2qf']}>
          <App />
        </MemoryRouter>,
      );
      expect(getByText(/CLOUD SHARING NOT CONFIGURED/i)).toBeTruthy();
      expect(getByText(/Open Local Analyzer/i)).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
  });
});
