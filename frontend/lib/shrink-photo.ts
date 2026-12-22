/** Big enough for the largest avatar drawn anywhere, twice over. */
const LONGEST_SIDE = 640
/** Below this a photo travels as it is. */
const SMALL_ENOUGH = 1024 * 1024

/**
 * A phone's photo, made the size of a face at a table.
 *
 * A camera hands over anything up to eight megabytes to be drawn at forty
 * pixels, and the host refuses a request that size before the upload route ever
 * sees it. It also hands over HEIC, which half the phones at the table cannot
 * display. Redrawn small, neither comes up.
 *
 * Best effort: a browser that cannot decode the file sends the original, and
 * the server has the last word on it.
 */
export async function shrinkPhoto(file: File): Promise<File> {
  const portable = /^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type)
  if (portable && file.size <= SMALL_ENOUGH) return file
  // Redrawing a GIF keeps one frame of it, which is not the same picture.
  if (/gif$/i.test(file.type) || typeof createImageBitmap === 'undefined') return file
  try {
    const image = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, LONGEST_SIDE / Math.max(image.width, image.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
    image.close()
    const blob = await new Promise<Blob | null>((done) =>
      canvas.toBlob(done, 'image/jpeg', 0.86),
    )
    return blob ? new File([blob], 'photo.jpg', { type: 'image/jpeg' }) : file
  } catch {
    return file
  }
}
