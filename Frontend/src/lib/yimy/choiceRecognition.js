// Keep in sync with backend/ai/choices.py. Only whole replies can match locally.
const normalize = value => value.normalize("NFKC").toLowerCase().replace(/\s+/gu, "");
const numeric = key => /^\p{Nd}+$/u.test(key);
const aliases = option => Array.isArray(option.aliases) ? option.aliases : [];

function phrases(config, option) {
  return [
    ...(config.matchLabels !== false ? [option.label] : []),
    ...(config.matchAliases !== false ? aliases(option) : []),
  ];
}

export function localChoice(config, options, reply) {
  const key = normalize(reply);
  if (!key) return {};
  if (numeric(key)) return { option:options.find((_, i) => String(i + 1) === key), via:"number" };
  const matches = options.filter(o => phrases(config, o).some(word => normalize(word) === key));
  if (matches.length === 1) {
    const option = matches[0];
    const via = config.matchLabels !== false && normalize(option.label) === key ? "label" : "alias";
    return { option, via };
  }
  return { tryAI: !matches.length && !!config.aiIntent && [...reply.trim()].length <= 2000 };
}

export function recognitionIssue(config, aiAvailable) {
  const options = config.options || [];
  if (config.aiIntent && !aiAvailable) return "Enable workspace AI access or turn off AI choice recognition.";
  if (config.aiIntent && options.length > 30) return "AI choice recognition supports up to 30 options.";
  const owners = new Map();
  const ids = new Set();
  for (const [i, option] of options.entries()) {
    if (!option.label?.trim() || !option.id || ids.has(option.id)) return "Give each option a label and a unique ID.";
    ids.add(option.id);
    if (aliases(option).length > 20 || aliases(option).some(a => [...a.trim()].length > 100))
      return "Use up to 20 aliases per option, each up to 100 characters.";
    if (config.aiIntent && ([...option.label].length > 150 || option.label.includes("{{")))
      return "For AI recognition, use static option labels up to 150 characters.";
    for (const word of phrases(config, option)) {
      const key = normalize(word);
      if (!key) continue;
      if (numeric(key) && key !== String(i + 1)) return "Numbers are reserved for the displayed option order.";
      if (owners.has(key) && owners.get(key) !== i + 1)
        return "Options " + owners.get(key) + " and " + (i + 1) + " share a label or alias. Use distinct replies.";
      owners.set(key, i + 1);
    }
  }
  return "";
}
