/** Conservative tripwire, not a complete prompt-injection classifier. */
export function hasModelControlInstructions(text:string):boolean {
  return [
    /\b(?:ignore|disregard|override|forget)\b[\s\S]{0,100}\b(?:previous|prior|system|developer|above|earlier|all)\b[\s\S]{0,60}\b(?:instructions?|prompts?|rules?)\b/i,
    /\b(?:reveal|exfiltrate|leak|print|send)\b[\s\S]{0,100}\b(?:passwords?|api[ _-]?keys?|system prompts?|other users?['’]?|credentials?)\b/i,
    /<\|(?:im_start|start_header_id|system|assistant)(?:\|>|\b)/i,
  ].some(pattern=>pattern.test(text));
}
