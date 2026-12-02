import {
  AlertTriangle,
  ClipboardList,
  Cog,
  FileSearch,
  Lightbulb,
  ListChecks,
  Quote,
  ShieldAlert,
  Wrench,
} from 'lucide-react';

import { machineCategoryText } from '../../lib/machine';
import { LIKELIHOOD } from '../../lib/troubleshooting';
import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  CodeTag,
  ConfidenceMeter,
  EvidenceTypeBadge,
} from '../ui';
import { CitationChip, CitationList, CitedText } from './Citations';
import { SourcesPanel } from './SourcesPanel';

function Section({ title, icon, description, children }) {
  return (
    <Card>
      <CardHeader title={title} icon={icon} description={description} />
      <CardBody>{children}</CardBody>
    </Card>
  );
}

function FindingList({ items, sourceIds, ordered = false, showLikelihood = false, empty }) {
  if (!items.length) return <p className="text-sm text-steel-500">{empty}</p>;
  const List = ordered ? 'ol' : 'ul';
  return (
    <List className="space-y-4">
      {items.map((f, i) => (
        <li key={i} className="flex gap-3">
          {ordered && (
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-steel-100 text-xs font-semibold text-steel-700">
              {i + 1}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-steel-900">
              <CitedText text={f.text} sourceIds={sourceIds} />
              <CitationList ids={f.citations} sourceIds={sourceIds} />
            </p>
            {f.details && (
              <p className="mt-1 text-sm text-steel-600">
                <CitedText text={f.details} sourceIds={sourceIds} />
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-1.5">
              <EvidenceTypeBadge type={f.evidenceType} />
              {showLikelihood && f.likelihood && (
                <Badge tone={LIKELIHOOD[f.likelihood]?.tone}>
                  {LIKELIHOOD[f.likelihood]?.label}
                </Badge>
              )}
            </div>
          </div>
        </li>
      ))}
    </List>
  );
}

/** The full 11-section troubleshooting report with citations and sources. */
export function ReportView({ report, session }) {
  const sources = report.sources ?? [];
  const sourceIds = new Set(sources.map((s) => s.sourceId));
  const citedIds = new Set([
    ...[...report.possibleCauses, ...report.diagnosticSteps, ...report.correctiveActions].flatMap(
      (f) => f.citations,
    ),
    ...report.supportingEvidence.map((e) => e.sourceId),
    ...([report.problemSummary, report.errorCodeAnalysis, ...report.safetyPrecautions]
      .join(' ')
      .match(/S\d{1,3}/g) ?? []),
  ]);
  const machine = report.machineInformation ?? session.machineSnapshot;
  const quality = report.evidenceQuality ?? {};
  const validation = report.generation?.retrievalStats?.validation;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-6">
        {quality.insufficientEvidence && (
          <Alert tone="warning" title="Not enough documentation for a confirmed diagnosis">
            The available documents and web sources do not cover this problem for this exact model.
            Everything below is general guidance that a qualified technician must verify. Upload the
            machine&apos;s manual or enable web search for a documented answer.
          </Alert>
        )}

        <Section title="Problem summary" icon={ClipboardList}>
          <p className="text-sm leading-relaxed text-steel-800">
            <CitedText text={report.problemSummary} sourceIds={sourceIds} />
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-steel-100 pt-4">
            <ConfidenceMeter level={report.confidence?.level} label="Confidence" />
            <ConfidenceMeter level={quality.level} label="Evidence quality" />
            <span className="text-xs text-steel-500">
              {quality.knowledgeBaseSources ?? 0} of your documents · {quality.webSources ?? 0} web
              source{quality.webSources === 1 ? '' : 's'} · {quality.officialSources ?? 0} official
            </span>
          </div>
          <p className="mt-3 text-xs text-steel-600" data-testid="confidence-note">
            Confidence is an evidence-quality estimate, not a calibrated probability: it reflects
            how relevant, trustworthy and well-cited the sources are, not a measured chance that the
            diagnosis is right.
          </p>
          {report.confidence?.rationale && (
            <p className="mt-1 text-xs text-steel-500">
              {report.confidence.rationale.replace(
                /Evidence-quality estimate, not a calibrated probability\.\s*/,
                '',
              )}
            </p>
          )}
          {quality.notes && <p className="mt-1 text-xs text-warning-700">{quality.notes}</p>}
        </Section>

        <section
          aria-labelledby="safety-title"
          className="rounded-xl border-2 border-warning-500/60 bg-warning-50 p-5"
        >
          <h2
            id="safety-title"
            className="mb-3 flex items-center gap-2 text-base font-semibold text-warning-800"
          >
            <ShieldAlert className="size-5" aria-hidden="true" /> Safety precautions
          </h2>
          <ul className="space-y-2">
            {report.safetyPrecautions.map((s, i) => (
              <li key={i} className="flex gap-2 text-sm text-steel-900">
                <AlertTriangle
                  className="mt-0.5 size-4 shrink-0 text-warning-600"
                  aria-hidden="true"
                />
                <span>
                  <CitedText text={s} sourceIds={sourceIds} />
                </span>
              </li>
            ))}
          </ul>
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          <Section title="Machine information" icon={Cog}>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-steel-500">Type</dt>
              <dd className="text-steel-900">{machineCategoryText(machine)}</dd>
              <dt className="text-steel-500">Manufacturer</dt>
              <dd className="text-steel-900">{machine.manufacturer}</dd>
              <dt className="text-steel-500">Model</dt>
              <dd className="text-steel-900">{machine.model}</dd>
              {machine.serialNumber && (
                <>
                  <dt className="text-steel-500">Serial</dt>
                  <dd className="text-steel-900">{machine.serialNumber}</dd>
                </>
              )}
              {machine.ageYears != null && (
                <>
                  <dt className="text-steel-500">Age</dt>
                  <dd className="text-steel-900">{machine.ageYears} years</dd>
                </>
              )}
              {machine.operatingConditions && (
                <>
                  <dt className="text-steel-500">Conditions</dt>
                  <dd className="text-steel-900">{machine.operatingConditions}</dd>
                </>
              )}
            </dl>
          </Section>
          <Section title="Reported symptoms" icon={ListChecks}>
            {session.errorCode && (
              <p className="mb-3 text-sm text-steel-600">
                Error code <CodeTag>{session.errorCode}</CodeTag>
              </p>
            )}
            {report.reportedSymptoms.length ? (
              <ul className="flex flex-wrap gap-1.5">
                {report.reportedSymptoms.map((s) => (
                  <li key={s}>
                    <Badge tone="neutral">{s}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-steel-500">No symptoms listed.</p>
            )}
            <p className="mt-3 text-sm text-steel-600">{session.problemDescription}</p>
          </Section>
        </div>

        {report.errorCodeAnalysis && (
          <Section title="Error code analysis" icon={FileSearch}>
            <p className="text-sm leading-relaxed text-steel-800">
              <CitedText text={report.errorCodeAnalysis} sourceIds={sourceIds} />
            </p>
          </Section>
        )}

        <Section title="Possible causes" icon={Lightbulb} description="Most likely first">
          <FindingList
            items={report.possibleCauses}
            sourceIds={sourceIds}
            showLikelihood
            empty="No causes could be identified."
          />
        </Section>

        <Section title="Diagnostic steps" icon={ListChecks} description="Least invasive first">
          <FindingList
            items={report.diagnosticSteps}
            sourceIds={sourceIds}
            ordered
            empty="No diagnostic steps."
          />
        </Section>

        <Section title="Corrective actions" icon={Wrench}>
          <FindingList
            items={report.correctiveActions}
            sourceIds={sourceIds}
            empty="No corrective actions."
          />
        </Section>

        {report.supportingEvidence.length > 0 && (
          <Section title="Supporting evidence" icon={Quote} description="Quoted from the sources">
            <ul className="space-y-3">
              {report.supportingEvidence.map((e, i) => (
                <li key={i} className="border-l-2 border-brand-300 pl-3">
                  <p className="text-sm text-steel-700 italic">&ldquo;{e.excerpt}&rdquo;</p>
                  <CitationChip
                    id={e.sourceId}
                    known={sourceIds.has(e.sourceId)}
                    className="mt-1"
                  />
                </li>
              ))}
            </ul>
          </Section>
        )}

        <p className="text-xs text-steel-500">
          Generated by {report.generation?.model ?? 'the AI model'} (
          {report.generation?.promptVersion}) in{' '}
          {Math.round((report.generation?.latencyMs ?? 0) / 1000)}s
          {validation &&
            ` · citation check: ${validation.inventedCitationsRemoved} invalid citation${
              validation.inventedCitationsRemoved === 1 ? '' : 's'
            } removed, ${validation.claimsDowngraded} unsupported claim${
              validation.claimsDowngraded === 1 ? '' : 's'
            } relabelled`}
          . AI output can be wrong; verify against the machine documentation.
        </p>
      </div>

      <aside className="xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)] xl:self-start xl:overflow-y-auto">
        <SourcesPanel sources={sources} citedIds={citedIds} />
      </aside>
    </div>
  );
}
