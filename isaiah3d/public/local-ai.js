/* Isaiah 3D's own browser-run language model.
 * Model weights are downloaded once and cached by the browser. All inference runs on-device.
 * No prompts are sent to an AI API and no per-request AI credits are used.
 */
let generatorPromise = null;
let generator = null;
let backend = 'wasm';
const MODEL = 'onnx-community/Qwen2.5-0.5B-Instruct';

async function load(onProgress) {
  if (generator) return generator;
  if (!generatorPromise) generatorPromise = (async () => {
    const { pipeline, env } = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2');
    env.allowLocalModels = false;
    env.useBrowserCache = true;
    env.backends.onnx.wasm.numThreads = Math.max(1, Math.min(4, navigator.hardwareConcurrency || 2));
    const progress = (event) => {
      if (typeof onProgress === 'function') onProgress(event);
    };
    if (navigator.gpu) {
      try {
        backend = 'webgpu';
        generator = await pipeline('text-generation', MODEL, { dtype: 'q4f16', device: 'webgpu', progress_callback: progress });
        return generator;
      } catch (error) {
        console.warn('Isaiah 3D local AI WebGPU fallback:', error);
        generator = null;
      }
    }
    backend = 'wasm';
    generator = await pipeline('text-generation', MODEL, { dtype: 'q4', device: 'wasm', progress_callback: progress });
    return generator;
  })().catch((error) => {
    generatorPromise = null;
    throw error;
  });
  return generatorPromise;
}

function extractText(result) {
  const item = Array.isArray(result) ? result[0] : result;
  const generated = item?.generated_text;
  if (Array.isArray(generated)) return String(generated[generated.length - 1]?.content || '');
  return String(generated || item?.text || '');
}

async function generate(system, user, maxTokens = 180, onProgress) {
  const model = await load(onProgress);
  const result = await model([
    { role: 'system', content: system },
    { role: 'user', content: user }
  ], { max_new_tokens: maxTokens, do_sample: false, temperature: 0.1 });
  return extractText(result).trim();
}

async function normalize(text, onProgress) {
  const original = String(text || '').normalize('NFKC').slice(0, 900).trim();
  if (!original) return original;
  try {
    const answer = await generate(
      'You are the language-understanding engine inside Isaiah 3D, a 3D-print store. Convert the user request into clear English for the store search and design assistant. Understand languages, regional dialects, accents as represented in speech transcription, slang, misspellings and informal grammar. Preserve exact meaning, negation, quantities, prices, dimensions, units, colours, names, model/character names, materials, and relationships/actions such as holding, eating, riding, wearing, fighting and flying. Do not answer the request or add details. Return only the normalized request.',
      original, 160, onProgress
    );
    return answer || original;
  } catch (error) {
    console.warn('Isaiah 3D local AI normalization unavailable:', error);
    return original;
  }
}

async function translate(text, locale, onProgress) {
  const value = String(text || '');
  const code = String(locale || 'en-US').split('-')[0].toLowerCase();
  if (!value || code === 'en') return value;
  const languageNames = {
    es:'Spanish',fr:'French',de:'German',it:'Italian',pt:'Portuguese',ja:'Japanese',zh:'Chinese',
    nl:'Dutch',hi:'Hindi',ar:'Arabic',ko:'Korean',ru:'Russian',pl:'Polish',uk:'Ukrainian',
    tr:'Turkish',el:'Greek',sv:'Swedish',da:'Danish',nb:'Norwegian',no:'Norwegian',fi:'Finnish',
    cs:'Czech',ro:'Romanian',hu:'Hungarian',th:'Thai',vi:'Vietnamese',id:'Indonesian',ms:'Malay',
    fil:'Filipino',bn:'Bengali',ur:'Urdu',fa:'Persian',he:'Hebrew',sw:'Swahili',ta:'Tamil',
    te:'Telugu',mr:'Marathi'
  };
  try {
    return await generate(
      'You are the translator built into Isaiah 3D. Translate the supplied assistant reply naturally into ' + (languageNames[code] || locale) + '. Preserve all product names, model names, URLs, numbers, prices, measurements, material names, and factual meaning. Do not add explanations. Return only the translation.',
      value.slice(0, 1800), 260, onProgress
    ) || value;
  } catch (error) {
    console.warn('Isaiah 3D local AI translation unavailable:', error);
    return value;
  }
}

export async function getLocalAI(onProgress) {
  await load(onProgress);
  return { normalize, translate, backend, model: MODEL };
}
