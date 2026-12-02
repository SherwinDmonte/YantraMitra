import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';

import { Modal } from './Modal';

describe('Modal', () => {
  test('keeps keyboard focus inside, closes on Escape and restores focus', async () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <>
        <button type="button">Opener</button>
        <Modal open={false} onClose={onClose} title="Confirm" />
      </>,
    );
    screen.getByRole('button', { name: 'Opener' }).focus();
    rerender(
      <>
        <button type="button">Opener</button>
        <Modal open onClose={onClose} title="Confirm" footer={<button type="button">OK</button>}>
          <input aria-label="Reason" />
        </Modal>
      </>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Confirm' });
    expect(dialog).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Close dialog' })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByLabelText('Reason')).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'OK' })).toHaveFocus();
    await userEvent.tab(); // wraps instead of leaving the dialog
    expect(screen.getByRole('button', { name: 'Close dialog' })).toHaveFocus();
    await userEvent.tab({ shift: true }); // and backwards
    expect(screen.getByRole('button', { name: 'OK' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
    rerender(
      <>
        <button type="button">Opener</button>
        <Modal open={false} onClose={onClose} title="Confirm" />
      </>,
    );
    expect(screen.getByRole('button', { name: 'Opener' })).toHaveFocus();
  });
});
