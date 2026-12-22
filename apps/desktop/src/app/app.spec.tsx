import { cleanup, fireEvent, render } from '@testing-library/react';
import { LOCALE_STORAGE_KEY, setLocale } from '@pitwall/core';

import App from './app';

describe('App', () => {
  afterEach(() => {
    cleanup();
    setLocale('en');
    localStorage.removeItem(LOCALE_STORAGE_KEY);
  });

  it('should render successfully', () => {
    const { baseElement } = render(<App />);
    expect(baseElement).toBeTruthy();
  });

  it('should render the PITWALL navigation', () => {
    const { getByText } = render(<App />);
    expect(getByText('Widget Library')).toBeTruthy();
  });

  it('switches the desktop app between English and French via the topbar and Settings switcher', () => {
    const { getByText, getByRole } = render(<App />);

    // Default English in test environment
    expect(getByText('Widget Library')).toBeTruthy();
    expect(getByText('Settings')).toBeTruthy();

    // Switch to French via compact topbar switcher
    fireEvent.click(getByRole('button', { name: /Français/i }));
    expect(getByText('Widgets HUD')).toBeTruthy();
    expect(getByText('Paramètres')).toBeTruthy();
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('fr');

    // Open Settings and verify the Language section lets users switch back to English
    fireEvent.click(getByText('Paramètres'));
    expect(getByText('Langue')).toBeTruthy();
    fireEvent.click(getByText('English'));
    expect(getByText('Widget Library')).toBeTruthy();
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en');
  });
});
