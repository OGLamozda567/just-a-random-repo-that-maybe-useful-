import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CountryCode, DocumentType, OrderStatus } from './src/core/schema.js';
import { CVWorkflow } from './src/core/workflow.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '10mb' }));

function getWorkflow() {
  return new CVWorkflow();
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/orders', (req, res) => {
  const wf = getWorkflow();
  try {
    const status = typeof req.query.status === 'string' && req.query.status !== 'all'
      ? (req.query.status as OrderStatus)
      : undefined;
    const country = typeof req.query.country === 'string' && req.query.country !== 'all'
      ? (req.query.country as CountryCode)
      : undefined;
    const deadlineBefore = typeof req.query.deadlineBefore === 'string' ? req.query.deadlineBefore : undefined;
    const orders = wf.list({ status, country, deadlineBefore });
    res.json({ orders });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  } finally {
    wf.close();
  }
});

app.get('/api/orders/:id', (req, res) => {
  const wf = getWorkflow();
  try {
    const data = wf.show(req.params.id);
    const check = wf.check(req.params.id);
    const qaReports: Record<string, unknown> = {};
    for (const doc of data.documents) {
      if (doc.qaReportPath && fs.existsSync(doc.qaReportPath)) {
        qaReports[`${doc.documentType}_v${doc.version}`] = JSON.parse(
          fs.readFileSync(doc.qaReportPath, 'utf8')
        );
      }
    }
    res.json({
      ...data,
      check: check.check,
      indonesianReport: check.indonesianReport,
      qaReports,
    });
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : String(err) });
  } finally {
    wf.close();
  }
});

app.post('/api/orders/intake', async (req, res) => {
  const wf = getWorkflow();
  try {
    const payload = req.body;
    if (!payload || typeof payload !== 'object') {
      res.status(400).json({ error: 'JSON intake payload required.' });
      return;
    }
    const tmpDir = path.resolve('data', 'tmp_intake');
    fs.mkdirSync(tmpDir, { recursive: true });
    const tmpFile = path.join(tmpDir, `intake_${Date.now()}.json`);
    fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), 'utf8');
    try {
      const result = await wf.intake(tmpFile);
      res.status(201).json(result);
    } finally {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    }
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  } finally {
    wf.close();
  }
});

app.post('/api/orders/:id/profile', (req, res) => {
  const wf = getWorkflow();
  try {
    const data = wf.show(req.params.id);
    const updated = req.body?.profile;
    if (!updated) {
      res.status(400).json({ error: 'Missing profile object.' });
      return;
    }
    wf.db.updateOrderProfile(req.params.id, updated);
    fs.writeFileSync(
      path.join(data.order.workspaceDir, 'profile.json'),
      JSON.stringify(updated, null, 2),
      'utf8'
    );
    const check = wf.check(req.params.id);
    res.json(check);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  } finally {
    wf.close();
  }
});

app.post('/api/orders/:id/check', (req, res) => {
  const wf = getWorkflow();
  try {
    const result = wf.check(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  } finally {
    wf.close();
  }
});

app.post('/api/orders/:id/draft', async (req, res) => {
  const wf = getWorkflow();
  try {
    const noAi = req.body?.noAi !== undefined ? Boolean(req.body.noAi) : true;
    const docType = req.body?.docType as DocumentType | undefined;
    const aiJsonPayload = req.body?.aiJsonPayload as Record<string, unknown> | undefined;
    const result = await wf.draft(req.params.id, { noAi, docType, aiJsonPayload });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  } finally {
    wf.close();
  }
});

app.post('/api/orders/:id/render', async (req, res) => {
  const wf = getWorkflow();
  try {
    const docType = req.body?.docType as DocumentType | undefined;
    const version = req.body?.version ? Number(req.body.version) : undefined;
    const result = await wf.render(req.params.id, { docType, version });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  } finally {
    wf.close();
  }
});

app.post('/api/orders/:id/qa', async (req, res) => {
  const wf = getWorkflow();
  try {
    const docType = req.body?.docType as DocumentType | undefined;
    const version = req.body?.version ? Number(req.body.version) : undefined;
    const result = await wf.qa(req.params.id, { docType, version });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  } finally {
    wf.close();
  }
});

app.post('/api/orders/:id/revise', async (req, res) => {
  const wf = getWorkflow();
  try {
    const reason = String(req.body?.reason || '').trim();
    if (!reason) {
      res.status(400).json({ error: 'Revision reason is required.' });
      return;
    }
    const result = await wf.revise(req.params.id, {
      reason,
      requestedBy: req.body?.requestedBy === 'operator' ? 'operator' : 'customer',
      docType: req.body?.docType as DocumentType | undefined,
      profilePatch: req.body?.profilePatch,
      aiOptions: {
        noAi: req.body?.noAi !== undefined ? Boolean(req.body.noAi) : true,
        aiJsonPayload: req.body?.aiJsonPayload,
      },
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  } finally {
    wf.close();
  }
});

app.post('/api/orders/:id/deliver', (req, res) => {
  const wf = getWorkflow();
  try {
    const result = wf.deliver(req.params.id, { force: Boolean(req.body?.force) });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  } finally {
    wf.close();
  }
});

app.get('/api/orders/:id/files/:subdir/:filename', (req, res) => {
  const wf = getWorkflow();
  try {
    const data = wf.show(req.params.id);
    const allowedSubdirs = new Set(['rendered', 'delivery', 'previews']);
    if (!allowedSubdirs.has(req.params.subdir)) {
      res.status(403).json({ error: 'Forbidden directory.' });
      return;
    }
    const baseDir =
      req.params.subdir === 'previews'
        ? path.join(data.order.workspaceDir, 'qa', 'previews')
        : path.join(data.order.workspaceDir, req.params.subdir);
    const safeName = path.basename(req.params.filename);
    const fullPath = path.resolve(baseDir, safeName);
    if (!fullPath.startsWith(path.resolve(baseDir)) || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    res.sendFile(fullPath);
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : String(err) });
  } finally {
    wf.close();
  }
});

app.get('/api/clients/:id/export', (req, res) => {
  const wf = getWorkflow();
  try {
    const data = wf.exportClient(req.params.id);
    res.json(data);
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : String(err) });
  } finally {
    wf.close();
  }
});

app.delete('/api/clients/:id', (req, res) => {
  const wf = getWorkflow();
  try {
    const result = wf.deleteClient(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  } finally {
    wf.close();
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CV Production Workbench running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
