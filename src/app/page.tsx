'use client'

import { useState, useCallback, useRef } from 'react'

interface ScanResults {
  metadata: {
    fileName: string
    fileSize: number
    fileSizeFormatted: string
    mimeType: string
    extension: string
    hashes: { md5: string; sha1: string; sha256: string }
    imageMetadata?: Record<string, unknown>
    pdfMetadata?: Record<string, unknown>
    textContent?: string
  }
  virusScan: {
    status: 'clean' | 'suspicious' | 'dangerous'
    score: number
    findings: { severity: string; category: string; description: string }[]
    fileTypeVerified: boolean
    magicBytesMatch: boolean
    detectedType: string | null
  }
  injectionScan: {
    status: 'clean' | 'suspicious' | 'dangerous'
    score: number
    findings: { severity: string; category: string; description: string; matchedText?: string; line?: number }[]
    textAnalyzed: number
    patternsChecked: number
  }
  scannedAt: string
}

type TabId = 'metadata' | 'virus' | 'injection'

export default function Home() {
  const [results, setResults] = useState<ScanResults | null>(null)
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [activeTab, setActiveTab] = useState<TabId>('metadata')
  const [fileName, setFileName] = useState<string>('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleScan = useCallback(async (file: File) => {
    setScanning(true)
    setError(null)
    setResults(null)
    setFileName(file.name)

    try {
      const formData = new FormData()
      formData.append('file', file)

      const res = await fetch('/api/scan', { method: 'POST', body: formData })

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Unknown error' }))
        throw new Error(err.error || `HTTP ${res.status}`)
      }

      const data = await res.json()
      setResults(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Scan failed')
    } finally {
      setScanning(false)
    }
  }, [])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setDragActive(false)
    const file = e.dataTransfer.files?.[0]
    if (file) handleScan(file)
  }, [handleScan])

  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) handleScan(file)
  }, [handleScan])

  const overallStatus = results
    ? results.virusScan.status === 'dangerous' || results.injectionScan.status === 'dangerous'
      ? 'dangerous'
      : results.virusScan.status === 'suspicious' || results.injectionScan.status === 'suspicious'
        ? 'suspicious'
        : 'clean'
    : null

  return (
    <main className="min-h-screen p-4 md:p-8 max-w-5xl mx-auto">
      {/* Header */}
      <div className="text-center mb-8">
        <h1 className="text-3xl md:text-4xl font-bold mb-2">
          <span className="text-accent-light">SENN</span> Scanner
        </h1>
        <p className="text-sm text-gray-400">
          File Metadata &middot; Virus Detection &middot; AI Prompt Injection Analysis
        </p>
      </div>

      {/* Upload Zone */}
      <div
        className={`rounded-xl p-8 md:p-12 text-center cursor-pointer transition-all mb-8 ${
          dragActive ? 'upload-zone-active' : 'upload-zone-idle'
        }`}
        onDragOver={(e) => { e.preventDefault(); setDragActive(true) }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
      >
        <input
          ref={fileInputRef}
          type="file"
          onChange={handleFileChange}
          className="hidden"
          accept="*/*"
        />
        {scanning ? (
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-3 border-accent border-t-transparent rounded-full animate-spin" />
            <p className="text-gray-300">Scanning <span className="text-accent-light font-mono">{fileName}</span>...</p>
          </div>
        ) : (
          <>
            <div className="text-5xl mb-4 opacity-40">
              {dragActive ? '\u2B07' : '\uD83D\uDCC4'}
            </div>
            <p className="text-lg text-gray-300 mb-2">
              {dragActive ? 'Drop file to scan' : 'Drop a file here or click to upload'}
            </p>
            <p className="text-xs text-gray-500">
              Images, PDFs, documents, text files — up to 100MB
            </p>
          </>
        )}
      </div>

      {/* Error */}
      {error && (
        <div className="bg-red-900/30 border border-red-800 rounded-lg p-4 mb-6 fade-in">
          <p className="text-red-400 text-sm">{error}</p>
        </div>
      )}

      {/* Results */}
      {results && (
        <div className="fade-in">
          {/* Overall Status Banner */}
          <div className={`rounded-xl p-6 mb-6 flex items-center gap-4 border ${
            overallStatus === 'dangerous'
              ? 'bg-red-950/40 border-red-800'
              : overallStatus === 'suspicious'
                ? 'bg-yellow-950/40 border-yellow-800'
                : 'bg-emerald-950/40 border-emerald-800'
          }`}>
            <div className="relative w-16 h-16 flex-shrink-0">
              <svg className="w-16 h-16 -rotate-90" viewBox="0 0 100 100">
                <circle cx="50" cy="50" r="45" fill="none" stroke="#333" strokeWidth="6" />
                <circle
                  cx="50" cy="50" r="45" fill="none"
                  strokeWidth="6"
                  strokeLinecap="round"
                  className="score-ring"
                  stroke={overallStatus === 'dangerous' ? '#ef4444' : overallStatus === 'suspicious' ? '#f59e0b' : '#10b981'}
                  strokeDasharray="283"
                  strokeDashoffset={283 - (283 * Math.max(results.virusScan.score, results.injectionScan.score)) / 100}
                />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center text-sm font-bold">
                {Math.max(results.virusScan.score, results.injectionScan.score)}
              </div>
            </div>
            <div>
              <h2 className="text-xl font-bold flex items-center gap-2">
                {overallStatus === 'dangerous' && <span className="text-danger status-pulse">DANGEROUS</span>}
                {overallStatus === 'suspicious' && <span className="text-warning">SUSPICIOUS</span>}
                {overallStatus === 'clean' && <span className="text-success">CLEAN</span>}
              </h2>
              <p className="text-sm text-gray-400 mt-1">
                {results.metadata.fileName} &middot; {results.metadata.fileSizeFormatted} &middot; {results.metadata.mimeType}
              </p>
              <p className="text-xs text-gray-500 mt-1">
                Scanned {new Date(results.scannedAt).toLocaleString()}
              </p>
            </div>
          </div>

          {/* Hash Display */}
          <div className="bg-card border border-card-border rounded-lg p-4 mb-6">
            <h3 className="text-xs font-bold text-gray-400 uppercase mb-2">File Hashes</h3>
            <div className="space-y-1 font-mono text-xs">
              <div className="flex gap-2">
                <span className="text-gray-500 w-12">MD5</span>
                <span className="text-gray-300 break-all">{results.metadata.hashes.md5}</span>
              </div>
              <div className="flex gap-2">
                <span className="text-gray-500 w-12">SHA-1</span>
                <span className="text-gray-300 break-all">{results.metadata.hashes.sha1}</span>
              </div>
              <div className="flex gap-2">
                <span className="text-gray-500 w-12">SHA-256</span>
                <span className="text-gray-300 break-all">{results.metadata.hashes.sha256}</span>
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 mb-4 bg-card rounded-lg p-1 border border-card-border">
            {([
              { id: 'metadata' as TabId, label: 'Metadata', count: null },
              { id: 'virus' as TabId, label: 'Virus Scan', count: results.virusScan.findings.length },
              { id: 'injection' as TabId, label: 'Injection Scan', count: results.injectionScan.findings.length },
            ]).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 py-2.5 px-4 rounded-md text-sm font-medium transition-all ${
                  activeTab === tab.id
                    ? 'bg-accent text-white'
                    : 'text-gray-400 hover:text-gray-200 hover:bg-white/5'
                }`}
              >
                {tab.label}
                {tab.count !== null && tab.count > 0 && (
                  <span className={`ml-1.5 inline-flex items-center justify-center w-5 h-5 text-xs rounded-full ${
                    activeTab === tab.id ? 'bg-white/20' : 'bg-white/10'
                  }`}>
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <div className="bg-card border border-card-border rounded-xl p-6">
            {activeTab === 'metadata' && <MetadataPanel results={results} />}
            {activeTab === 'virus' && <VirusPanel results={results} />}
            {activeTab === 'injection' && <InjectionPanel results={results} />}
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="text-center mt-12 text-xs text-gray-600">
        SENN Scanner &middot; House of Senn &middot; Built by Lucy
      </footer>
    </main>
  )
}

/* Metadata Panel */
function MetadataPanel({ results }: { results: ScanResults }) {
  const { metadata } = results

  return (
    <div className="space-y-6">
      <Section title="File Information">
        <InfoRow label="Name" value={metadata.fileName} />
        <InfoRow label="Size" value={metadata.fileSizeFormatted} />
        <InfoRow label="Type" value={metadata.mimeType} />
        <InfoRow label="Extension" value={`.${metadata.extension}`} />
      </Section>

      {metadata.imageMetadata && (
        <Section title="Image EXIF Data">
          {Object.entries(metadata.imageMetadata).map(([key, value]) => {
            if (key === 'allExif' || value === undefined || value === null) return null
            const displayValue = typeof value === 'object'
              ? JSON.stringify(value)
              : String(value)
            return <InfoRow key={key} label={formatLabel(key)} value={displayValue} />
          })}
          {(() => {
            const exifData = (metadata.imageMetadata as Record<string, unknown>)?.allExif as Record<string, unknown> | undefined
            if (!exifData) return null
            return (
              <details className="mt-4">
                <summary className="text-xs text-accent-light cursor-pointer hover:underline">
                  Show all EXIF fields ({Object.keys(exifData).length} fields)
                </summary>
                <div className="mt-2 max-h-64 overflow-y-auto">
                  {Object.entries(exifData).map(([k, v]) => (
                    <InfoRow key={k} label={k} value={typeof v === 'object' ? JSON.stringify(v) : String(v)} />
                  ))}
                </div>
              </details>
            )
          })()}
        </Section>
      )}

      {metadata.pdfMetadata && (
        <Section title="PDF Document Info">
          {Object.entries(metadata.pdfMetadata).map(([key, value]) => {
            if (value === undefined || value === null) return null
            return <InfoRow key={key} label={formatLabel(key)} value={String(value)} />
          })}
        </Section>
      )}

      {metadata.textContent && (
        <Section title="Text Content Preview">
          <pre className="text-xs text-gray-400 bg-black/30 rounded-lg p-3 max-h-64 overflow-auto whitespace-pre-wrap break-words">
            {metadata.textContent.substring(0, 5000)}
            {metadata.textContent.length > 5000 && '\n\n... (truncated)'}
          </pre>
        </Section>
      )}
    </div>
  )
}

/* Virus Scan Panel */
function VirusPanel({ results }: { results: ScanResults }) {
  const { virusScan } = results

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <StatusBadge status={virusScan.status} />
        <div>
          <p className="text-sm text-gray-300">
            Threat Score: <span className="font-bold">{virusScan.score}/100</span>
          </p>
          <p className="text-xs text-gray-500">
            File type {virusScan.fileTypeVerified ? 'verified' : 'unverified'} via magic bytes
            {virusScan.detectedType && ` (detected: ${virusScan.detectedType})`}
          </p>
        </div>
      </div>

      {virusScan.findings.length > 0 ? (
        <Section title={`Findings (${virusScan.findings.length})`}>
          <div className="space-y-2">
            {virusScan.findings.map((f, i) => (
              <FindingCard key={i} severity={f.severity} category={f.category} description={f.description} />
            ))}
          </div>
        </Section>
      ) : (
        <div className="text-center py-8 text-gray-500">
          <div className="text-3xl mb-2">&#10003;</div>
          <p>No threats detected</p>
        </div>
      )}
    </div>
  )
}

/* Injection Panel */
function InjectionPanel({ results }: { results: ScanResults }) {
  const { injectionScan } = results

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <StatusBadge status={injectionScan.status} />
        <div>
          <p className="text-sm text-gray-300">
            Injection Risk: <span className="font-bold">{injectionScan.score}/100</span>
          </p>
          <p className="text-xs text-gray-500">
            Analyzed {injectionScan.textAnalyzed.toLocaleString()} characters against {injectionScan.patternsChecked} patterns
          </p>
        </div>
      </div>

      {injectionScan.textAnalyzed === 0 && (
        <div className="text-center py-8 text-gray-500">
          <div className="text-3xl mb-2">&#8212;</div>
          <p>No text content to analyze (binary file)</p>
        </div>
      )}

      {injectionScan.findings.length > 0 && (
        <Section title={`Findings (${injectionScan.findings.length})`}>
          <div className="space-y-2">
            {injectionScan.findings.map((f, i) => (
              <FindingCard
                key={i}
                severity={f.severity}
                category={f.category}
                description={f.description}
                matchedText={f.matchedText}
                line={f.line}
              />
            ))}
          </div>
        </Section>
      )}

      {injectionScan.textAnalyzed > 0 && injectionScan.findings.length === 0 && (
        <div className="text-center py-8 text-gray-500">
          <div className="text-3xl mb-2">&#10003;</div>
          <p>No prompt injection patterns detected</p>
        </div>
      )}
    </div>
  )
}

/* Shared Components */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">{title}</h3>
      {children}
    </div>
  )
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2 py-1.5 border-b border-white/5 last:border-0">
      <span className="text-xs text-gray-500 w-28 flex-shrink-0">{label}</span>
      <span className="text-xs text-gray-300 break-all font-mono">{value}</span>
    </div>
  )
}

function StatusBadge({ status }: { status: 'clean' | 'suspicious' | 'dangerous' }) {
  const config = {
    clean: { bg: 'bg-emerald-900/50', border: 'border-emerald-700', text: 'text-emerald-400', label: 'CLEAN' },
    suspicious: { bg: 'bg-yellow-900/50', border: 'border-yellow-700', text: 'text-yellow-400', label: 'SUSPICIOUS' },
    dangerous: { bg: 'bg-red-900/50', border: 'border-red-700', text: 'text-red-400', label: 'DANGEROUS' },
  }[status]

  return (
    <span className={`px-3 py-1.5 rounded-full text-xs font-bold border ${config.bg} ${config.border} ${config.text}`}>
      {config.label}
    </span>
  )
}

function FindingCard({ severity, category, description, matchedText, line }: {
  severity: string; category: string; description: string; matchedText?: string; line?: number
}) {
  const color = severity === 'danger' ? 'border-l-red-500 bg-red-950/20'
    : severity === 'warning' ? 'border-l-yellow-500 bg-yellow-950/20'
      : 'border-l-blue-500 bg-blue-950/20'

  return (
    <div className={`border-l-3 rounded-r-lg p-3 ${color}`}>
      <div className="flex items-center gap-2 mb-1">
        <span className="text-xs font-bold text-gray-300">{category}</span>
        {line && <span className="text-xs text-gray-500">line {line}</span>}
      </div>
      <p className="text-xs text-gray-400">{description}</p>
      {matchedText && (
        <pre className="text-xs text-gray-500 mt-1.5 bg-black/30 rounded px-2 py-1 overflow-x-auto">
          {matchedText}
        </pre>
      )}
    </div>
  )
}

function formatLabel(key: string): string {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (s) => s.toUpperCase())
    .trim()
}
