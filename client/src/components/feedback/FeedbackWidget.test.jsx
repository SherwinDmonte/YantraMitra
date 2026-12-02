import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import { feedbackService } from '../../services/feedback.service';
import { FeedbackWidget } from './FeedbackWidget';

vi.mock('../../services/feedback.service', () => ({
  feedbackService: { submit: vi.fn(), remove: vi.fn() },
}));
vi.mock('../../lib/toast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

beforeEach(() => {
  vi.mocked(feedbackService.submit).mockReset();
  vi.mocked(feedbackService.remove).mockReset();
});

describe('FeedbackWidget', () => {
  test('thumbs up saves "helpful" and can be undone', async () => {
    vi.mocked(feedbackService.submit).mockResolvedValue({ id: 'f1', type: 'helpful' });
    vi.mocked(feedbackService.remove).mockResolvedValue({ id: 'f1' });
    render(<FeedbackWidget targetType="report" targetId="r1" />);
    const up = screen.getByRole('button', { name: 'Mark this report as helpful' });
    expect(up).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(up);
    expect(feedbackService.submit).toHaveBeenCalledWith({
      targetType: 'report',
      targetId: 'r1',
      type: 'helpful',
      comment: undefined,
    });
    expect(up).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(up); // clicking again withdraws it
    expect(feedbackService.remove).toHaveBeenCalledWith('f1');
    expect(up).toHaveAttribute('aria-pressed', 'false');
  });

  test('thumbs down asks what was wrong and sends the type and comment', async () => {
    vi.mocked(feedbackService.submit).mockResolvedValue({
      id: 'f2',
      type: 'incorrect_source',
      comment: 'S2 is another model',
    });
    render(<FeedbackWidget targetType="message" targetId="m1" compact />);
    await userEvent.click(
      screen.getByRole('button', { name: 'Report a problem with this answer' }),
    );
    const form = screen.getByRole('form', { name: 'What was wrong with this answer?' });
    await userEvent.click(screen.getByText('Incorrect source'));
    await userEvent.type(screen.getByLabelText(/Details/), 'S2 is another model');
    await userEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    expect(feedbackService.submit).toHaveBeenCalledWith({
      targetType: 'message',
      targetId: 'm1',
      type: 'incorrect_source',
      comment: 'S2 is another model',
    });
    expect(form).not.toBeInTheDocument();
    expect(screen.getByText('Incorrect source')).toBeInTheDocument();
  });

  test('shows the saved feedback it was given', () => {
    render(
      <FeedbackWidget
        targetType="report"
        targetId="r1"
        initial={{ id: 'f3', type: 'missing_documentation' }}
      />,
    );
    expect(screen.getByText('Missing documentation')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Withdraw' })).toBeInTheDocument();
  });

  test('a failed save keeps the previous state', async () => {
    vi.mocked(feedbackService.submit).mockRejectedValue(new Error('offline'));
    render(<FeedbackWidget targetType="report" targetId="r1" />);
    const up = screen.getByRole('button', { name: 'Mark this report as helpful' });
    await userEvent.click(up);
    expect(up).toHaveAttribute('aria-pressed', 'false');
  });
});
