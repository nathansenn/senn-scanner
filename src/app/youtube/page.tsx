'use client'

import { useState, useCallback, useRef } from 'react'

interface FrameData {
  filename: string
  url: string
  timestamp: string
  seconds: number
}

interface ExtractionResult {
  jobId: string
  frameCount: number
  duration: number
  interval: number
  frames: FrameData[]
}

export default function YouTubePage() {
  const [url, setUrl] = useState('')
  const [interval, setInterval] = useState(1)
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ExtractionResult | null>(null)
  const [lightboxFrame, setLightboxFrame] = useState<FrameData | null>(null)
  const [downloadingZip, setDownloadingZip] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  const handleExtract = useCallback(async () => {
    if (!url.trim()) {
      setError('Please enter a YouTube URL')
      return
    }

    setLoading(true)
    setError(null)
    setResult(null)
    setProgress('Downloading video...')

    abortRef.current = new AbortController()

    try {
      const res = await fetch('/api/youtube', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim(), interval }),
        signal: abortRef.current.signal,
      })

      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.error || `Server error ${res.status}`)
      }

      setResult(data)
      setProgress('')
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') {
        setProgress('')
      } else {
        setError(e instanceof Error ? e.message : 'Extraction failed')
        setProgress('')
      }
    } finally {
      setLoading(false)
    }
  }, [url, interval])

  const handleCancel = useCallback(() => {
    abortRef.current?.abort()
    setLoading(false)
    setProgress('')
  }, [])

  const handleDownloadAll = useCallback(async () => {
    if (!result) return
    setDownloadingZip(true)

    try {
      // Fetch all frames and create a zip-like download (individual files)
      // Since we do not have a zip library, download frames as individual files in sequence
      for (const frame of result.frames) {
        const response = await fetch(frame.url)
        const blob = await response.blob()
        const downloadUrl = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = downloadUrl
        a.download = `${frame.timestamp.replace(/:/g, '-')}_${frame.filename}`
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        URL.revokeObjectURL(downloadUrl)
        // Small delay between downloads to avoid browser throttling
        await new Promise((r) => setTimeout(r, 100))
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Download failed')
    } finally {
      setDownloadingZip(false)
    }
  }, [result])

  const handleDownloadSingle = useCallback((frame: FrameData) => {
    const a = document.createElement('a')
    a.href = frame.url
    a.download = `${frame.timestamp.replace(/:/g, '-')}_${frame.filename}`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
  }, [])

  const formatDuration = (seconds: number) => {
    if (!seconds) return 'Unknown'
    const h = Math.floor(seconds / 3600)
    const m = Math.floor((seconds % 3600) / 60)
    const s = Math.floor(seconds % 60)
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    return `${m}:${String(s).padStart(2, '0')}`
  }

  return (
    <main className="min-h-screen p-4 md:p-8 max-w-6xl mx-auto">
      {/* Header */}
      <div className="text-center mb-8">
        <div className="mb-4">
          <a href="/" className="text-xs text-gray-500 hover:text-accent-light transition-colors">
            &larr; Back to Scanner
          </a>
        </div>
        <h1 className="text-3xl md:text-4xl font-bold mb-2">
          <span className="text-accent-light">YouTube</span> Frame Extractor
        </h1>
        <p className="text-sm text-gray-400">
          Extract screenshots from any YouTube video at custom intervals
        </p>
      </div>

      {/* Input Section */}
      <div className="bg-card border border-card-border rounded-xl p-6 mb-6 fade-in">
        {/* URL Input */}
        <div className="mb-4">
          <label htmlFor="yt-url" className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-2">
            YouTube URL
          </label>
          <input
            id="yt-url"
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            className="w-full bg-black/30 border border-card-border rounded-lg px-4 py-3 text-sm text-gray-200 placeholder-gray-600 focus:outline-none focus:border-accent transition-colors font-mono"
            disabled={loading}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !loading) handleExtract()
            }}
          />
        </div>

        {/* Interval Control */}
        <div className="mb-6">
          <label htmlFor="interval" className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-2">
            Capture Interval: <span className="text-accent-light">{interval}s</span>
          </label>
          <div className="flex items-center gap-4">
            <span className="text-xs text-gray-500">0.5s</span>
            <input
              id="interval"
              type="range"
              min="0.5"
              max="10"
              step="0.5"
              value={interval}
              onChange={(e) => setInterval(parseFloat(e.target.value))}
              className="flex-1 accent-[var(--accent)]"
              disabled={loading}
            />
            <span className="text-xs text-gray-500">10s</span>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Lower intervals = more frames. A 60s video at 1s interval = ~60 frames.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex gap-3">
          <button
            onClick={handleExtract}
            disabled={loading || !url.trim()}
            className="flex-1 bg-accent hover:bg-accent-light disabled:opacity-40 disabled:cursor-not-allowed text-white font-medium py-3 px-6 rounded-lg transition-all text-sm"
          >
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Extracting...
              </span>
            ) : (
              'Extract Frames'
            )}
          </button>
          {loading && (
            <button
              onClick={handleCancel}
              className="px-6 py-3 rounded-lg border border-card-border text-gray-400 hover:text-white hover:border-gray-500 transition-all text-sm"
            >
              Cancel
            </button>
          )}
        </div>

        {/* Progress */}
        {progress && (
          <div className="mt-4 flex items-center gap-3">
            <div className="w-4 h-4 border-2 border-accent border-t-transparent rounded-full animate-spin flex-shrink-0" />
            <p className="text-sm text-gray-400">{progress}</p>
          </div>
        )}
      </div>

      {/* Error */}
      {error && (
        <div className="bg-red-900/30 border border-red-800 rounded-lg p-4 mb-6 fade-in">
          <p className="text-red-400 text-sm">{error}</p>
        </div>
      )}

      {/* Results */}
      {result && (
        <div className="fade-in">
          {/* Summary Banner */}
          <div className="bg-emerald-950/40 border border-emerald-800 rounded-xl p-6 mb-6 flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <div className="flex items-center justify-center w-14 h-14 rounded-full bg-emerald-900/50 border border-emerald-700 flex-shrink-0">
              <span className="text-emerald-400 text-xl font-bold">{result.frameCount}</span>
            </div>
            <div className="flex-1">
              <h2 className="text-lg font-bold text-emerald-400">Frames Extracted</h2>
              <p className="text-sm text-gray-400 mt-1">
                {result.duration > 0 && <>Duration: {formatDuration(result.duration)} &middot; </>}
                Interval: {result.interval}s &middot; {result.frameCount} frames
              </p>
            </div>
            <button
              onClick={handleDownloadAll}
              disabled={downloadingZip}
              className="px-4 py-2 rounded-lg border border-card-border text-gray-300 hover:text-white hover:border-accent transition-all text-sm flex items-center gap-2 disabled:opacity-40"
            >
              {downloadingZip ? (
                <>
                  <span className="w-3 h-3 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />
                  Downloading...
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  Download All
                </>
              )}
            </button>
          </div>

          {/* Frame Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
            {result.frames.map((frame) => (
              <div
                key={frame.filename}
                className="group relative bg-card border border-card-border rounded-lg overflow-hidden cursor-pointer hover:border-accent transition-all"
                onClick={() => setLightboxFrame(frame)}
              >
                <div className="aspect-video relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={frame.url}
                    alt={`Frame at ${frame.timestamp}`}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                  {/* Hover overlay */}
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-all flex items-center justify-center">
                    <svg className="w-8 h-8 text-white opacity-0 group-hover:opacity-80 transition-opacity" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7" />
                    </svg>
                  </div>
                </div>
                {/* Timestamp label */}
                <div className="px-2 py-1.5 flex items-center justify-between">
                  <span className="text-xs font-mono text-gray-400">{frame.timestamp}</span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      handleDownloadSingle(frame)
                    }}
                    className="text-gray-600 hover:text-accent-light transition-colors"
                    title="Download frame"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Lightbox */}
      {lightboxFrame && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxFrame(null)}
        >
          <div className="relative max-w-5xl w-full max-h-[90vh] flex flex-col items-center" onClick={(e) => e.stopPropagation()}>
            {/* Close button */}
            <button
              onClick={() => setLightboxFrame(null)}
              className="absolute -top-10 right-0 text-gray-400 hover:text-white transition-colors text-sm flex items-center gap-1"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
              Close
            </button>

            {/* Image */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxFrame.url}
              alt={`Frame at ${lightboxFrame.timestamp}`}
              className="max-w-full max-h-[80vh] rounded-lg object-contain"
            />

            {/* Controls */}
            <div className="mt-4 flex items-center gap-4">
              <span className="text-sm font-mono text-gray-400">{lightboxFrame.timestamp}</span>
              <span className="text-gray-600">|</span>
              <span className="text-xs text-gray-500">{lightboxFrame.filename}</span>
              <button
                onClick={() => handleDownloadSingle(lightboxFrame)}
                className="px-3 py-1.5 rounded-lg border border-card-border text-gray-300 hover:text-white hover:border-accent transition-all text-xs flex items-center gap-1.5"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                Download
              </button>

              {/* Navigation */}
              {result && (
                <>
                  <button
                    onClick={() => {
                      const idx = result.frames.findIndex((f) => f.filename === lightboxFrame.filename)
                      if (idx > 0) setLightboxFrame(result.frames[idx - 1])
                    }}
                    disabled={result.frames[0]?.filename === lightboxFrame.filename}
                    className="px-2 py-1.5 rounded-lg border border-card-border text-gray-400 hover:text-white disabled:opacity-30 transition-all text-xs"
                  >
                    &larr; Prev
                  </button>
                  <button
                    onClick={() => {
                      const idx = result.frames.findIndex((f) => f.filename === lightboxFrame.filename)
                      if (idx < result.frames.length - 1) setLightboxFrame(result.frames[idx + 1])
                    }}
                    disabled={result.frames[result.frames.length - 1]?.filename === lightboxFrame.filename}
                    className="px-2 py-1.5 rounded-lg border border-card-border text-gray-400 hover:text-white disabled:opacity-30 transition-all text-xs"
                  >
                    Next &rarr;
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="text-center mt-12 text-xs text-gray-600">
        SENN Scanner &middot; YouTube Frame Extractor &middot; House of Senn &middot; Built by Lucy
      </footer>
    </main>
  )
}
