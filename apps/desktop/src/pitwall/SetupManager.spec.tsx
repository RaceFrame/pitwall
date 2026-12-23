import { fireEvent, render, waitFor } from '@testing-library/react';
import { invoke } from '@tauri-apps/api/core';
import { SetupManager } from './SetupManager';
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});
it('does not request Steam access from browser previews', () => {
  const view = render(<SetupManager />);
  expect(view.getByText(/Open PITWALL Desktop/)).toBeTruthy();
  expect(invoke).not.toHaveBeenCalled();
});
it('requires a new preview after an edit and creates a separate file', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  const source = { track: 'Monza', file: 'base.svm', vehicle: 'BMW HYP' };
  const saved = { ...source, file: 'base_v2.svm' };
  let created = false;
  vi.mocked(invoke).mockImplementation(async (cmd, args) => {
    if (cmd === 'setup_list')
      return { tracks: ['Monza'], items: created ? [source, saved] : [source] };
    if (cmd === 'setup_read')
      return {
        vehicle: source.vehicle,
        revision: 'r1',
        symmetric: true,
        settings: {
          'REARWING.RWSetting': { index: 4, label: 'P5', editable: true },
        },
      };
    if (cmd === 'setup_create') created = true;
    const draft = (args as { draft: { changes: Record<string, number> } })
      .draft;
    expect(draft).toMatchObject({
      revision: 'r1',
      name: 'base_v2',
      file: 'base.svm',
      track: 'Monza',
    });
    return {
      ...saved,
      changes: {
        'REARWING.RWSetting': [4, draft.changes['REARWING.RWSetting']],
      },
    };
  });
  const view = render(<SetupManager />);
  const input = await view.findByLabelText('REARWING.RWSetting');
  fireEvent.change(input, { target: { value: '3' } });
  fireEvent.click(view.getByText('Preview changes'));
  await view.findByText('Save new setup');
  fireEvent.change(input, { target: { value: '2' } });
  expect(view.queryByText('Save new setup')).toBeNull();
  expect(created).toBe(false);
  fireEvent.click(view.getByText('Preview changes'));
  fireEvent.click(await view.findByText('Save new setup'));
  await waitFor(() =>
    expect(view.getByRole('status').textContent).toContain('base_v2.svm'),
  );
  expect(created).toBe(true);
  view.unmount();
});
