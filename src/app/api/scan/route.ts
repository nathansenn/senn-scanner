import { NextRequest, NextResponse } from 'next/server'
import { extractMetadata } from '@/lib/metadata'
import { scanFile } from '@/lib/virus-scan'
import { scanForInjection } from '@/lib/injection'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData()
    const file = formData.get('file') as File | null

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 })
    }

    // 100MB limit
    if (file.size > 100 * 1024 * 1024) {
      return NextResponse.json({ error: 'File too large (max 100MB)' }, { status: 413 })
    }

    const buffer = await file.arrayBuffer()

    // Run all scans in parallel
    const [metadata, virusScan] = await Promise.all([
      extractMetadata(buffer, file.name, file.type || 'application/octet-stream'),
      Promise.resolve(scanFile(buffer, file.name, file.type || 'application/octet-stream')),
    ])

    // Injection scan uses text content from metadata extraction
    const injectionScan = scanForInjection(metadata.textContent)

    return NextResponse.json({
      metadata,
      virusScan,
      injectionScan,
      scannedAt: new Date().toISOString(),
    })
  } catch (error) {
    console.error('Scan error:', error)
    return NextResponse.json(
      { error: 'Failed to scan file', details: String(error) },
      { status: 500 }
    )
  }
}
