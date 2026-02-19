import { NextRequest, NextResponse } from 'next/server'
import { readFileSync, existsSync } from 'fs'
import { join } from 'path'

export const runtime = 'nodejs'

const BASE_DIR = '/tmp/senn-scanner'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ jobId: string; filename: string }> }
) {
  const { jobId, filename } = await params

  // Sanitize inputs to prevent directory traversal
  if (jobId.includes('..') || filename.includes('..') || jobId.includes('/') || filename.includes('/')) {
    return NextResponse.json({ error: 'Invalid path' }, { status: 400 })
  }

  // Only allow .jpg files
  if (!filename.endsWith('.jpg')) {
    return NextResponse.json({ error: 'Invalid file type' }, { status: 400 })
  }

  const filePath = join(BASE_DIR, jobId, filename)

  if (!existsSync(filePath)) {
    return NextResponse.json({ error: 'Frame not found' }, { status: 404 })
  }

  try {
    const buffer = readFileSync(filePath)
    return new NextResponse(buffer, {
      headers: {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'public, max-age=3600',
        'Content-Disposition': `inline; filename="${filename}"`,
      },
    })
  } catch {
    return NextResponse.json({ error: 'Failed to read frame' }, { status: 500 })
  }
}
