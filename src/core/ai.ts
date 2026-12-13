import fs from 'node:fs';
import { GoogleGenAI } from '@google/genai';
import { buildDefaultEnglishResumeFromProfile } from './packs/english.js';
import {
  buildDefaultAnschreibenFromProfile,
  buildDefaultLebenslaufFromProfile,
} from './packs/germany.js';
import {
  buildDefaultRirekishoFromProfile,
  buildDefaultShokumuFromProfile,
} from './packs/japan.js';
import {
  buildDefaultIryeokseoFromProfile,
  buildDefaultJagisogaeseoFromProfile,
} from './packs/korea.js';
import { loadPromptTemplate } from './prompts.js';
import type {
  CanonicalProfile,
  CountryCode,
  DocumentType,
  DraftContentEnvelope,
  SourceTraceItem,
} from './schema.js';

export interface DraftGenerationOptions {
  noAi?: boolean;
  aiJsonPath?: string;
  aiJsonPayload?: Record<string, unknown>;
}

function buildDeterministicDraftContent(
  profile: CanonicalProfile,
  docType: DocumentType
): {
  content: Record<string, unknown>;
  sourceTrace: SourceTraceItem[];
  inferredFlags: string[];
} {
  let content: Record<string, unknown>;
  switch (docType) {
    case 'rirekisho':
      content = buildDefaultRirekishoFromProfile(profile) as unknown as Record<string, unknown>;
      break;
    case 'shokumu_keirekisho':
      content = buildDefaultShokumuFromProfile(profile) as unknown as Record<string, unknown>;
      break;
    case 'iryeokseo':
      content = buildDefaultIryeokseoFromProfile(profile) as unknown as Record<string, unknown>;
      break;
    case 'jagisogaeseo':
      content = buildDefaultJagisogaeseoFromProfile(profile) as unknown as Record<string, unknown>;
      break;
    case 'lebenslauf':
      content = buildDefaultLebenslaufFromProfile(profile) as unknown as Record<string, unknown>;
      break;
    case 'anschreiben':
      content = buildDefaultAnschreibenFromProfile(profile) as unknown as Record<string, unknown>;
      break;
    case 'resume':
      content = buildDefaultEnglishResumeFromProfile(profile) as unknown as Record<string, unknown>;
      break;
  }

  const sourceTrace: SourceTraceItem[] = [
    {
      targetField: 'identity',
      claimText: profile.identity.fullName,
      sourceRef: profile.sourceTraces['identity.fullName'] || 'canonical_profile.identity',
      verified: true,
    },
    ...profile.education.map((e, i) => ({
      targetField: `education[${i}]`,
      claimText: `${e.institution} (${e.startDate || '?'} - ${e.endDate || '?'})`,
      sourceRef: e.sourceRef || `canonical_profile.education[${i}]`,
      verified: true,
    })),
    ...profile.work.map((w, i) => ({
      targetField: `work[${i}]`,
      claimText: `${w.company} - ${w.role} (${w.startDate || '?'} - ${w.endDate || '?'})`,
      sourceRef: w.sourceRef || `canonical_profile.work[${i}]`,
      verified: true,
    })),
    ...profile.languages.map((l, i) => ({
      targetField: `languages[${i}]`,
      claimText: `${l.language}: ${l.level}`,
      sourceRef: l.sourceRef || `canonical_profile.languages[${i}]`,
      verified: true,
    })),
    ...profile.certifications.map((c, i) => ({
      targetField: `certifications[${i}]`,
      claimText: c.name,
      sourceRef: c.sourceRef || `canonical_profile.certifications[${i}]`,
      verified: true,
    })),
  ];

  return {
    content,
    sourceTrace,
    inferredFlags: [],
  };
}

function stripJsonFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();
}

async function callOpenAiCompatible(
  systemPrompt: string,
  userPayload: string
): Promise<{ raw: string; model: string }> {
  const baseUrl = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const apiKey = process.env.AI_API_KEY || process.env.OPENAI_API_KEY;
  const model = process.env.AI_MODEL || 'gpt-4o-mini';

  if (!apiKey) {
    throw new Error('AI_API_KEY or OPENAI_API_KEY is not configured.');
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPayload },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI-compatible API error (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('OpenAI-compatible API returned empty content.');
  }
  return { raw: content, model };
}

