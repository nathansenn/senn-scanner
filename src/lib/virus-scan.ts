export interface VirusScanResult {
  status: 'clean' | 'suspicious' | 'dangerous'
  score: number // 0-100, higher = more dangerous
  findings: Finding[]
  fileTypeVerified: boolean
  magicBytesMatch: boolean
  detectedType: string | null
}

export interface Finding {
  severity: 'info' | 'warning' | 'danger'
  category: string
  description: string
}

// Magic bytes for common file types
const MAGIC_BYTES: Record<string, { bytes: number[]; offset?: number }[]> = {
  'image/jpeg': [{ bytes: [0xFF, 0xD8, 0xFF] }],
  'image/png': [{ bytes: [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A] }],
  'image/gif': [{ bytes: [0x47, 0x49, 0x46, 0x38] }],
  'image/webp': [{ bytes: [0x52, 0x49, 0x46, 0x46], }, { bytes: [0x57, 0x45, 0x42, 0x50], offset: 8 }],
  'image/bmp': [{ bytes: [0x42, 0x4D] }],
  'image/tiff': [{ bytes: [0x49, 0x49, 0x2A, 0x00] }, { bytes: [0x4D, 0x4D, 0x00, 0x2A] }],
  'application/pdf': [{ bytes: [0x25, 0x50, 0x44, 0x46] }], // %PDF
  'application/zip': [{ bytes: [0x50, 0x4B, 0x03, 0x04] }],
  'application/gzip': [{ bytes: [0x1F, 0x8B] }],
  'application/x-rar': [{ bytes: [0x52, 0x61, 0x72, 0x21] }],
  'application/x-7z': [{ bytes: [0x37, 0x7A, 0xBC, 0xAF, 0x27, 0x1C] }],
  'application/msword': [{ bytes: [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1] }], // OLE2
  'application/vnd.openxmlformats': [{ bytes: [0x50, 0x4B, 0x03, 0x04] }], // ZIP-based
}

