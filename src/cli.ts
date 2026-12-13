#!/usr/bin/env node
import 'dotenv/config';
import fs from 'node:fs';
import type { CountryCode, DocumentType, OrderStatus } from './core/schema.js';
import { CVWorkflow } from './core/workflow.js';

interface ParsedArgs {
  command?: string;
  positionals: string[];
  flags: Record<string, string | boolean>;
}

function parseCliArgs(argv: string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const eqIdx = arg.indexOf('=');
      if (eqIdx !== -1) {
        flags[arg.slice(2, eqIdx)] = arg.slice(eqIdx + 1);
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith('--')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positionals.push(arg);
    }
  }

  return {
    command: positionals[0],
    positionals: positionals.slice(1),
    flags,
  };
}

function printHelp() {
  console.log(`CV Production Tool CLI (for Muse / automated operators)

Usage:
  npx tsx src/cli.ts <command> [options]

Commands:
  intake <path>                  Register order from folder or JSON payload
    --order-id <id>              Override order ID
  check <orderId>                Validate canonical profile & print Indonesian missing-info report
  draft <orderId>                Draft target-language content
    --no-ai                      Use deterministic offline mapping or --ai-json
    --ai-json <file>             Supply pre-written structured JSON content
    --doc-type <type>            Target single docType (rirekisho, shokumu_keirekisho, iryeokseo, jagisogaeseo, lebenslauf, anschreiben, resume)
  render <orderId>               Render PDF + DOCX for latest (or specified) version
    --doc-type <type>            Optional single docType
    --version <n>                Optional specific version number
  qa <orderId>                   Run full QA suite + generate page PNG previews
    --doc-type <type>            Optional single docType
    --version <n>                Optional specific version number
  revise <orderId>               Record revision request & produce next version
    --reason <text>              Revision reason (required)
    --by <customer|operator>     Who requested revision (default: customer)
    --doc-type <type>            Optional single docType
    --ai-json <file>             Optional revised structured JSON
    --no-ai                      Force offline mode
  deliver <orderId>              Assemble final delivery package & mark delivered
    --force                      Deliver even if QA had critical failures
  list                           List orders
    --status <status>            Filter by workflow status
    --deadline-before <date>     Filter deadline <= YYYY-MM-DD
    --country <country>          Filter by country (japan|korea|germany|english)
  show <orderId>                 Show full order, profile, documents, and revision history
  export-client <clientId>       Export all client data & orders as JSON
    --out <file>                 Write export to file
  delete-client <clientId>       Permanently delete client DB rows and workspace files
    --confirm                    Required safety flag for deletion

Global flags:
  --json                         Machine-readable JSON output for Muse
  --db <path>                    Override SQLite database path
  --orders-dir <path>            Override orders workspace directory
`);
}

