import { cleanup, fireEvent, render, within } from '@testing-library/react';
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

  it('groups the sidebar by task and keeps one active page and one launch button', () => {
    const view = render(<App />);
    const group = (name: string) =>
      within(view.getByRole('navigation', { name }));
    expect(
      group('Driving').getByRole('button', { current: 'page' }).textContent,
    ).toBe('Dashboard');
    expect(
      group('Race prep · LMU').getByRole('button', { name: 'Race Center' }),
    ).toBeTruthy();
    expect(
      group('Overlay').getByRole('button', { name: 'Widget Library' }),
    ).toBeTruthy();
    expect(view.getByRole('button', { name: 'Go Live' })).toBeTruthy();
    fireEvent.click(group('Driving').getByRole('button', { name: 'Analysis' }));
    expect(view.getByRole('button', { current: 'page' }).textContent).toBe(
      'Analysis',
    );
    expect(
      view.getByRole('button', { name: 'Report', pressed: true }),
    ).toBeTruthy();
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
