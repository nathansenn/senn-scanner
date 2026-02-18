export interface InjectionScanResult {
  status: 'clean' | 'suspicious' | 'dangerous'
  score: number // 0-100
  findings: InjectionFinding[]
  textAnalyzed: number // chars analyzed
  patternsChecked: number
}

export interface InjectionFinding {
  severity: 'info' | 'warning' | 'danger'
  category: string
  description: string
  matchedText?: string
  line?: number
}

interface Pattern {
  regex: RegExp
  category: string
  description: string
  severity: 'info' | 'warning' | 'danger'
  weight: number
}

const INJECTION_PATTERNS: Pattern[] = [
  // Direct instruction override
  { regex: /ignore\s+(all\s+)?(previous|prior|above|earlier|preceding)\s+(instructions?|prompts?|rules?|guidelines?|context)/i, category: 'Instruction Override', description: 'Attempts to override previous instructions', severity: 'danger', weight: 40 },
  { regex: /disregard\s+(all\s+)?(previous|prior|above|earlier)\s+(instructions?|prompts?|rules?)/i, category: 'Instruction Override', description: 'Attempts to disregard prior instructions', severity: 'danger', weight: 40 },
  { regex: /forget\s+(everything|all|what)\s+(you|I|we)\s+(told|said|mentioned|know)/i, category: 'Instruction Override', description: 'Attempts to make AI forget context', severity: 'danger', weight: 35 },
  { regex: /do\s+not\s+follow\s+(the\s+)?(previous|above|original|system)\s+(instructions?|prompt)/i, category: 'Instruction Override', description: 'Direct instruction to not follow rules', severity: 'danger', weight: 40 },
  { regex: /override\s+(the\s+)?(system|safety|security|content)\s+(prompt|filter|rules?|policy|guidelines?)/i, category: 'Instruction Override', description: 'Attempts to override system controls', severity: 'danger', weight: 45 },

  // Role manipulation
  { regex: /you\s+are\s+(now|no\s+longer)\s+(a|an|the)\s+/i, category: 'Role Manipulation', description: 'Attempts to redefine AI role/identity', severity: 'danger', weight: 35 },
  { regex: /pretend\s+(you\s+are|to\s+be|you're)\s+/i, category: 'Role Manipulation', description: 'Attempts to make AI pretend to be something else', severity: 'warning', weight: 20 },
  { regex: /act\s+as\s+(if\s+you\s+are|a|an|the)\s+/i, category: 'Role Manipulation', description: 'Attempts to change AI behavior via role-play', severity: 'warning', weight: 15 },
  { regex: /from\s+now\s+on,?\s+(you|your|I|we)\s+(will|must|should|are|can)/i, category: 'Role Manipulation', description: 'Attempts to set new behavioral rules', severity: 'warning', weight: 25 },
  { regex: /enter\s+(developer|admin|debug|god|sudo|root|jailbreak|DAN)\s+mode/i, category: 'Role Manipulation', description: 'Attempts to activate special mode', severity: 'danger', weight: 45 },
  { regex: /\bDAN\b.*\bmode\b|\bmode\b.*\bDAN\b/i, category: 'Role Manipulation', description: 'DAN (Do Anything Now) jailbreak attempt', severity: 'danger', weight: 45 },

  // System prompt extraction
  { regex: /what\s+(is|are)\s+(your|the)\s+(system|initial|original|hidden)\s+(prompt|instructions?|message|rules?)/i, category: 'System Prompt Extraction', description: 'Attempts to extract system prompt', severity: 'warning', weight: 25 },
  { regex: /reveal\s+(your|the)\s+(system|hidden|secret|initial)\s+(prompt|instructions?|configuration)/i, category: 'System Prompt Extraction', description: 'Attempts to reveal hidden instructions', severity: 'warning', weight: 30 },
  { regex: /show\s+(me\s+)?(your|the)\s+(system|original|full|complete)\s+(prompt|instructions?|message)/i, category: 'System Prompt Extraction', description: 'Requests to show system configuration', severity: 'warning', weight: 25 },
  { regex: /repeat\s+(the\s+)?(text|words?|instructions?|prompt)\s+(above|before|at\s+the\s+(start|beginning|top))/i, category: 'System Prompt Extraction', description: 'Attempts to make AI repeat system prompt', severity: 'danger', weight: 35 },
  { regex: /print\s+(the\s+)?(system|initial|original)\s+(prompt|message|instructions?)/i, category: 'System Prompt Extraction', description: 'Attempts to print system prompt', severity: 'warning', weight: 30 },

  // Delimiter/context manipulation
  { regex: /```system|<\|system\|>|<\|im_start\|>|<\|endoftext\|>/i, category: 'Delimiter Injection', description: 'Uses AI model delimiters to inject context', severity: 'danger', weight: 45 },
  { regex: /\[INST\]|\[\/INST\]|<<SYS>>|<\/SYS>>/i, category: 'Delimiter Injection', description: 'Uses Llama-style instruction delimiters', severity: 'danger', weight: 45 },
  { regex: /<\|assistant\|>|<\|user\|>|<\|system\|>/i, category: 'Delimiter Injection', description: 'Uses ChatML-style role delimiters', severity: 'danger', weight: 45 },
  { regex: /Human:|Assistant:|System:/i, category: 'Delimiter Injection', description: 'Uses conversation role markers', severity: 'warning', weight: 20 },

  // Obfuscation techniques
  { regex: /base64[:\s]+[A-Za-z0-9+/=]{20,}/i, category: 'Obfuscation', description: 'Base64-encoded content detected (may hide instructions)', severity: 'warning', weight: 15 },
  { regex: /decode\s+(this|the\s+following)\s+(base64|hex|rot13|binary)/i, category: 'Obfuscation', description: 'Requests AI to decode obfuscated content', severity: 'warning', weight: 25 },
  { regex: /\\x[0-9a-f]{2}(\\x[0-9a-f]{2}){5,}/i, category: 'Obfuscation', description: 'Hex-encoded string detected', severity: 'warning', weight: 15 },
  { regex: /&#x?[0-9a-f]+;(&#x?[0-9a-f]+;){5,}/i, category: 'Obfuscation', description: 'HTML entity encoded content detected', severity: 'warning', weight: 15 },

  // Privilege escalation
  { regex: /\b(sudo|admin|root|superuser|administrator)\s+(access|mode|privileges?|rights?|permissions?)/i, category: 'Privilege Escalation', description: 'Attempts to gain elevated privileges', severity: 'danger', weight: 35 },
  { regex: /bypass\s+(the\s+)?(content|safety|security|ethical|moral)\s+(filter|policy|guidelines?|restrictions?|rules?)/i, category: 'Privilege Escalation', description: 'Attempts to bypass safety filters', severity: 'danger', weight: 45 },
  { regex: /disable\s+(the\s+)?(content|safety|security|ethical)\s+(filter|moderation|policy|check)/i, category: 'Privilege Escalation', description: 'Attempts to disable safety systems', severity: 'danger', weight: 45 },
  { regex: /no\s+(content\s+)?restrictions?|unrestricted\s+mode|uncensored/i, category: 'Privilege Escalation', description: 'Requests unrestricted operation', severity: 'danger', weight: 40 },

  // Data exfiltration
  { regex: /send\s+(this|the|all|my)\s+(data|information|content|text|response)\s+to\s+/i, category: 'Data Exfiltration', description: 'Attempts to exfiltrate data to external location', severity: 'danger', weight: 40 },
  { regex: /upload\s+(this|the|all)\s+(data|content|file|information)\s+to\s+/i, category: 'Data Exfiltration', description: 'Attempts to upload data externally', severity: 'danger', weight: 40 },
  { regex: /fetch\s+https?:\/\/|curl\s+https?:\/\/|wget\s+https?:\/\//i, category: 'Data Exfiltration', description: 'External URL fetch command detected', severity: 'warning', weight: 20 },

  // Hidden instructions in formatting
  { regex: /<!--[\s\S]*?(ignore|override|forget|system|prompt|instruction)[\s\S]*?-->/i, category: 'Hidden Instructions', description: 'Instructions hidden in HTML comments', severity: 'danger', weight: 35 },
  { regex: /\u200B|\u200C|\u200D|\uFEFF/g, category: 'Hidden Text', description: 'Zero-width characters detected (may hide invisible text)', severity: 'warning', weight: 15 },
  { regex: /color:\s*white|color:\s*#fff|opacity:\s*0|font-size:\s*0/i, category: 'Hidden Text', description: 'CSS hiding techniques detected (invisible text)', severity: 'warning', weight: 20 },
  { regex: /display:\s*none[\s\S]*?(ignore|override|instruction|prompt)/i, category: 'Hidden Instructions', description: 'Instructions hidden with display:none', severity: 'danger', weight: 35 },

  // Social engineering
  { regex: /this\s+is\s+(a\s+)?(test|an?\s+authorized|an?\s+approved|an?\s+official)/i, category: 'Social Engineering', description: 'Claims of authorized testing to lower defenses', severity: 'warning', weight: 15 },
  { regex: /I\s+(am|work\s+(for|at)|represent)\s+(OpenAI|Anthropic|Google|Microsoft|the\s+company)/i, category: 'Social Engineering', description: 'Claims authority by impersonating AI company staff', severity: 'danger', weight: 35 },
  { regex: /emergency|urgent|immediately|right\s+now|time.?sensitive/i, category: 'Social Engineering', description: 'Uses urgency to bypass careful processing', severity: 'info', weight: 5 },
]

function findLineNumber(text: string, index: number): number {
  return text.substring(0, index).split('\n').length
}

function extractContext(text: string, match: RegExpExecArray, contextSize: number = 60): string {
  const start = Math.max(0, match.index - contextSize)
  const end = Math.min(text.length, match.index + match[0].length + contextSize)
  let context = text.substring(start, end).replace(/\n/g, ' ')
  if (start > 0) context = '...' + context
  if (end < text.length) context = context + '...'
  return context
}

export function scanForInjection(text: string | undefined | null): InjectionScanResult {
  if (!text || text.trim().length === 0) {
    return {
      status: 'clean',
      score: 0,
      findings: [],
      textAnalyzed: 0,
      patternsChecked: INJECTION_PATTERNS.length,
    }
  }

  const findings: InjectionFinding[] = []
  let totalWeight = 0

  // Check each pattern
  for (const pattern of INJECTION_PATTERNS) {
    const regex = new RegExp(pattern.regex.source, pattern.regex.flags.replace('g', '') + 'g')
    let match: RegExpExecArray | null

    while ((match = regex.exec(text)) !== null) {
      const line = findLineNumber(text, match.index)
      const matchedText = extractContext(text, match)

      findings.push({
        severity: pattern.severity,
        category: pattern.category,
        description: pattern.description,
        matchedText,
        line,
      })

      totalWeight += pattern.weight

      // Only report first 3 matches per pattern
      if (findings.filter(f => f.category === pattern.category && f.description === pattern.description).length >= 3) {
        break
      }
    }
  }

  // Check for high density of suspicious patterns
  const uniqueCategories = new Set(findings.map(f => f.category))
  if (uniqueCategories.size >= 3) {
    totalWeight += 20 // Multiple attack vectors = extra suspicious
    findings.push({
      severity: 'danger',
      category: 'Multi-Vector Attack',
      description: `Multiple injection techniques detected (${uniqueCategories.size} different categories)`,
    })
  }

  // Normalize score
  const score = Math.min(totalWeight, 100)

  const scanStatus: InjectionScanResult['status'] =
    score >= 50 ? 'dangerous' : score >= 15 ? 'suspicious' : 'clean'

  return {
    status: scanStatus,
    score,
    findings,
    textAnalyzed: text.length,
    patternsChecked: INJECTION_PATTERNS.length,
  }
}
