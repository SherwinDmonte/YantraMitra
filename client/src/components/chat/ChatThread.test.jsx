import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';

import { ChatMessageItem, FailedQuestion } from './ChatThread';

vi.mock('../feedback/FeedbackWidget', () => ({ FeedbackWidget: () => null }));

const answer = {
  id: 'm2',
  role: 'assistant',
  content: 'Check the coolant flow [S1].\n1. Measure at the outlet [S2]\n2. Flush the jacket',
  citations: [
    {
      sourceId: 'S1',
      origin: 'knowledge_base',
      title: 'VL-200 manual',
      pageStart: 2,
      excerpt: 'Flow ≥ 8 L/min',
    },
    {
      sourceId: 'S2',
      origin: 'web',
      sourceClass: 'official',
      title: 'Bulletin',
      url: 'https://x.example',
    },
  ],
  safetyNote: 'Lock out first [S1].',
  insufficientEvidence: false,
  createdAt: new Date().toISOString(),
};

describe('ChatMessageItem', () => {
  test('a question is shown as the technician’s bubble', () => {
    render(
      <ul>
        <ChatMessageItem message={{ id: 'm1', role: 'user', content: 'How do I check it?' }} />
      </ul>,
    );
    expect(screen.getByRole('listitem')).toHaveAttribute('data-role', 'user');
  });

  test('an answer keeps line structure, cites sources and previews them', async () => {
    const onPreview = vi.fn();
    render(
      <ul>
        <ChatMessageItem message={answer} onPreview={onPreview} />
      </ul>,
    );
    // The answer contains its own list of sources, so select it by role attribute.
    const item = document.querySelector('[data-role="assistant"]');
    expect(within(item).getAllByText(/Measure at the outlet|Flush the jacket/)).toHaveLength(2);
    expect(within(item).getByText(/Safety:/)).toBeInTheDocument();
    await userEvent.click(within(item).getAllByRole('button', { name: 'Show source S1' })[0]);
    expect(onPreview).toHaveBeenCalledWith(answer.citations[0]);
    await userEvent.click(
      within(item).getByRole('button', { name: /Preview source\s+S2\s+Bulletin/ }),
    );
    expect(onPreview).toHaveBeenLastCalledWith(answer.citations[1]);
    expect(within(item).queryByText(/Not covered by the available documentation/)).toBeNull();
  });

  test('an answer without documentation is flagged', () => {
    render(
      <ul>
        <ChatMessageItem
          message={{
            ...answer,
            citations: [],
            insufficientEvidence: true,
            content: 'General advice.',
          }}
          onPreview={vi.fn()}
        />
      </ul>,
    );
    expect(screen.getByText(/Not covered by the available documentation/)).toBeInTheDocument();
  });
});

describe('FailedQuestion', () => {
  test('keeps the question and offers retry and edit', async () => {
    const onRetry = vi.fn();
    const onEdit = vi.fn();
    render(
      <ul>
        <FailedQuestion
          text="What next?"
          error="The AI model is busy"
          onRetry={onRetry}
          onEdit={onEdit}
        />
      </ul>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('The AI model is busy');
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(onRetry).toHaveBeenCalledOnce();
    expect(onEdit).toHaveBeenCalledOnce();
  });
});
