import { fireEvent, render } from '@testing-library/react';
import { generateDemoSession } from './analysisUtils';
import { SessionAnalysisView } from './SessionAnalysisView';

describe('StintReportView & SessionAnalysisView integration', () => {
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
});
