import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { ThemeProvider } from '../../context/ThemeContext';
import { readPreference, resolveTheme, THEME_KEY } from '../../lib/theme';
import { ThemeSelect, ThemeToggle } from './ThemeToggle';

function mockSystem(dark) {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: dark,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
}

const html = document.documentElement;

beforeEach(() => {
  localStorage.clear();
  html.classList.remove('dark');
  mockSystem(false);
});
afterEach(() => html.classList.remove('dark'));

describe('theme preference', () => {
  test('defaults to following the system', () => {
    expect(readPreference()).toBe('system');
    mockSystem(true);
    expect(resolveTheme('system')).toBe('dark');
    expect(resolveTheme('light')).toBe('light');
  });

  test('ignores an unknown stored value', () => {
    localStorage.setItem(THEME_KEY, 'purple');
    expect(readPreference()).toBe('system');
  });
});

describe('ThemeToggle', () => {
  test('switches the page to dark and remembers it', async () => {
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Switch to dark theme' }));
    expect(html).toHaveClass('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    await userEvent.click(screen.getByRole('button', { name: 'Switch to light theme' }));
    expect(html).not.toHaveClass('dark');
  });
});

describe('ThemeSelect', () => {
  test('"System" follows the device and clears the stored choice', async () => {
    localStorage.setItem(THEME_KEY, 'light');
    mockSystem(true);
    render(
      <ThemeProvider>
        <ThemeSelect />
      </ThemeProvider>,
    );
    expect(screen.getByRole('radio', { name: 'Light' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(screen.getByRole('radio', { name: 'System' }));
    expect(screen.getByRole('radio', { name: 'System' })).toHaveAttribute('aria-checked', 'true');
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
    expect(html).toHaveClass('dark');
  });
});
