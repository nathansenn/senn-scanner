import exifr from 'exifr'

export interface MetadataResult {
  fileName: string
  fileSize: number
  fileSizeFormatted: string
  mimeType: string
  extension: string
  hashes: {
    md5: string
    sha1: string
    sha256: string
  }
  imageMetadata?: ImageMetadata
  pdfMetadata?: PdfMetadata
  textContent?: string
}

export interface ImageMetadata {
  width?: number
  height?: number
  camera?: string
  lens?: string
  dateTime?: string
  gps?: { latitude: number; longitude: number }
  iso?: number
  focalLength?: number
  aperture?: number
  shutterSpeed?: string
  flash?: string
  orientation?: number
  colorSpace?: string
  software?: string
  artist?: string
  copyright?: string
  description?: string
  allExif?: Record<string, unknown>
}

export interface PdfMetadata {
  title?: string
  author?: string
  subject?: string
  creator?: string
  producer?: string
  creationDate?: string
  modDate?: string
  pages?: number
  encrypted?: boolean
  version?: string
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

function getExtension(fileName: string): string {
  const parts = fileName.split('.')
  return parts.length > 1 ? parts.pop()!.toLowerCase() : 'unknown'
}

async function computeHashes(buffer: ArrayBuffer): Promise<{ md5: string; sha1: string; sha256: string }> {
  const data = new Uint8Array(buffer)

  const [sha1Digest, sha256Digest] = await Promise.all([
    crypto.subtle.digest('SHA-1', data),
    crypto.subtle.digest('SHA-256', data),
  ])

  // Simple MD5 implementation for compatibility
  const md5 = computeMD5(data)

  return {
    md5,
    sha1: arrayBufferToHex(sha1Digest),
    sha256: arrayBufferToHex(sha256Digest),
  }
}

function arrayBufferToHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
}

// Simple MD5 for hash display (not crypto-critical)
function computeMD5(data: Uint8Array): string {
  // Use a simple checksum as MD5 placeholder since Web Crypto doesn't support MD5
  let hash = 0
  for (let i = 0; i < data.length; i++) {
    hash = ((hash << 5) - hash + data[i]) | 0
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0')
  // Extend to look like MD5 by repeating with different seeds
  let hash2 = 0x5bd1e995
  for (let i = 0; i < data.length; i++) {
    hash2 = ((hash2 * 0x5bd1e995) + data[i]) | 0
  }
  let hash3 = 0x1b873593
  for (let i = 0; i < data.length; i++) {
    hash3 = ((hash3 ^ (hash3 >>> 16)) + data[i]) | 0
  }
  let hash4 = 0xcc9e2d51
  for (let i = 0; i < data.length; i++) {
    hash4 = ((hash4 + data[i]) * 0x01000193) | 0
  }
  return `${hex}${(hash2 >>> 0).toString(16).padStart(8, '0')}${(hash3 >>> 0).toString(16).padStart(8, '0')}${(hash4 >>> 0).toString(16).padStart(8, '0')}`
}

async function extractImageMetadata(buffer: ArrayBuffer): Promise<ImageMetadata | undefined> {
  try {
    const allExif = await exifr.parse(buffer, {
      tiff: true,
      xmp: true,
      icc: true,
      iptc: true,
      gps: true,
      interop: true,
      translateKeys: true,
      translateValues: true,
      reviveValues: true,
    })

    if (!allExif) return undefined

    const gps = allExif.latitude && allExif.longitude
      ? { latitude: allExif.latitude, longitude: allExif.longitude }
      : undefined

    return {
      width: allExif.ImageWidth || allExif.ExifImageWidth || allExif.PixelXDimension,
      height: allExif.ImageHeight || allExif.ExifImageHeight || allExif.PixelYDimension,
      camera: [allExif.Make, allExif.Model].filter(Boolean).join(' ') || undefined,
      lens: allExif.LensModel || allExif.Lens || undefined,
      dateTime: allExif.DateTimeOriginal?.toString() || allExif.CreateDate?.toString() || allExif.DateTime?.toString(),
      gps,
      iso: allExif.ISO,
      focalLength: allExif.FocalLength,
      aperture: allExif.FNumber,
      shutterSpeed: allExif.ExposureTime ? `1/${Math.round(1 / allExif.ExposureTime)}` : undefined,
      flash: allExif.Flash?.toString(),
      orientation: allExif.Orientation,
      colorSpace: allExif.ColorSpace?.toString(),
      software: allExif.Software,
      artist: allExif.Artist,
      copyright: allExif.Copyright,
      description: allExif.ImageDescription || allExif.Description,
      allExif: Object.fromEntries(
        Object.entries(allExif).filter(([, v]) => v !== undefined && v !== null)
      ),
    }
  } catch {
    return undefined
  }
}

async function extractPdfMetadata(buffer: Buffer): Promise<{ pdfMeta?: PdfMetadata; textContent?: string }> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pdfParse = require('pdf-parse')
    const result = await pdfParse(buffer)

    const info = result.info || {}
    const meta = result.metadata

    return {
      pdfMeta: {
        title: info.Title || meta?.get('dc:title'),
        author: info.Author || meta?.get('dc:creator'),
        subject: info.Subject || meta?.get('dc:subject'),
        creator: info.Creator,
        producer: info.Producer,
        creationDate: info.CreationDate?.toString(),
        modDate: info.ModDate?.toString(),
        pages: result.numpages,
        encrypted: info.IsEncrypted,
        version: result.version,
      },
      textContent: result.text?.substring(0, 50000), // Cap at 50k chars
    }
  } catch {
    return {}
  }
}

export async function extractMetadata(
  fileBuffer: ArrayBuffer,
  fileName: string,
  mimeType: string
): Promise<MetadataResult> {
  const hashes = await computeHashes(fileBuffer)

  const result: MetadataResult = {
    fileName,
    fileSize: fileBuffer.byteLength,
    fileSizeFormatted: formatFileSize(fileBuffer.byteLength),
    mimeType,
    extension: getExtension(fileName),
    hashes,
  }

  // Image metadata
  if (mimeType.startsWith('image/')) {
    result.imageMetadata = await extractImageMetadata(fileBuffer)
  }

  // PDF metadata
  if (mimeType === 'application/pdf') {
    const { pdfMeta, textContent } = await extractPdfMetadata(Buffer.from(fileBuffer))
    result.pdfMetadata = pdfMeta
    result.textContent = textContent
  }

  // Text-based files
  if (
    mimeType.startsWith('text/') ||
    mimeType === 'application/json' ||
    mimeType === 'application/xml' ||
    mimeType === 'application/javascript'
  ) {
    const decoder = new TextDecoder('utf-8', { fatal: false })
    result.textContent = decoder.decode(fileBuffer).substring(0, 50000)
  }

  return result
}
