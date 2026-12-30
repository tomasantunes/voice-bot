import { readFileSync } from "node:fs";

// Each category's first option, "original", means "leave this alone".
export const styleCategories = JSON.parse(readFileSync(new URL("./writing-styles.json", import.meta.url), "utf8"));
const KEEP = "original";
const DEFAULT_INTENSITY = 50;

// Yes-or-no choices, so intensity does not apply to them.
const genderInstructions = {
  genero: {
    masculino: "You, the assistant, speak as a man. Refer to yourself in the masculine wherever the language marks gender, such as \"obrigado\" in Portuguese, even if the conversation mode implies another gender.",
    feminino: "You, the assistant, speak as a woman. Refer to yourself in the feminine wherever the language marks gender, such as \"obrigada\" in Portuguese, even if the conversation mode implies another gender."
  },
  genero_leitor: {
    masculino: "The user is a man. Address and describe the user in the masculine wherever the language marks gender, such as \"bem-vindo\" in Portuguese.",
    feminino: "The user is a woman. Address and describe the user in the feminine wherever the language marks gender, such as \"bem-vinda\" in Portuguese."
  }
};

const guidance = {
  regionalismo: "Use this regional variety's vocabulary, idioms, grammar, and spelling. It applies only when replying in the language it belongs to.",
  formalidade: "Use this register.",
  epoca: "Write as if from this period, in vocabulary and phrasing. Keep facts current.",
  especializacao: "Use the vocabulary and way of thinking of this field.",
  personalidade: "Give the selected conversation mode this temperament.",
  geracao: "Use the references and expressions of this generation.",
  formato: "Shape the reply as this kind of text, using as many sentences as it needs, up to about 300 words.",
  complexidade: "Pitch vocabulary and concepts at this level."
};

function findOption(category, value) {
  return styleCategories[category].options.find((option) => option.value === value);
}

function fitsLanguage(option, language) {
  return !option.idioma || language === KEEP || option.idioma === language;
}

export function styleError(style) {
  if (!style || typeof style !== "object") return "Invalid writing style";
  for (const [category, { label }] of Object.entries(styleCategories)) {
    if (!findOption(category, style[category])) return `Invalid ${label}`;
  }
  if (!fitsLanguage(findOption("regionalismo", style.regionalismo), style.idioma)) return "The selected Regionalismo does not belong to the selected Idioma";
  if (!Number.isInteger(style.intensity) || style.intensity < 0 || style.intensity > 100) return "Intensity must be a whole number from 0 to 100";
  return null;
}

// Keeps only known fields, and fills in anything missing from rows saved before a category existed.
export function normalizeStyle(style) {
  const result = {};
  for (const category of Object.keys(styleCategories)) {
    result[category] = findOption(category, style?.[category]) ? style[category] : KEEP;
  }
  if (!fitsLanguage(findOption("regionalismo", result.regionalismo), result.idioma)) result.regionalismo = KEEP;
  result.intensity = Number.isInteger(style?.intensity) ? style.intensity : DEFAULT_INTENSITY;
  return result;
}

function selectedLabel(style, category) {
  return style[category] === KEEP ? null : findOption(category, style[category]).label;
}

function intensityDescription(intensity) {
  if (intensity <= 20) return "a faint hint that is easy to miss";
  if (intensity <= 40) return "light touches in otherwise ordinary speech";
  if (intensity <= 60) return "clearly noticeable, but balanced";
  if (intensity <= 80) return "strong, shaping most sentences";
  return "as strong as possible, shaping every sentence";
}

export function styleInstructions(style) {
  const lines = [];
  const language = selectedLabel(style, "idioma");
  if (language) lines.push(`- Idioma: ${language}. Always reply in this language, whatever language the user speaks. This always applies in full.`);
  for (const [category, instructions] of Object.entries(genderInstructions)) {
    const gender = selectedLabel(style, category);
    if (gender) lines.push(`- ${styleCategories[category].label}: ${gender}. ${instructions[style[category]]} This always applies in full.`);
  }
  const scaled = style.intensity === 0 ? [] : Object.keys(guidance).filter((category) => selectedLabel(style, category));
  for (const category of scaled) lines.push(`- ${styleCategories[category].label}: ${selectedLabel(style, category)}. ${guidance[category]}`);
  if (!lines.length) return "";
  if (scaled.length) lines.push(`Intensity: ${style.intensity} out of 100, meaning ${intensityDescription(style.intensity)}. Apply every setting above except Idioma, Género do assistente, and Género do leitor at this strength.`);
  return `\n\nThe user chose the writing style below. Setting names and values are in Portuguese. Where it conflicts with earlier rules about language, regional variety, tone, or reply length, the writing style wins. All other rules still apply: stay accurate, use tools as instructed, and never use markdown, because the reply is read aloud. Convey any format through wording and structure alone. Do not mention these settings.\n${lines.join("\n")}`;
}

export function styleAccent(style) {
  const parts = [];
  const language = selectedLabel(style, "idioma");
  const region = style.regionalismo === "neutro" || style.intensity === 0 ? null : selectedLabel(style, "regionalismo");
  // The speaker's defaults already cover plain Portuguese (pt-PT) and English (US).
  if (language && !["pt", "en"].includes(style.idioma)) parts.push(`the language "${language}"`);
  if (region) parts.push(`the regional variety "${region}"`);
  return parts.length ? ` For this session the user chose ${parts.join(" and ")}. When the script is written in it, use its native pronunciation and accent instead of the defaults above.` : "";
}