async function callGemini(
  systemPrompt: string,
  userPayload: string
): Promise<{ raw: string; model: string }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured.');
  }
  const model = process.env.GEMINI_MODEL || 'gemini-4-hydrogen';
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const response = await ai.models.generateContent({
    model,
    contents: userPayload,
    config: {
      systemInstruction: systemPrompt,
      responseMimeType: 'application/json',
    },
  });

  const text = response.text;
  if (!text) {
    throw new Error('Gemini API returned empty text response.');
  }
  return { raw: text, model };
}

export async function generateDraftEnvelope(
  profile: CanonicalProfile,
  country: CountryCode,
  docType: DocumentType,
  opts: DraftGenerationOptions = {}
): Promise<DraftContentEnvelope> {
  const prompt = loadPromptTemplate(docType);
  const now = new Date().toISOString();

  // 1. Operator supplied structured target-language JSON (--no-ai + --ai-json or web payload)
  if (opts.aiJsonPath || opts.aiJsonPayload) {
    const supplied = opts.aiJsonPath
      ? (JSON.parse(fs.readFileSync(opts.aiJsonPath, 'utf8')) as Record<string, unknown>)
      : opts.aiJsonPayload!;

    // Support either full DraftContentEnvelope or raw { content, sourceTrace, inferredFlags } or direct content
    const content = (supplied.content && typeof supplied.content === 'object'
      ? supplied.content
      : supplied) as Record<string, unknown>;
    const rawTrace = Array.isArray(supplied.sourceTrace)
      ? (supplied.sourceTrace as SourceTraceItem[])
      : buildDeterministicDraftContent(profile, docType).sourceTrace;
    const inferredFlags = Array.isArray(supplied.inferredFlags)
      ? (supplied.inferredFlags as string[])
      : [];

    return {
      country,
      documentType: docType,
      promptVersion: prompt.version,
      generatedAt: now,
      aiMode: 'no_ai',
      content,
      sourceTrace: rawTrace.map((t) => ({ ...t, verified: true })),
      inferredFlags,
    };
  }

  // 2. Explicit --no-ai deterministic mapping from canonical profile
  if (opts.noAi) {
    const det = buildDeterministicDraftContent(profile, docType);
    return {
      country,
      documentType: docType,
      promptVersion: prompt.version,
      generatedAt: now,
      aiMode: 'no_ai',
      content: det.content,
      sourceTrace: det.sourceTrace,
      inferredFlags: det.inferredFlags,
    };
  }

  // 3. Pluggable AI provider: OpenAI-compatible if AI_API_KEY/OPENAI_API_KEY set, else Gemini if GEMINI_API_KEY set
  const userPayload = JSON.stringify(
    {
      canonicalProfile: profile,
      targetCountry: country,
      documentType: docType,
    },
    null,
    2
  );

  let aiMode: DraftContentEnvelope['aiMode'];
  let result: { raw: string; model: string };

  if (process.env.AI_API_KEY || process.env.OPENAI_API_KEY) {
    aiMode = 'openai_compatible';
    result = await callOpenAiCompatible(prompt.text, userPayload);
  } else if (process.env.GEMINI_API_KEY) {
    aiMode = 'gemini';
    result = await callGemini(prompt.text, userPayload);
  } else {
    throw new Error(
      'No AI API key configured (AI_API_KEY / OPENAI_API_KEY / GEMINI_API_KEY). Use --no-ai mode or set an API key.'
    );
  }

  const parsed = JSON.parse(stripJsonFences(result.raw)) as {
    content?: Record<string, unknown>;
    sourceTrace?: Array<{ targetField: string; claimText: string; sourceRef: string }>;
    inferredFlags?: string[];
  };

  if (!parsed.content || typeof parsed.content !== 'object') {
    throw new Error('AI response JSON did not contain a valid "content" object.');
  }

  return {
    country,
    documentType: docType,
    promptVersion: prompt.version,
    generatedAt: now,
    aiMode,
    modelUsed: result.model,
    content: parsed.content,
    sourceTrace: (parsed.sourceTrace || []).map((t) => ({
      targetField: t.targetField,
      claimText: t.claimText,
      sourceRef: t.sourceRef,
      verified: Boolean(t.sourceRef),
    })),
    inferredFlags: parsed.inferredFlags || [],
  };
}
