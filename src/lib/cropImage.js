// ตัดรูปตามพื้นที่ที่เลือก แล้วย่อให้ด้านยาวสุดไม่เกิน maxSide เป็น JPEG
export function cropToJpegBlob(imageSrc, pixelCrop, maxSide = 512, quality = 0.9) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(pixelCrop.width, pixelCrop.height))
      const width = Math.round(pixelCrop.width * scale)
      const height = Math.round(pixelCrop.height * scale)
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) {
        reject(new Error('ไม่สามารถสร้าง canvas ได้'))
        return
      }
      context.drawImage(image, pixelCrop.x, pixelCrop.y, pixelCrop.width, pixelCrop.height, 0, 0, width, height)
      canvas.toBlob((blob) => {
        if (blob) resolve(blob)
        else reject(new Error('บันทึกรูปไม่สำเร็จ'))
      }, 'image/jpeg', quality)
    }
    image.onerror = () => reject(new Error('เปิดไฟล์รูปไม่ได้'))
    image.src = imageSrc
  })
}
