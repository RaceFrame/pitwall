import { cleanup, fireEvent, render } from '@testing-library/react';
import { setLocale } from '@pitwall/core';
import { generateDemoSession } from './analysisUtils';
import { SessionAnalysisView } from './SessionAnalysisView';

describe('StintReportView & SessionAnalysisView integration', () => {
  afterEach(() => {
    cleanup();
    setLocale('en');
  });

  it('renders the Post-Session Stint Debrief by default and jumps cleanly to Charts & 2D Replay', () => {
    const demo = generateDemoSession();
    const { getByText, getAllByText } = render(
      <SessionAnalysisView session={demo} isDemo />,
    );

    // Default Report view shows the post-session debrief & scorecard
    expect(getByText(/STINT DEBRIEF/i)).toBeTruthy();
    expect(getByText('Driver Scorecard')).toBeTruthy();
    expect(getByText('THEORETICAL BEST')).toBeTruthy();
    expect(getByText('Stint Pace Progression')).toBeTruthy();
    expect(getAllByText(/All Corners/i).length).toBeGreaterThan(0);

    // Clicking "Traces" switches straight to synchronized Charts view
    const traceButtons = getAllByText('Traces');
    fireEvent.click(traceButtons[0]);
    expect(getByText(/Pedals — Throttle & Brake/i)).toBeTruthy();

    // Switching back to Report and jumping straight into 2D Replay works cleanly
    fireEvent.click(getByText('Report'));
    expect(getByText('Driver Scorecard')).toBeTruthy();
    const jump2dButtons = getAllByText('2D');
    fireEvent.click(jump2dButtons[0]);
    expect(getByText(/Heading Up/i)).toBeTruthy();
  });

  it('renders the Stint Debrief, Charts and 2D Replay in French when locale is fr', () => {
    setLocale('fr');
    const demo = generateDemoSession();
    const { getByText, getAllByText } = render(
      <SessionAnalysisView session={demo} isDemo />,
    );

    expect(getByText(/DÉBRIEFING DE RELAIS/i)).toBeTruthy();
    expect(getByText('Bilan pilote')).toBeTruthy();
    expect(getByText('MEILLEUR THÉORIQUE')).toBeTruthy();
    expect(getAllByText(/Tous les virages/i).length).toBeGreaterThan(0);

    fireEvent.click(getByText('Courbes'));
    expect(getByText(/Pédales — Accélérateur & Frein/i)).toBeTruthy();

    fireEvent.click(getByText('Replay 2D'));
    expect(getByText(/Cap en haut/i)).toBeTruthy();
  });
});
