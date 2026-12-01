import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';

import { CitedText } from './Citations';
import { ReportView } from './ReportView';

const report = (overrides = {}) => ({
  id: 'r1',
  problemSummary: 'Spindle overtemperature [S1]. Not in the sources [S9].',
  machineInformation: { category: 'cnc_machine', manufacturer: 'Vortex', model: 'VL-200' },
  reportedSymptoms: ['burning smell'],
  errorCodeAnalysis: 'ALM 2104 means overtemperature [S1].',
  possibleCauses: [
    {
      text: 'Restricted coolant flow',
      evidenceType: 'confirmed',
      likelihood: 'high',
      citations: ['S1'],
    },
  ],
  supportingEvidence: [{ sourceId: 'S1', excerpt: 'Flow must not drop below 8 L/min.' }],
  diagnosticSteps: [{ text: 'Measure the flow', evidenceType: 'inferred', citations: ['S1'] }],
  correctiveActions: [
    { text: 'Flush the jacket', evidenceType: 'requires_verification', citations: [] },
  ],
  safetyPrecautions: ['Lock out the machine first.'],
  sources: [{ sourceId: 'S1', origin: 'knowledge_base', title: 'VL-200 manual', pageStart: 2 }],
  confidence: { level: 'medium', score: 0.62, rationale: 'Documented in the manual.' },
  evidenceQuality: { level: 'medium', knowledgeBaseSources: 1, webSources: 0, officialSources: 0 },
  generation: { model: 'gemini-test', promptVersion: 'report-v1', latencyMs: 1200 },
  ...overrides,
});
const session = { errorCode: 'ALM-2104', problemDescription: 'Spindle overheats' };

describe('CitedText', () => {
  test('turns known [S#] markers into buttons and drops unknown ones', async () => {
    const onSelect = vi.fn();
    render(
      <p>
        <CitedText
          text="Check flow [S1, S7]. More [S2]."
          sourceIds={new Set(['S1', 'S2'])}
          onSelect={onSelect}
        />
      </p>,
    );
    const chips = screen.getAllByRole('button');
    expect(chips.map((c) => c.textContent)).toEqual(['S1', 'S2']);
    expect(screen.queryByText('S7')).toBeNull();
    await userEvent.click(chips[1]);
    expect(onSelect).toHaveBeenCalledWith('S2');
  });
});

describe('ReportView', () => {
  test('renders every section with evidence labels and citations', () => {
    render(<ReportView report={report()} session={session} />);
    for (const heading of [
      'Problem summary',
      'Safety precautions',
      'Error code analysis',
      'Possible causes',
      'Diagnostic steps',
      'Corrective actions',
      'Sources',
    ]) {
      expect(screen.getByRole('heading', { name: heading, exact: true })).toBeInTheDocument();
    }
    expect(screen.getByText('Confirmed by documentation')).toBeInTheDocument();
    expect(screen.getByText('Inferred from evidence')).toBeInTheDocument();
    expect(screen.getByText('Requires technician verification')).toBeInTheDocument();
    // Invented ids are never shown as citations.
    expect(screen.queryByRole('button', { name: 'Show source S9' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Show source S1' }).length).toBeGreaterThan(0);
  });

  test('confidence is presented as an estimate, not a probability (D25)', () => {
    render(<ReportView report={report()} session={session} />);
    expect(screen.getByTestId('confidence-note')).toHaveTextContent(
      'evidence-quality estimate, not a calibrated probability',
    );
    const meters = screen.getAllByRole('meter');
    expect(meters).toHaveLength(2);
    expect(meters[0]).toHaveAttribute('aria-valuenow', '2');
  });

  test('insufficient evidence shows a warning and an empty sources message', () => {
    render(
      <ReportView
        report={report({
          sources: [],
          evidenceQuality: { level: 'low', insufficientEvidence: true },
          confidence: { level: 'low', score: 0.1 },
        })}
        session={session}
      />,
    );
    expect(
      screen.getByText('Not enough documentation for a confirmed diagnosis'),
    ).toBeInTheDocument();
    expect(screen.getByText(/No documentation was found for this problem/)).toBeInTheDocument();
  });

  test('safety precautions are prominent', () => {
    render(<ReportView report={report()} session={session} />);
    const safety = screen.getByRole('region', { name: 'Safety precautions' });
    expect(within(safety).getByText('Lock out the machine first.')).toBeInTheDocument();
  });
});