async function main() {
  const { command, positionals, flags } = parseCliArgs(process.argv.slice(2));
  const jsonMode = Boolean(flags.json);

  if (!command || command === 'help' || flags.help) {
    printHelp();
    process.exit(0);
  }

  const wf = new CVWorkflow({
    dbPath: typeof flags.db === 'string' ? flags.db : undefined,
    ordersRootDir: typeof flags['orders-dir'] === 'string' ? flags['orders-dir'] : undefined,
  });

  try {
    switch (command) {
      case 'intake': {
        const inputPath = positionals[0] || (flags.input as string);
        if (!inputPath) throw new Error('Missing intake path.');
        const res = await wf.intake(inputPath, {
          orderId: typeof flags['order-id'] === 'string' ? flags['order-id'] : undefined,
        });
        if (jsonMode) {
          console.log(JSON.stringify(res, null, 2));
        } else {
          console.log(`Order registered: ${res.order.id}`);
          console.log(`Client: ${res.order.customerName} (${res.order.clientId})`);
          console.log(`Country: ${res.order.targetCountry} | Status: ${res.order.status}`);
          console.log(`Missing questions: ${res.check.missingQuestions.length}`);
        }
        process.exit(0);
      }

      case 'check': {
        const orderId = positionals[0];
        if (!orderId) throw new Error('Missing orderId.');
        const res = wf.check(orderId);
        if (jsonMode) {
          console.log(JSON.stringify(res, null, 2));
        } else {
          console.log(`Order ${res.order.id} (${res.order.targetCountry}) — Status: ${res.order.status}`);
          if (res.check.calculatedAge !== undefined) {
            console.log(`Calculated age: ${res.check.calculatedAge}`);
          }
          console.log('\n--- Indonesian Missing-Info Report ---');
          console.log(res.indonesianReport);
          if (res.check.warnings.length > 0) {
            console.log('\n--- Warnings ---');
            res.check.warnings.forEach((w) => console.log(`- ${w}`));
          }
        }
        process.exit(res.check.readyForDrafting ? 0 : 2);
      }

      case 'draft': {
        const orderId = positionals[0];
        if (!orderId) throw new Error('Missing orderId.');
        const res = await wf.draft(orderId, {
          noAi: Boolean(flags['no-ai']),
          aiJsonPath: typeof flags['ai-json'] === 'string' ? flags['ai-json'] : undefined,
          docType: typeof flags['doc-type'] === 'string' ? (flags['doc-type'] as DocumentType) : undefined,
        });
        if (jsonMode) {
          console.log(JSON.stringify(res, null, 2));
        } else {
          console.log(`Drafted ${res.documents.length} document(s) for ${orderId}:`);
          res.documents.forEach((d) =>
            console.log(`- ${d.documentType} v${d.version} [${d.aiMode}, prompt ${d.promptVersion}] -> ${d.draftJsonPath}`)
          );
        }
        process.exit(0);
      }

      case 'render': {
        const orderId = positionals[0];
        if (!orderId) throw new Error('Missing orderId.');
        const res = await wf.render(orderId, {
          docType: typeof flags['doc-type'] === 'string' ? (flags['doc-type'] as DocumentType) : undefined,
          version: typeof flags.version === 'string' ? Number(flags.version) : undefined,
        });
        if (jsonMode) {
          console.log(JSON.stringify(res, null, 2));
        } else {
          console.log(`Rendered ${res.rendered.length} document(s) for ${orderId}:`);
          res.rendered.forEach((r) => {
            console.log(`- ${r.document.documentType} v${r.document.version}:`);
            console.log(`  PDF : ${r.pdfPath}`);
            console.log(`  DOCX: ${r.docxPath}`);
          });
        }
        process.exit(0);
      }

      case 'qa': {
        const orderId = positionals[0];
        if (!orderId) throw new Error('Missing orderId.');
        const res = await wf.qa(orderId, {
          docType: typeof flags['doc-type'] === 'string' ? (flags['doc-type'] as DocumentType) : undefined,
          version: typeof flags.version === 'string' ? Number(flags.version) : undefined,
        });
        if (jsonMode) {
          console.log(JSON.stringify(res, null, 2));
        } else {
          for (const rep of res.reports) {
            console.log(
              `\nQA Report: ${rep.documentType} v${rep.version} — ${rep.passed ? 'PASS' : 'FAIL'} (critical=${rep.criticalFailures}, warnings=${rep.warnings}, pages=${rep.pageCount}/${rep.expectedPageSize})`
            );
            for (const c of rep.checks) {
              console.log(`  [${c.passed ? 'OK' : c.severity.toUpperCase()}] ${c.name}: ${c.details}`);
            }
            if (rep.thumbnailPaths.length > 0) {
              console.log(`  Previews: ${rep.thumbnailPaths.join(', ')}`);
            }
          }
        }
        process.exit(res.passed ? 0 : 2);
      }

      case 'revise': {
        const orderId = positionals[0];
        const reason = typeof flags.reason === 'string' ? flags.reason : '';
        if (!orderId) throw new Error('Missing orderId.');
        if (!reason) throw new Error('Missing --reason for revise.');
        const res = await wf.revise(orderId, {
          reason,
          requestedBy: flags.by === 'operator' ? 'operator' : 'customer',
          docType: typeof flags['doc-type'] === 'string' ? (flags['doc-type'] as DocumentType) : undefined,
          aiOptions: {
            noAi: flags['no-ai'] !== false,
            aiJsonPath: typeof flags['ai-json'] === 'string' ? flags['ai-json'] : undefined,
          },
        });
        if (jsonMode) {
          console.log(JSON.stringify(res, null, 2));
        } else {
          console.log(`Revision completed for ${orderId}. Status: ${res.order.status}`);
          res.documents.forEach((d) =>
            console.log(`- ${d.documentType} v${d.version} QA=${d.qaPassed ? 'PASS' : 'FAIL'}`)
          );
        }
        process.exit(0);
      }

      case 'deliver': {
        const orderId = positionals[0];
        if (!orderId) throw new Error('Missing orderId.');
        const res = wf.deliver(orderId, { force: Boolean(flags.force) });
        if (jsonMode) {
          console.log(JSON.stringify(res, null, 2));
        } else {
          console.log(`Delivered order ${res.order.id} (status: ${res.order.status})`);
          console.log(`Package directory: ${res.deliveryDir}`);
          res.files.forEach((f) => console.log(`- ${f}`));
        }
        process.exit(0);
      }

      case 'list': {
        const orders = wf.list({
          status: typeof flags.status === 'string' ? (flags.status as OrderStatus) : undefined,
          deadlineBefore: typeof flags['deadline-before'] === 'string' ? flags['deadline-before'] : undefined,
          country: typeof flags.country === 'string' ? (flags.country as CountryCode) : undefined,
        });
        if (jsonMode) {
          console.log(JSON.stringify(orders, null, 2));
        } else if (orders.length === 0) {
          console.log('No orders found.');
        } else {
          for (const o of orders) {
            console.log(
              `${o.id} | ${o.status} | ${o.targetCountry} | ${o.customerName} | deadline=${o.deadline || '-'} | ${o.targetRole || '-'}`
            );
          }
        }
        process.exit(0);
      }

      case 'show': {
        const orderId = positionals[0];
        if (!orderId) throw new Error('Missing orderId.');
        const data = wf.show(orderId);
        if (jsonMode) {
          console.log(JSON.stringify(data, null, 2));
        } else {
          console.log(`Order: ${data.order.id} (${data.order.status})`);
          console.log(`Client: ${data.order.customerName} [${data.order.clientId}]`);
          console.log(`Target: ${data.order.targetCountry} / ${data.order.applicationType} / ${data.order.targetRole || '-'}`);
          console.log(`Documents (${data.documents.length}):`);
          data.documents.forEach((d) =>
            console.log(`  - ${d.documentType} v${d.version} | QA=${d.qaPassed ?? 'pending'} | delivered=${d.isDelivered}`)
          );
          console.log(`Revisions (${data.revisions.length}):`);
          data.revisions.forEach((r) =>
            console.log(`  - ${r.documentType} v${r.fromVersion ?? 0} -> v${r.toVersion} (${r.requestedBy}): ${r.reason} [${r.diffSummary}]`)
          );
        }
        process.exit(0);
      }

      case 'export-client': {
        const clientId = positionals[0];
        if (!clientId) throw new Error('Missing clientId.');
        const exp = wf.exportClient(clientId);
        const outJson = JSON.stringify(exp, null, 2);
        if (typeof flags.out === 'string') {
          fs.writeFileSync(flags.out, outJson, 'utf8');
        }
        if (jsonMode || typeof flags.out !== 'string') {
          console.log(outJson);
        } else {
          console.log(`Exported client ${clientId} to ${flags.out}`);
        }
        process.exit(0);
      }

      case 'delete-client': {
        const clientId = positionals[0];
        if (!clientId) throw new Error('Missing clientId.');
        if (!flags.confirm) {
          throw new Error('Pass --confirm to permanently delete client data and workspace files.');
        }
        const res = wf.deleteClient(clientId);
        if (jsonMode) {
          console.log(JSON.stringify(res, null, 2));
        } else {
          console.log(`Deleted client ${clientId}: ${res.deletedOrders} order(s), ${res.deletedDirs.length} directory(ies) removed.`);
        }
        process.exit(0);
      }

      default:
        throw new Error(`Unknown command: ${command}`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (jsonMode) {
      console.error(JSON.stringify({ error: msg }));
    } else {
      console.error(`Error: ${msg}`);
    }
    process.exit(1);
  } finally {
    wf.close();
  }
}

main();