// Suspicious patterns in binary files
const SUSPICIOUS_STRINGS = [
  { pattern: /\x00<script/i, desc: 'Embedded script tag in binary', severity: 'danger' as const },
  { pattern: /eval\s*\(/i, desc: 'JavaScript eval() call detected', severity: 'warning' as const },
  { pattern: /powershell/i, desc: 'PowerShell reference detected', severity: 'warning' as const },
  { pattern: /cmd\.exe/i, desc: 'Windows command shell reference', severity: 'warning' as const },
  { pattern: /\/bin\/sh/i, desc: 'Unix shell reference', severity: 'warning' as const },
  { pattern: /\/bin\/bash/i, desc: 'Bash shell reference', severity: 'warning' as const },
  { pattern: /WScript\.Shell/i, desc: 'Windows Script Host reference', severity: 'danger' as const },
  { pattern: /ActiveXObject/i, desc: 'ActiveX object creation', severity: 'danger' as const },
  { pattern: /CreateObject/i, desc: 'COM object creation', severity: 'warning' as const },
  { pattern: /HKEY_LOCAL_MACHINE/i, desc: 'Windows registry access', severity: 'warning' as const },
  { pattern: /HKEY_CURRENT_USER/i, desc: 'Windows registry access', severity: 'warning' as const },
  { pattern: /AutoOpen|AutoExec|Document_Open/i, desc: 'Office macro auto-execution', severity: 'danger' as const },
  { pattern: /\.Run\s*"/i, desc: 'Shell execution command', severity: 'danger' as const },
  { pattern: /base64_decode/i, desc: 'Base64 decode function (PHP)', severity: 'warning' as const },
  { pattern: /fromCharCode/i, desc: 'Character code obfuscation', severity: 'warning' as const },
  { pattern: /document\.write/i, desc: 'DOM write detected', severity: 'info' as const },
  { pattern: /XMLHttpRequest|fetch\s*\(/i, desc: 'Network request detected', severity: 'info' as const },
]

// Known malicious file extensions disguised
const DANGEROUS_DOUBLE_EXTENSIONS = [
  /\.(jpg|png|pdf|doc|txt)\.(exe|bat|cmd|scr|pif|com|vbs|js|wsf|msi)$/i,
  /\.(exe|bat|cmd|scr|pif|com|vbs|js|wsf|msi)$/i,
]

function checkMagicBytes(data: Uint8Array, claimedMime: string): { match: boolean; detectedType: string | null } {
  for (const [mime, signatures] of Object.entries(MAGIC_BYTES)) {
    for (const sig of signatures) {
      const offset = sig.offset || 0
      if (data.length < offset + sig.bytes.length) continue
      const matches = sig.bytes.every((b, i) => data[offset + i] === b)
      if (matches) {
        // Check if it matches claimed type
        if (claimedMime.startsWith(mime) || mime.startsWith(claimedMime.split(';')[0])) {
          return { match: true, detectedType: mime }
        }
        // ZIP-based formats (docx, xlsx, etc.) all share ZIP magic bytes
        if (mime === 'application/zip' && (
          claimedMime.includes('openxmlformats') ||
          claimedMime.includes('zip') ||
          claimedMime.includes('epub')
        )) {
          return { match: true, detectedType: claimedMime }
        }
        if (mime === 'application/vnd.openxmlformats' && claimedMime.includes('openxmlformats')) {
          return { match: true, detectedType: claimedMime }
        }
        // OLE2 covers doc, xls, ppt
        if (mime === 'application/msword' && (
          claimedMime.includes('msword') ||
          claimedMime.includes('ms-excel') ||
          claimedMime.includes('ms-powerpoint') ||
          claimedMime.includes('application/vnd.ms-')
        )) {
          return { match: true, detectedType: claimedMime }
        }
        return { match: false, detectedType: mime }
      }
    }
  }
  // No magic bytes found - could be text-based
  if (claimedMime.startsWith('text/') || claimedMime === 'application/json') {
    return { match: true, detectedType: claimedMime }
  }
  return { match: false, detectedType: null }
}

function scanContent(data: Uint8Array): Finding[] {
  const findings: Finding[] = []
  // Convert to string for pattern matching (handle binary gracefully)
  const text = new TextDecoder('utf-8', { fatal: false }).decode(data.slice(0, 500000)) // First 500KB

  for (const { pattern, desc, severity } of SUSPICIOUS_STRINGS) {
    if (pattern.test(text)) {
      findings.push({ severity, category: 'Suspicious Content', description: desc })
    }
  }

  return findings
}

function checkFileName(fileName: string): Finding[] {
  const findings: Finding[] = []

  for (const pattern of DANGEROUS_DOUBLE_EXTENSIONS) {
    if (pattern.test(fileName)) {
      findings.push({
        severity: 'danger',
        category: 'Dangerous Extension',
        description: `Suspicious file extension: ${fileName}`,
      })
    }
  }

  // Check for very long filenames (buffer overflow attempts)
  if (fileName.length > 255) {
    findings.push({
      severity: 'warning',
      category: 'Suspicious Filename',
      description: 'Unusually long filename detected',
    })
  }

  // Check for null bytes in filename
  if (fileName.includes('\x00')) {
    findings.push({
      severity: 'danger',
      category: 'Null Byte Attack',
      description: 'Null byte detected in filename - possible path traversal attack',
    })
  }

  // Unicode tricks
  if (/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/.test(fileName)) {
    findings.push({
      severity: 'danger',
      category: 'Unicode Trick',
      description: 'Bidirectional unicode characters in filename - possible extension spoofing',
    })
  }

  return findings
}

function checkFileSize(size: number, mimeType: string): Finding[] {
  const findings: Finding[] = []

  // Suspiciously large image
  if (mimeType.startsWith('image/') && size > 50 * 1024 * 1024) {
    findings.push({
      severity: 'warning',
      category: 'Unusual Size',
      description: 'Image file is unusually large (>50MB) - may contain embedded data',
    })
  }

  // Zero-byte file
  if (size === 0) {
    findings.push({
      severity: 'info',
      category: 'Empty File',
      description: 'File is empty (0 bytes)',
    })
  }

  return findings
}

export function scanFile(
  data: ArrayBuffer,
  fileName: string,
  mimeType: string
): VirusScanResult {
  const uint8 = new Uint8Array(data)
  const findings: Finding[] = []

  // 1. Check magic bytes
  const { match: magicMatch, detectedType } = checkMagicBytes(uint8, mimeType)

  if (!magicMatch && detectedType) {
    findings.push({
      severity: 'danger',
      category: 'Type Mismatch',
      description: `File claims to be ${mimeType} but magic bytes indicate ${detectedType}. Possible disguised file!`,
    })
  } else if (!magicMatch && !detectedType) {
    findings.push({
      severity: 'info',
      category: 'Unknown Type',
      description: 'Could not verify file type from magic bytes',
    })
  }

  // 2. Check filename
  findings.push(...checkFileName(fileName))

  // 3. Check file size
  findings.push(...checkFileSize(data.byteLength, mimeType))

  // 4. Scan content for suspicious patterns
  findings.push(...scanContent(uint8))

  // 5. Check for embedded executables in non-executable files
  if (!mimeType.includes('executable') && !mimeType.includes('x-msdownload')) {
    const mzHeader = uint8[0] === 0x4D && uint8[1] === 0x5A // MZ header
    const elfHeader = uint8[0] === 0x7F && uint8[1] === 0x45 && uint8[2] === 0x4C && uint8[3] === 0x46
    if (mzHeader) {
      findings.push({
        severity: 'danger',
        category: 'Hidden Executable',
        description: 'Windows PE executable header (MZ) found in non-executable file!',
      })
    }
    if (elfHeader) {
      findings.push({
        severity: 'danger',
        category: 'Hidden Executable',
        description: 'Linux ELF executable header found in non-executable file!',
      })
    }
  }

  // Calculate score
  let score = 0
  for (const f of findings) {
    if (f.severity === 'danger') score += 30
    else if (f.severity === 'warning') score += 10
    else score += 2
  }
  score = Math.min(score, 100)

  const scanStatus: VirusScanResult['status'] =
    score >= 50 ? 'dangerous' : score >= 15 ? 'suspicious' : 'clean'

  return {
    status: scanStatus,
    score,
    findings,
    fileTypeVerified: magicMatch,
    magicBytesMatch: magicMatch,
    detectedType,
  }
}
