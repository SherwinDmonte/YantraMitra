import http from 'node:http';

/**
 * A stand-in for the Python AI service, so backend tests never need FastAPI, Gemini or
 * Tavily. It answers every endpoint Express calls with realistic canned data, records
 * each request, and lets a test override any route (e.g. to simulate a 503).
 */
export const INTERNAL_KEY = 'test-internal-key-0123456789abcdef-0123456789';

export const cannedReport = (body) => ({
  problemSummary: `${body.machine.manufacturer} ${body.machine.model}: ${body.problemDescription} [S1]`,
  machineInformation: body.machine,
  reportedSymptoms: body.symptoms ?? [],
  errorCodeAnalysis: body.errorCode ? `${body.errorCode} means overtemperature [S1].` : undefined,
  possibleCauses: [
    {
      text: 'Restricted coolant flow',
      evidenceType: 'confirmed',
      likelihood: 'high',
      citations: ['S1'],
    },
  ],
  supportingEvidence: [{ sourceId: 'S1', excerpt: 'Coolant flow must not drop below 8 L/min.' }],
  diagnosticSteps: [{ text: 'Measure coolant flow', evidenceType: 'confirmed', citations: ['S1'] }],
  correctiveActions: [{ text: 'Flush the jacket', evidenceType: 'inferred', citations: ['S1'] }],
  safetyPrecautions: ['Lock out the machine before opening covers.'],
  sources: [
    {
      sourceId: 'S1',
      origin: 'web',
      title: 'Official service bulletin',
      url: 'https://www.example.com/bulletin.pdf',
      isOfficial: true,
      sourceClass: 'official',
      relevanceScore: 0.82,
    },
  ],
  confidence: { level: 'medium', score: 0.62, rationale: 'Documented in the manual.' },
  evidenceQuality: {
    level: 'medium',
    knowledgeBaseSources: 0,
    webSources: 1,
    officialSources: 1,
    insufficientEvidence: false,
  },
  generation: { model: 'fake-model', promptVersion: 'report-v1', latencyMs: 12 },
});

export const cannedAnswer = (body) => ({
  answer: `For the ${body.machine.model}: check the coolant flow first [S1].`,
  citations: [
    {
      sourceId: 'S1',
      origin: 'web',
      title: 'Official service bulletin',
      url: 'https://www.example.com/bulletin.pdf',
      isOfficial: true,
      sourceClass: 'official',
      excerpt: 'Coolant flow must not drop below 8 L/min.',
    },
  ],
  sources: [{ sourceId: 'S1', origin: 'web', title: 'Official service bulletin' }],
  insufficientEvidence: false,
  safetyNote: 'Lock out the machine first.',
  model: 'fake-model',
  promptVersion: 'chat-v1',
  latencyMs: 8,
  rewrittenQuery: body.question,
  retrievalStats: { historyTurnsUsed: body.history?.length ?? 0 },
});

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

export async function startFakeAi() {
  const calls = [];
  const overrides = new Map(); // "METHOD /path" -> (body, req) => [status, json]

  const routes = {
    'GET /health': () => [200, { success: true, status: 'ok', components: {} }],
    'GET /internal/status': () => [
      200,
      {
        success: true,
        authenticated: true,
        gemini: { configured: true, reachable: true, primary: { available: true } },
        tavily: { configured: false },
      },
    ],
    'POST /internal/ingest': (b) => [
      202,
      { success: true, documentId: b.documentId, queued: true },
    ],
    'POST /internal/report': (b) => [200, { success: true, report: cannedReport(b) }],
    'POST /internal/generate': (b) => [200, cannedAnswer(b)],
  };

  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
    });
    req.on('end', () => {
      const url = new URL(req.url, 'http://fake');
      const body = raw ? JSON.parse(raw) : undefined;
      const key = `${req.method} ${url.pathname}`;
      calls.push({ key, body, query: Object.fromEntries(url.searchParams), headers: req.headers });
      if (key !== 'GET /health' && req.headers['x-internal-api-key'] !== INTERNAL_KEY) {
        return send(res, 401, {
          success: false,
          error: { code: 'unauthorized', message: 'bad key' },
        });
      }
      const override = overrides.get(key);
      if (override) return send(res, ...override(body, req));
      if (routes[key]) return send(res, ...routes[key](body));
      if (req.method === 'DELETE' && url.pathname.startsWith('/internal/documents/')) {
        return send(res, 200, { success: true, deletedChunks: 7 });
      }
      if (req.method === 'GET' && /^\/internal\/documents\/[^/]+\/status$/.test(url.pathname)) {
        return send(res, 200, { success: true, job: { status: 'queued' } });
      }
      return send(res, 404, { success: false, error: { code: 'not_found', message: key } });
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  return {
    url: `http://127.0.0.1:${server.address().port}`,
    calls,
    /** Replace one route, e.g. fake.override('POST /internal/report', () => [503, {...}]). */
    override: (key, handler) => overrides.set(key, handler),
    reset: () => {
      overrides.clear();
      calls.length = 0;
    },
    callsTo: (key) => calls.filter((c) => c.key === key),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
