import { cleanup, fireEvent, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { LOCALE_STORAGE_KEY, setLocale } from '@pitwall/core';
import * as analysis from '@pitwall/analysis';

import App from './app';

describe('App', () => {
  afterEach(() => {
    cleanup();
    setLocale('en');
    localStorage.removeItem(LOCALE_STORAGE_KEY);
  });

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

  it('switches the web analyzer UI between English and French via the header switcher', () => {
    const { getByRole, getByText } = render(
      <MemoryRouter initialEntries={['/analyze']}>
        <App />
      </MemoryRouter>,
    );
    fireEvent.click(getByRole('button', { name: /Français/i }));
    expect(getByText(/Importer une session JSON/i)).toBeTruthy();
    expect(getByText('Carte du circuit')).toBeTruthy();
    expect(getByText('Analyse de tours')).toBeTruthy();

    fireEvent.click(getByRole('button', { name: /English/i }));
    expect(getByText(/Import Session JSON/i)).toBeTruthy();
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
