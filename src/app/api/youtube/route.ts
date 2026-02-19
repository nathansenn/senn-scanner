import { NextRequest, NextResponse } from 'next/server'
import { execSync } from 'child_process'
import { mkdirSync, readdirSync, existsSync, rmSync } from 'fs'
import { join } from 'path'
import { randomUUID } from 'crypto'

export const runtime = 'nodejs'

const BASE_DIR = '/tmp/senn-scanner'
const YTDLP = '/opt/homebrew/bin/yt-dlp'
const FFMPEG = '/opt/homebrew/bin/ffmpeg'

// Cleanup jobs older than 30 minutes
function cleanupOldJobs() {
  if (!existsSync(BASE_DIR)) return
  try {
    const dirs = readdirSync(BASE_DIR)
    const now = Date.now()
    for (const dir of dirs) {
      const dirPath = join(BASE_DIR, dir)
      try {
        const stat = require('fs').statSync(dirPath)
        if (now - stat.mtimeMs > 30 * 60 * 1000) {
          rmSync(dirPath, { recursive: true, force: true })
        }
      } catch {
        // ignore individual dir errors
      }
    }
  } catch {
    // ignore cleanup errors
  }
}

function isValidYouTubeUrl(url: string): boolean {
  const patterns = [
    /^https?:\/\/(www\.)?youtube\.com\/watch\?v=[\w-]+/,
    /^https?:\/\/youtu\.be\/[\w-]+/,
    /^https?:\/\/(www\.)?youtube\.com\/shorts\/[\w-]+/,
    /^https?:\/\/(www\.)?youtube\.com\/embed\/[\w-]+/,
  ]
  return patterns.some((p) => p.test(url))
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { url, interval = 1 } = body as { url: string; interval: number }

    // Validate URL
    if (!url || typeof url !== 'string') {
      return NextResponse.json({ error: 'YouTube URL is required' }, { status: 400 })
    }

    if (!isValidYouTubeUrl(url)) {
      return NextResponse.json({ error: 'Invalid YouTube URL. Supported: youtube.com/watch, youtu.be, youtube.com/shorts' }, { status: 400 })
    }

    // Validate interval
    const fps = 1 / Math.max(0.5, Math.min(10, Number(interval) || 1))
    const safeInterval = Math.max(0.5, Math.min(10, Number(interval) || 1))

    // Cleanup old jobs
    cleanupOldJobs()

    // Create job directory
    const jobId = randomUUID()
    const outputDir = join(BASE_DIR, jobId)
    mkdirSync(outputDir, { recursive: true })

    // Download video with yt-dlp
    const videoPath = join(outputDir, 'video.mp4')
    try {
      execSync(
        `"${YTDLP}" -f "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best" --no-playlist -o "${videoPath}" "${url}"`,
        { timeout: 300000, stdio: 'pipe', maxBuffer: 10 * 1024 * 1024 }
      )
    } catch (e) {
      rmSync(outputDir, { recursive: true, force: true })
      const msg = e instanceof Error ? e.message : 'Unknown error'
      return NextResponse.json({ error: `Failed to download video: ${msg.substring(0, 500)}` }, { status: 500 })
    }

    // Verify video was downloaded
    if (!existsSync(videoPath)) {
      rmSync(outputDir, { recursive: true, force: true })
      return NextResponse.json({ error: 'Video download produced no file. The URL may be restricted or unavailable.' }, { status: 500 })
    }

    // Get video duration for progress info
    let duration = 0
    try {
      const probeOutput = execSync(
        `"${FFMPEG}" -i "${videoPath}" 2>&1 | grep "Duration" || true`,
        { encoding: 'utf-8', timeout: 10000 }
      )
      const match = probeOutput.match(/Duration:\s*(\d+):(\d+):(\d+)\.(\d+)/)
      if (match) {
        duration = parseInt(match[1]) * 3600 + parseInt(match[2]) * 60 + parseInt(match[3]) + parseInt(match[4]) / 100
      }
    } catch {
      // duration is optional, continue without it
    }

    // Extract frames with ffmpeg
    try {
      execSync(
        `"${FFMPEG}" -i "${videoPath}" -vf "fps=${fps}" -q:v 2 "${outputDir}/frame_%04d.jpg"`,
        { timeout: 300000, stdio: 'pipe', maxBuffer: 10 * 1024 * 1024 }
      )
    } catch (e) {
      rmSync(outputDir, { recursive: true, force: true })
      const msg = e instanceof Error ? e.message : 'Unknown error'
      return NextResponse.json({ error: `Failed to extract frames: ${msg.substring(0, 500)}` }, { status: 500 })
    }

    // Collect frame filenames
    const allFiles = readdirSync(outputDir)
    const frameFiles = allFiles
      .filter((f) => f.startsWith('frame_') && f.endsWith('.jpg'))
      .sort()

    if (frameFiles.length === 0) {
      rmSync(outputDir, { recursive: true, force: true })
      return NextResponse.json({ error: 'No frames were extracted from the video.' }, { status: 500 })
    }

    // Build frame data with timestamps
    const frames = frameFiles.map((filename, index) => {
      const seconds = index * safeInterval
      const hours = Math.floor(seconds / 3600)
      const minutes = Math.floor((seconds % 3600) / 60)
      const secs = Math.floor(seconds % 60)
      const ms = Math.round((seconds % 1) * 100)
      const timestamp = hours > 0
        ? `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
        : `${minutes}:${String(secs).padStart(2, '0')}${ms > 0 ? `.${String(ms).padStart(2, '0')}` : ''}`

      return {
        filename,
        url: `/api/youtube/frames/${jobId}/${filename}`,
        timestamp,
        seconds,
      }
    })

    // Delete the video file to save disk space (keep frames)
    try {
      rmSync(videoPath, { force: true })
    } catch {
      // non-critical
    }

    return NextResponse.json({
      jobId,
      frameCount: frames.length,
      duration,
      interval: safeInterval,
      frames,
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Unknown error'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
