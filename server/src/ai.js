// Thin wrapper around Amazon Bedrock's Converse API.
//
// Turned on by setting BEDROCK_MODEL_ID, for example the EU inference profile
// for Claude Haiku 4.5, which can be called from eu-north-1 (Stockholm):
//   BEDROCK_MODEL_ID=eu.anthropic.claude-haiku-4-5-20251001-v1:0
// The ECS task role needs bedrock:InvokeModel (see infra/ecs-bedrock-policy.json).
// Credentials come from the task role automatically; nothing is stored in code.

const TIMEOUT_MS = 25000;

function createAi({
  modelId = process.env.BEDROCK_MODEL_ID,
  region = process.env.BEDROCK_REGION || process.env.AWS_REGION || 'eu-north-1',
  client,
} = {}) {
  let bedrock = client;

  function getClient() {
    if (!bedrock) {
      // Loaded on first use so the API starts fast and works without the SDK configured.
      const { BedrockRuntimeClient } = require('@aws-sdk/client-bedrock-runtime');
      bedrock = new BedrockRuntimeClient({ region });
    }
    return bedrock;
  }

  return {
    enabled: Boolean(modelId),
    model: modelId || null,

    // Sends one prompt, returns the model's text reply.
    async complete({ system, prompt, maxTokens = 600, temperature = 0.3 }) {
      if (!modelId) throw Object.assign(new Error('AI assistant is not configured'), { status: 503 });
      const { ConverseCommand } = require('@aws-sdk/client-bedrock-runtime');
      const started = Date.now();
      try {
        const out = await getClient().send(
          new ConverseCommand({
            modelId,
            system: [{ text: system }],
            messages: [{ role: 'user', content: [{ text: prompt }] }],
            inferenceConfig: { maxTokens, temperature },
          }),
          { abortSignal: AbortSignal.timeout(TIMEOUT_MS) }
        );
        const text = (out.output?.message?.content || []).map((c) => c.text || '').join('').trim();
        console.log(JSON.stringify({
          level: 'info', msg: 'bedrock call', model: modelId, ms: Date.now() - started,
          inputTokens: out.usage?.inputTokens, outputTokens: out.usage?.outputTokens,
        }));
        return text;
      } catch (err) {
        console.error(JSON.stringify({ level: 'error', msg: 'bedrock call failed', error: err.name, detail: err.message }));
        const friendly =
          err.name === 'AccessDeniedException'
            ? 'The AI assistant is not allowed to call Bedrock yet (check the task role and model access).'
            : 'The AI assistant is unavailable right now. Please try again.';
        throw Object.assign(new Error(friendly), { status: 503 });
      }
    },
  };
}

// Models sometimes wrap JSON in prose or ``` fences; pull out the first array.
function extractJsonArray(text) {
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start < 0 || end <= start) return [];
  try {
    const parsed = JSON.parse(text.slice(start, end + 1));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

module.exports = { createAi, extractJsonArray };
