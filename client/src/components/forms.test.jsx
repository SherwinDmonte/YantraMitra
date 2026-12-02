import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';

import { PasswordChecklist } from './auth/PasswordChecklist';
import { CategoryPicker } from './machines/CategoryPicker';

describe('PasswordChecklist', () => {
  test('marks each rule as met or not met', () => {
    const { rerender } = render(<PasswordChecklist password="abc" />);
    expect(screen.getByText('At least 8 characters')).toHaveTextContent('(not met)');
    expect(screen.getByText('Contains a letter')).toHaveTextContent('(met)');
    expect(screen.getByText('Contains a number')).toHaveTextContent('(not met)');
    rerender(<PasswordChecklist password="Passw0rd123" />);
    expect(screen.getAllByText(/\(met\)/)).toHaveLength(3);
  });
});

describe('CategoryPicker', () => {
  test('lists preferred categories first and reports the choice (D38)', async () => {
    const onChange = vi.fn();
    render(<CategoryPicker value="" onChange={onChange} preferred={['pump', 'generator']} />);
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(12);
    expect(radios.slice(0, 2).map((r) => r.closest('label').textContent)).toEqual([
      'Pump',
      'Generator',
    ]);
    await userEvent.click(screen.getByRole('radio', { name: 'CNC Machine' }));
    expect(onChange).toHaveBeenCalledWith('cnc_machine');
  });

  test('keeps the usual order without preferences', () => {
    render(<CategoryPicker value="pump" onChange={vi.fn()} />);
    const radios = screen.getAllByRole('radio');
    expect(radios[0].closest('label').textContent).toBe('CNC Machine');
    expect(screen.getByRole('radio', { name: 'Pump' })).toBeChecked();
  });
});
