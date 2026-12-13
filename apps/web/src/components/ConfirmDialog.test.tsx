import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConfirmDialog } from './ConfirmDialog';

describe('ConfirmDialog', () => {
  it('renders nothing when closed and renders accessible dialog when open', () => {
    const closed = renderToStaticMarkup(
      <ConfirmDialog
        open={false}
        title="Submit register"
        description="Confirm attendance submission"
        onConfirm={() => undefined}
        onCancel={() => undefined}
      />,
    );
    expect(closed).toBe('');

    const opened = renderToStaticMarkup(
      <ConfirmDialog
        open={true}
        title="Submit register"
        description="30 present, 2 absent"
        confirmLabel="Save register"
        onConfirm={() => undefined}
        onCancel={() => undefined}
      />,
    );
    expect(opened).toContain('role="dialog"');
    expect(opened).toContain('aria-modal="true"');
    expect(opened).toContain('Submit register');
    expect(opened).toContain('Save register');
  });
});
